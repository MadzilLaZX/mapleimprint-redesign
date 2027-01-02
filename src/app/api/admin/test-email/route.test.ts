import { test, mock } from "node:test";
import assert from "node:assert/strict";

// Credential-free: stubs the one seam this route touches (sendEmail) so no real Resend/network
// call is ever made -- same mock.module() convention as route.squareInterruption.test.ts.
let lastSendArgs: { to: string; subject: string; text: string; html: string } | null = null;
let sendShouldSucceed = true;

mock.module("@/lib/automation/email/resend", {
  namedExports: {
    sendEmail: async (opts: { to: string; subject: string; text: string; html: string }) => {
      lastSendArgs = opts;
      return sendShouldSucceed;
    },
  },
});

const { POST } = await import("./route.ts");

function jsonRequest(body: unknown): Request {
  return new Request("https://example.test/api/admin/test-email", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

test("rejects a request with no \"to\" field, without calling sendEmail", async () => {
  lastSendArgs = null;
  const res = await POST(jsonRequest({}));
  assert.equal(res.status, 400);
  assert.equal(lastSendArgs, null);
});

test("rejects a blank \"to\" field", async () => {
  lastSendArgs = null;
  const res = await POST(jsonRequest({ to: "   " }));
  assert.equal(res.status, 400);
  assert.equal(lastSendArgs, null);
});

test("sends exactly one clearly-labeled test email to the given recipient, never a fabricated customer address", async () => {
  lastSendArgs = null;
  sendShouldSucceed = true;
  const res = await POST(jsonRequest({ to: "owner@example.test" }));
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.delivered, true);
  assert.equal(body.to, "owner@example.test");
  assert.equal(lastSendArgs?.to, "owner@example.test");
  assert.match(lastSendArgs?.subject ?? "", /test/i);
  assert.match(lastSendArgs?.text ?? "", /not triggered by a real order/i);
});

test("reports delivered:false with a 502 when sendEmail() itself fails, never masking the failure as success", async () => {
  sendShouldSucceed = false;
  const res = await POST(jsonRequest({ to: "owner@example.test" }));
  const body = await res.json();
  assert.equal(res.status, 502);
  assert.equal(body.delivered, false);
});
