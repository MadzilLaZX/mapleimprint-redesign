import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { POST } from "./route.ts";

// All cases here return before the route ever calls createAdminClient() (route.ts line ~57), so
// no Supabase env vars or DB are needed -- this file covers the signature-verification and
// input-validation gate, the one part of this route a malicious or malformed delivery hits first.
// Covering the DB-dependent branches (idempotency insert, payment/refund dispatch) would need a
// mocking seam this route doesn't have yet; not attempted here.

const SIGNATURE_KEY = "test-signature-key";
const NOTIFICATION_URL = "https://mapleimprint.ca/api/webhooks/square";

function sign(rawBody: string, key: string = SIGNATURE_KEY, url: string = NOTIFICATION_URL): string {
  return createHmac("sha256", key).update(url + rawBody).digest("base64");
}

function withEnv(vars: Record<string, string | undefined>, fn: () => Promise<void>): Promise<void> {
  const saved: Record<string, string | undefined> = {};
  for (const key of Object.keys(vars)) saved[key] = process.env[key];
  for (const [key, value] of Object.entries(vars)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  return fn().finally(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
}

function request(rawBody: string, signatureHeader?: string): Request {
  const headers = new Headers();
  if (signatureHeader !== undefined) headers.set("x-square-hmacsha256-signature", signatureHeader);
  return new Request("http://localhost/api/webhooks/square", { method: "POST", body: rawBody, headers });
}

test("Square webhook: returns 503 without reaching the DB when signature config is missing", async () => {
  await withEnv({ SQUARE_WEBHOOK_SIGNATURE_KEY: undefined, SQUARE_WEBHOOK_NOTIFICATION_URL: undefined }, async () => {
    const res = await POST(request("{}", "irrelevant"));
    assert.equal(res.status, 503);
  });
});

test("Square webhook: returns 400 when the signature header is absent", async () => {
  await withEnv({ SQUARE_WEBHOOK_SIGNATURE_KEY: SIGNATURE_KEY, SQUARE_WEBHOOK_NOTIFICATION_URL: NOTIFICATION_URL }, async () => {
    const res = await POST(request("{}"));
    assert.equal(res.status, 400);
  });
});

test("Square webhook: returns 401 when the signature doesn't match the body", async () => {
  await withEnv({ SQUARE_WEBHOOK_SIGNATURE_KEY: SIGNATURE_KEY, SQUARE_WEBHOOK_NOTIFICATION_URL: NOTIFICATION_URL }, async () => {
    const res = await POST(request('{"event_id":"evt_1"}', sign('{"event_id":"evt_2"}')));
    assert.equal(res.status, 401);
  });
});

test("Square webhook: returns 401 when signed with the wrong key (rules out a stale/rotated key passing)", async () => {
  await withEnv({ SQUARE_WEBHOOK_SIGNATURE_KEY: SIGNATURE_KEY, SQUARE_WEBHOOK_NOTIFICATION_URL: NOTIFICATION_URL }, async () => {
    const body = '{"event_id":"evt_1"}';
    const res = await POST(request(body, sign(body, "a-different-key")));
    assert.equal(res.status, 401);
  });
});

test("Square webhook: a validly-signed body that isn't JSON returns 400, not a 500", async () => {
  await withEnv({ SQUARE_WEBHOOK_SIGNATURE_KEY: SIGNATURE_KEY, SQUARE_WEBHOOK_NOTIFICATION_URL: NOTIFICATION_URL }, async () => {
    const body = "not json";
    const res = await POST(request(body, sign(body)));
    assert.equal(res.status, 400);
  });
});

test("Square webhook: a validly-signed, valid-JSON body with no event_id returns 400", async () => {
  await withEnv({ SQUARE_WEBHOOK_SIGNATURE_KEY: SIGNATURE_KEY, SQUARE_WEBHOOK_NOTIFICATION_URL: NOTIFICATION_URL }, async () => {
    const body = JSON.stringify({ type: "payment.created" });
    const res = await POST(request(body, sign(body)));
    assert.equal(res.status, 400);
  });
});
