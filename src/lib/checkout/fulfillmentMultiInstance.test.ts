import { test } from "node:test";
import assert from "node:assert/strict";
import { InMemoryFulfillmentNotificationOutbox, dispatchFulfillmentNotification } from "./fulfillmentNotificationOutbox.ts";
import { InMemoryChitChatsPostagePurchaseClaimStore } from "./chitChatsPostagePurchaseClaim.ts";

// Composite "multiple independent server instances" scenarios, directly requested by this round's
// directive (section 7). IMPORTANT HONESTY NOTE, not glossed over: these simulate TWO INDEPENDENT
// CALLERS sharing ONE durable store instance (the in-memory fake) -- that correctly exercises the
// APPLICATION-LEVEL claim/outbox contract (the same CAS logic the real Postgres-backed
// implementation uses), but it is NOT a real multi-process test and NOT a substitute for real
// database verification. This environment has neither Supabase staging access nor a local
// disposable Postgres available (checked this round: no docker, psql, or pg_ctl on PATH) -- per
// this round's own directive, that means migrations 017/018/019 remain UNVERIFIED against a real
// database and must not be described as passing or certified. What IS verified here, honestly: the
// claim/outbox CONTRACT (the exact compare-and-swap conditions the real SQL UPDATE statements
// encode) behaves correctly under the specific failure scenarios named in this round's directive.
// Real cross-instance behavior (actual Postgres row locks, actual network partitions between real
// Vercel instances) remains NOT VERIFIED until a real database is available to test against.

const t0 = new Date("2026-12-07T00:00:00Z");

test("multi-instance: two notification dispatch attempts for the same fulfillment event -- only one send happens", async () => {
  const outbox = new InMemoryFulfillmentNotificationOutbox();
  let sendCalls = 0;
  const workerSend = async () => {
    sendCalls++;
    await new Promise((resolve) => setTimeout(resolve, 5));
    return true;
  };

  // Two "instances" independently decide to dispatch for the same event id at the same moment.
  const [instanceA, instanceB] = await Promise.all([
    dispatchFulfillmentNotification(outbox, "event-shipped-1", t0, workerSend),
    dispatchFulfillmentNotification(outbox, "event-shipped-1", t0, workerSend),
  ]);

  assert.equal(sendCalls, 1, "exactly one instance may ever call the real email send for this event");
  assert.deepEqual([instanceA, instanceB].sort(), ["claimed_by_other", "sent"]);
});

test("multi-instance: a process crash after claiming (never calls markSent) -- a later instance recovers the stuck claim after the lease expires", async () => {
  const outbox = new InMemoryFulfillmentNotificationOutbox();

  // Instance A claims, then "crashes" -- simulated by never calling markSent/release at all,
  // which is exactly what a killed process or an unhandled hard crash looks like from the
  // outbox's point of view.
  const claimA = await outbox.claim("event-shipped-2", t0);
  assert.equal(claimA.kind, "claimed");
  // ... instance A never does anything else. No markSent, no release.

  // Instance B, shortly after, correctly backs off (the claim still looks live).
  const soonAfter = await outbox.claim("event-shipped-2", new Date(t0.getTime() + 1000));
  assert.equal(soonAfter.kind, "claimed_by_other", "a live claim must not be stolen just because the original caller went quiet");

  // Once the lease genuinely expires, a new instance recovers and completes the delivery.
  const afterLeaseExpiry = new Date(t0.getTime() + 61_000);
  const recovered = await dispatchFulfillmentNotification(outbox, "event-shipped-2", afterLeaseExpiry, async () => true);
  assert.equal(recovered, "sent");
});

test("multi-instance: a timeout after the external email API call -- treated as a failure, not silently lost, and retryable", async () => {
  const outbox = new InMemoryFulfillmentNotificationOutbox();
  let attempts = 0;
  // sendEmail (resend.ts) never throws -- a timeout surfaces as `false`, not an exception. This
  // models that contract directly, not a thrown error.
  const timeoutThenSuccess = async () => {
    attempts++;
    if (attempts === 1) return false; // first attempt: the provider call timed out
    return true; // a later retry succeeds
  };

  const first = await dispatchFulfillmentNotification(outbox, "event-completed-1", t0, timeoutThenSuccess);
  assert.equal(first, "send_failed");
  const retry = await dispatchFulfillmentNotification(outbox, "event-completed-1", new Date(t0.getTime() + 1), timeoutThenSuccess);
  assert.equal(retry, "sent");
  assert.equal(attempts, 2);
});

test("multi-instance: a successfully completed notification, repeated by a stale retry, is a safe no-op", async () => {
  const outbox = new InMemoryFulfillmentNotificationOutbox();
  let sendCalls = 0;
  const send = async () => {
    sendCalls++;
    return true;
  };

  const first = await dispatchFulfillmentNotification(outbox, "event-completed-2", t0, send);
  assert.equal(first, "sent");
  // A retry fires anyway (e.g. a client-side timeout that the server actually completed) --
  // must be a safe no-op, not a second email.
  const staleRetry = await dispatchFulfillmentNotification(outbox, "event-completed-2", new Date(t0.getTime() + 100), send);
  assert.equal(staleRetry, "already_sent");
  assert.equal(sendCalls, 1);
});

test("multi-instance: two duplicate postage-purchase requests for the same order -- only one instance may ever call the real buy adapter", async () => {
  const claims = new InMemoryChitChatsPostagePurchaseClaimStore();

  async function simulatedPurchaseAttempt(buyCallCounter: { n: number }) {
    const claim = await claims.claim("order-concurrent-1", t0);
    if (claim.kind !== "claimed") return claim.kind;
    buyCallCounter.n++;
    await claims.markPurchased("order-concurrent-1", claim.claimToken, t0);
    return "purchased";
  }

  const counter = { n: 0 };
  const [a, b] = await Promise.all([simulatedPurchaseAttempt(counter), simulatedPurchaseAttempt(counter)]);
  assert.equal(counter.n, 1, "the real Chit Chats buy endpoint must only ever be reachable from ONE of two concurrent requests");
  assert.deepEqual([a, b].sort(), ["claimed_by_other", "purchased"]);
});

test("multi-instance: a stale purchase claim (instance crashed mid-buy-call) is recoverable, never stuck forever", async () => {
  const claims = new InMemoryChitChatsPostagePurchaseClaimStore();
  const crashed = await claims.claim("order-crash-1", t0);
  assert.equal(crashed.kind, "claimed");
  // Instance crashes here -- never calls markPurchased/markReconciliationRequired/release.

  const duringLease = await claims.claim("order-crash-1", new Date(t0.getTime() + 5000));
  assert.equal(duringLease.kind, "claimed_by_other", "must not be claimable while the lease could still be legitimately held");

  const afterLease = await claims.claim("order-crash-1", new Date(t0.getTime() + 61_000));
  assert.equal(afterLease.kind, "claimed", "a genuinely stale claim must eventually become recoverable, not stuck forever");
});

test("multi-instance: an ambiguous purchase outcome is NEVER auto-retried, even by a different instance, until explicitly reconciled", async () => {
  const claims = new InMemoryChitChatsPostagePurchaseClaimStore();
  const claim = await claims.claim("order-ambiguous-1", t0);
  await claims.markReconciliationRequired("order-ambiguous-1", (claim as { claimToken: string }).claimToken, t0);

  // A different instance, moments later, must refuse to treat this as safe to retry -- no amount
  // of elapsed time alone makes an ambiguous purchase outcome safe to guess at again.
  const anotherInstanceLater = await claims.claim("order-ambiguous-1", new Date(t0.getTime() + 1_000_000));
  assert.equal(anotherInstanceLater.kind, "reconciliation_required");

  // Only an EXPLICIT resolution (backed by a real, fresh Chit-Chats-side status check in the real
  // system -- not modeled here, this test only verifies the claim store's own contract) unblocks
  // it, and the resolution's answer (true/false) is respected exactly, never guessed.
  await claims.resolveReconciliation("order-ambiguous-1", false, new Date(t0.getTime() + 1_000_001));
  const nowRetryable = await claims.claim("order-ambiguous-1", new Date(t0.getTime() + 1_000_002));
  assert.equal(nowRetryable.kind, "claimed");
});

test("multi-instance: a successfully purchased order can never be purchased again, by any instance, at any later time", async () => {
  const claims = new InMemoryChitChatsPostagePurchaseClaimStore();
  const claim = await claims.claim("order-done-1", t0);
  await claims.markPurchased("order-done-1", (claim as { claimToken: string }).claimToken, t0);

  for (const laterOffset of [1, 1000, 1_000_000, 100_000_000]) {
    const attempt = await claims.claim("order-done-1", new Date(t0.getTime() + laterOffset));
    assert.equal(attempt.kind, "already_purchased", `order-done-1 must stay purchased forever (checked at +${laterOffset}ms)`);
  }
});
