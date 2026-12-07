import { test } from "node:test";
import assert from "node:assert/strict";
import {
  InMemoryChitChatsPostagePurchaseClaimStore,
  DEFAULT_PURCHASE_CLAIM_LEASE_MS,
} from "./chitChatsPostagePurchaseClaim.ts";

const now = new Date("2026-12-07T00:00:00Z");

test("claim: a fresh order is claimable", async () => {
  const store = new InMemoryChitChatsPostagePurchaseClaimStore();
  const outcome = await store.claim("order-1", now);
  assert.equal(outcome.kind, "claimed");
});

test("claim: a second claim while the first's lease is still live returns claimed_by_other -- the real cross-instance protection the GET-status preflight alone cannot provide", async () => {
  const store = new InMemoryChitChatsPostagePurchaseClaimStore();
  await store.claim("order-1", now);
  const second = await store.claim("order-1", new Date(now.getTime() + 1000));
  assert.equal(second.kind, "claimed_by_other");
});

test("claim: after the lease expires (e.g. the claiming instance crashed), a new claim succeeds", async () => {
  const store = new InMemoryChitChatsPostagePurchaseClaimStore();
  await store.claim("order-1", now);
  const later = new Date(now.getTime() + DEFAULT_PURCHASE_CLAIM_LEASE_MS + 1);
  const reclaimed = await store.claim("order-1", later);
  assert.equal(reclaimed.kind, "claimed");
});

test("claim: an order already marked PURCHASED can never be claimed again, at any point in the future", async () => {
  const store = new InMemoryChitChatsPostagePurchaseClaimStore();
  const claim = await store.claim("order-1", now);
  await store.markPurchased("order-1", (claim as { claimToken: string }).claimToken, now);
  const second = await store.claim("order-1", new Date(now.getTime() + DEFAULT_PURCHASE_CLAIM_LEASE_MS * 100));
  assert.equal(second.kind, "already_purchased");
});

test("markPurchased: fails (CAS) if the claim token doesn't match -- a lost/stale claim can never falsely confirm a purchase", async () => {
  const store = new InMemoryChitChatsPostagePurchaseClaimStore();
  await store.claim("order-1", now);
  const marked = await store.markPurchased("order-1", "wrong-token", now);
  assert.equal(marked, false);
  assert.equal(store.peek("order-1")?.state, "PURCHASE_IN_PROGRESS");
});

test("markReconciliationRequired: blocks every future claim until explicitly resolved -- never auto-retried", async () => {
  const store = new InMemoryChitChatsPostagePurchaseClaimStore();
  const claim = await store.claim("order-1", now);
  await store.markReconciliationRequired("order-1", (claim as { claimToken: string }).claimToken, now);

  // Even long after any lease would have expired, a plain claim attempt must NOT succeed --
  // reconciliation requires an explicit, informed decision (resolveReconciliation), not a timeout.
  const attempt = await store.claim("order-1", new Date(now.getTime() + DEFAULT_PURCHASE_CLAIM_LEASE_MS * 1000));
  assert.equal(attempt.kind, "reconciliation_required");
});

test("resolveReconciliation(confirmedPurchased=true): transitions to PURCHASED, blocking all future claims", async () => {
  const store = new InMemoryChitChatsPostagePurchaseClaimStore();
  const claim = await store.claim("order-1", now);
  await store.markReconciliationRequired("order-1", (claim as { claimToken: string }).claimToken, now);
  const resolved = await store.resolveReconciliation("order-1", true, now);
  assert.equal(resolved, true);
  const attempt = await store.claim("order-1", now);
  assert.equal(attempt.kind, "already_purchased");
});

test("resolveReconciliation(confirmedPurchased=false): releases back to ready -- a genuinely confirmed-not-purchased order can be retried", async () => {
  const store = new InMemoryChitChatsPostagePurchaseClaimStore();
  const claim = await store.claim("order-1", now);
  await store.markReconciliationRequired("order-1", (claim as { claimToken: string }).claimToken, now);
  const resolved = await store.resolveReconciliation("order-1", false, now);
  assert.equal(resolved, true);
  const attempt = await store.claim("order-1", now);
  assert.equal(attempt.kind, "claimed");
});

test("resolveReconciliation: fails (CAS) against a row that isn't actually in RECONCILIATION_REQUIRED -- can never clobber a newer claim", async () => {
  const store = new InMemoryChitChatsPostagePurchaseClaimStore();
  await store.claim("order-1", now); // plain in-progress, never flagged ambiguous
  const resolved = await store.resolveReconciliation("order-1", true, now);
  assert.equal(resolved, false);
});

test("release: a definite, known-not-attempted failure (e.g. gate disabled, validation error) can be retried immediately -- no persisted state, no waiting", async () => {
  const store = new InMemoryChitChatsPostagePurchaseClaimStore();
  const claim = await store.claim("order-1", now);
  const released = await store.release("order-1", (claim as { claimToken: string }).claimToken);
  assert.equal(released, true);
  const retry = await store.claim("order-1", new Date(now.getTime() + 1));
  assert.equal(retry.kind, "claimed");
});

test("release: fails (CAS) once already marked PURCHASED -- can never un-confirm a real purchase", async () => {
  const store = new InMemoryChitChatsPostagePurchaseClaimStore();
  const claim = await store.claim("order-1", now);
  const token = (claim as { claimToken: string }).claimToken;
  await store.markPurchased("order-1", token, now);
  const released = await store.release("order-1", token);
  assert.equal(released, false);
});

test("two concurrent purchase attempts for the SAME order: only one can ever win the claim, closing the real gap the GET-status preflight alone leaves open", async () => {
  const store = new InMemoryChitChatsPostagePurchaseClaimStore();
  const [a, b] = await Promise.all([store.claim("order-1", now), store.claim("order-1", now)]);
  const kinds = [a.kind, b.kind].sort();
  assert.deepEqual(kinds, ["claimed", "claimed_by_other"]);
});

test("different orders never interfere with each other's claims", async () => {
  const store = new InMemoryChitChatsPostagePurchaseClaimStore();
  const a = await store.claim("order-a", now);
  const b = await store.claim("order-b", now);
  assert.equal(a.kind, "claimed");
  assert.equal(b.kind, "claimed");
});
