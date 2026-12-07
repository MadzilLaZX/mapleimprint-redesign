import { test } from "node:test";
import assert from "node:assert/strict";
import {
  InMemoryFulfillmentNotificationOutbox,
  dispatchFulfillmentNotification,
  DEFAULT_NOTIFICATION_LEASE_MS,
} from "./fulfillmentNotificationOutbox.ts";

const now = new Date("2026-12-07T00:00:00Z");

test("claim: a fresh event is claimable", async () => {
  const outbox = new InMemoryFulfillmentNotificationOutbox();
  const outcome = await outbox.claim("event-1", now);
  assert.equal(outcome.kind, "claimed");
});

test("claim: a second claim attempt while the first's lease is still live returns claimed_by_other", async () => {
  const outbox = new InMemoryFulfillmentNotificationOutbox();
  await outbox.claim("event-1", now);
  const second = await outbox.claim("event-1", new Date(now.getTime() + 1_000));
  assert.equal(second.kind, "claimed_by_other");
});

test("claim: after the lease expires, a new claim attempt succeeds (stale-claim reclaim)", async () => {
  const outbox = new InMemoryFulfillmentNotificationOutbox();
  await outbox.claim("event-1", now);
  const later = new Date(now.getTime() + DEFAULT_NOTIFICATION_LEASE_MS + 1);
  const reclaimed = await outbox.claim("event-1", later);
  assert.equal(reclaimed.kind, "claimed");
});

test("claim: an already-sent event can never be claimed again", async () => {
  const outbox = new InMemoryFulfillmentNotificationOutbox();
  const first = await outbox.claim("event-1", now);
  assert.equal(first.kind, "claimed");
  await outbox.markSent("event-1", (first as { claimToken: string }).claimToken, now);
  const second = await outbox.claim("event-1", new Date(now.getTime() + DEFAULT_NOTIFICATION_LEASE_MS * 10));
  assert.equal(second.kind, "already_sent");
});

test("markSent: fails (CAS) if the claim token doesn't match -- a stale/lost claim can never falsely mark success", async () => {
  const outbox = new InMemoryFulfillmentNotificationOutbox();
  await outbox.claim("event-1", now);
  const marked = await outbox.markSent("event-1", "wrong-token", now);
  assert.equal(marked, false);
  assert.equal(outbox.peek("event-1")?.notifiedAt, null);
});

test("release: lets the SAME event be claimed again immediately, without waiting for the lease", async () => {
  const outbox = new InMemoryFulfillmentNotificationOutbox();
  const claim = await outbox.claim("event-1", now);
  await outbox.release("event-1", (claim as { claimToken: string }).claimToken);
  const reclaimed = await outbox.claim("event-1", new Date(now.getTime() + 1));
  assert.equal(reclaimed.kind, "claimed");
});

test("release: fails (CAS) once already marked sent -- a late/failed-looking caller can never un-mark a real success", async () => {
  const outbox = new InMemoryFulfillmentNotificationOutbox();
  const claim = await outbox.claim("event-1", now);
  const token = (claim as { claimToken: string }).claimToken;
  await outbox.markSent("event-1", token, now);
  const released = await outbox.release("event-1", token);
  assert.equal(released, false);
});

test("dispatchFulfillmentNotification: a successful send is recorded, and a second dispatch call is a safe no-op", async () => {
  const outbox = new InMemoryFulfillmentNotificationOutbox();
  let sendCalls = 0;
  const send = async () => {
    sendCalls++;
    return true;
  };

  const first = await dispatchFulfillmentNotification(outbox, "event-1", now, send);
  assert.equal(first, "sent");
  const second = await dispatchFulfillmentNotification(outbox, "event-1", now, send);
  assert.equal(second, "already_sent");
  assert.equal(sendCalls, 1, "the real send function must only ever be called once for a confirmed-successful event");
});

test("dispatchFulfillmentNotification: a failed send is retryable -- the next dispatch call tries again and can succeed", async () => {
  const outbox = new InMemoryFulfillmentNotificationOutbox();
  let attempt = 0;
  const flakySend = async () => {
    attempt++;
    return attempt > 1; // first call fails, second succeeds
  };

  const first = await dispatchFulfillmentNotification(outbox, "event-1", now, flakySend);
  assert.equal(first, "send_failed");
  const second = await dispatchFulfillmentNotification(outbox, "event-1", new Date(now.getTime() + 1), flakySend);
  assert.equal(second, "sent");
  assert.equal(attempt, 2);
});

test("dispatchFulfillmentNotification: a send that THROWS is caught, treated as a failure, and released for retry -- never propagates", async () => {
  const outbox = new InMemoryFulfillmentNotificationOutbox();
  const throwingSend = async () => {
    throw new Error("network blip");
  };
  const result = await dispatchFulfillmentNotification(outbox, "event-1", now, throwingSend);
  assert.equal(result, "send_failed");
  // Retryable afterward -- the claim was released, not left stuck.
  const retry = await dispatchFulfillmentNotification(outbox, "event-1", new Date(now.getTime() + 1), async () => true);
  assert.equal(retry, "sent");
});

test("dispatchFulfillmentNotification: two concurrent dispatch attempts for the SAME event only send once", async () => {
  const outbox = new InMemoryFulfillmentNotificationOutbox();
  let sendCalls = 0;
  const slowSend = async () => {
    sendCalls++;
    await new Promise((resolve) => setTimeout(resolve, 10));
    return true;
  };

  const [a, b] = await Promise.all([
    dispatchFulfillmentNotification(outbox, "event-1", now, slowSend),
    dispatchFulfillmentNotification(outbox, "event-1", now, slowSend),
  ]);

  const results = [a, b].sort();
  assert.deepEqual(results, ["claimed_by_other", "sent"]);
  assert.equal(sendCalls, 1, "only the claim-winning request may ever actually call send()");
});

test("dispatchFulfillmentNotification: different events never interfere with each other", async () => {
  const outbox = new InMemoryFulfillmentNotificationOutbox();
  const a = await dispatchFulfillmentNotification(outbox, "event-a", now, async () => true);
  const b = await dispatchFulfillmentNotification(outbox, "event-b", now, async () => true);
  assert.equal(a, "sent");
  assert.equal(b, "sent");
});
