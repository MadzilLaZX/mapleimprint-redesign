import { test } from "node:test";
import assert from "node:assert/strict";
import {
  decideCheckoutAttemptAction,
  decideSquareOrderClaimOutcome,
  type ExistingOrderForAttempt,
  type SquareOrderClaimResult,
} from "./checkoutAttemptState.ts";

function order(overrides: Partial<ExistingOrderForAttempt> = {}): ExistingOrderForAttempt {
  return { id: "order-1", reference: "MO-TESTREF01", status: "PENDING_PAYMENT", squareOrderId: null, ...overrides };
}

test("no existing order for this checkoutAttemptId -- a genuine first attempt, create a new order", () => {
  const action = decideCheckoutAttemptAction(null);
  assert.deepEqual(action, { kind: "CREATE_NEW_ORDER" });
});

test("SECURITY/CORRECTNESS -- an already-PAID order for this attempt returns success immediately, never calls Square again (the core double-charge fix)", () => {
  const action = decideCheckoutAttemptAction(order({ status: "PAID", squareOrderId: "sq-order-1" }));
  assert.deepEqual(action, { kind: "ALREADY_PAID", orderReference: "MO-TESTREF01" });
});

test("a PENDING_PAYMENT order with no Square Order yet reuses the SAME MapleOrder, but still needs a fresh Square Order", () => {
  const action = decideCheckoutAttemptAction(order({ status: "PENDING_PAYMENT", squareOrderId: null }));
  assert.deepEqual(action, { kind: "REUSE_ORDER_NEW_SQUARE_ORDER", orderId: "order-1", orderReference: "MO-TESTREF01" });
});

test("a PENDING_PAYMENT order that already has a Square Order reuses BOTH -- only a fresh Payment attempt is needed", () => {
  const action = decideCheckoutAttemptAction(order({ status: "PENDING_PAYMENT", squareOrderId: "sq-order-1" }));
  assert.deepEqual(action, { kind: "REUSE_ORDER_REUSE_SQUARE_ORDER", orderId: "order-1", orderReference: "MO-TESTREF01", squareOrderId: "sq-order-1" });
});

test("a PAYMENT_FAILED order (a genuine decline, not a lost response) is retried the same way as PENDING_PAYMENT -- reuses the order and its Square Order if one exists", () => {
  const withSquareOrder = decideCheckoutAttemptAction(order({ status: "PAYMENT_FAILED", squareOrderId: "sq-order-1" }));
  assert.equal(withSquareOrder.kind, "REUSE_ORDER_REUSE_SQUARE_ORDER");

  const withoutSquareOrder = decideCheckoutAttemptAction(order({ status: "PAYMENT_FAILED", squareOrderId: null }));
  assert.equal(withoutSquareOrder.kind, "REUSE_ORDER_NEW_SQUARE_ORDER");
});

test("a CANCELLED order is never silently resurrected by a stale retry -- rejected, customer must start a new checkout", () => {
  const action = decideCheckoutAttemptAction(order({ status: "CANCELLED" }));
  assert.deepEqual(action, { kind: "REJECT_CANCELLED_ORDER", orderReference: "MO-TESTREF01" });
});

test("every action for a non-null, non-PAID, non-CANCELLED order carries the SAME orderId/orderReference as the existing row -- never a different one", () => {
  const existing = order({ id: "order-xyz", reference: "MO-XYZ123", status: "PENDING_PAYMENT", squareOrderId: "sq-abc" });
  const action = decideCheckoutAttemptAction(existing);
  assert.ok(action.kind === "REUSE_ORDER_REUSE_SQUARE_ORDER");
  if (action.kind === "REUSE_ORDER_REUSE_SQUARE_ORDER") {
    assert.equal(action.orderId, "order-xyz");
    assert.equal(action.orderReference, "MO-XYZ123");
    assert.equal(action.squareOrderId, "sq-abc");
  }
});

// --- decideSquareOrderClaimOutcome: the DB-level guard closing the residual race between two
// requests for the SAME checkoutAttemptId both reaching REUSE_ORDER_NEW_SQUARE_ORDER before
// either has persisted a squareOrderId (migration 016, claim_square_order_creation()). ---

function claimResult(overrides: Partial<SquareOrderClaimResult> = {}): SquareOrderClaimResult {
  return { claimed: false, currentStatus: "PENDING_PAYMENT", currentSquareOrderId: null, orderReference: "MO-TESTREF01", ...overrides };
}

test("claim won -- proceed to create a Square Order, exactly as before this fix existed", () => {
  const outcome = decideSquareOrderClaimOutcome(claimResult({ claimed: true }));
  assert.deepEqual(outcome, { kind: "PROCEED_CREATE_SQUARE_ORDER" });
});

test("SECURITY/CORRECTNESS -- claim lost because a concurrent request already got the order to PAID: return success, never call Square", () => {
  const outcome = decideSquareOrderClaimOutcome(claimResult({ claimed: false, currentStatus: "PAID" }));
  assert.deepEqual(outcome, { kind: "ALREADY_PAID", orderReference: "MO-TESTREF01" });
});

test("SECURITY/CORRECTNESS -- claim lost because a concurrent request already created a Square Order: reuse it, never create a second one", () => {
  const outcome = decideSquareOrderClaimOutcome(claimResult({ claimed: false, currentSquareOrderId: "sq-winner" }));
  assert.deepEqual(outcome, { kind: "REUSE_EXISTING_SQUARE_ORDER", squareOrderId: "sq-winner" });
});

test("claim lost, order still PENDING_PAYMENT with no squareOrderId yet -- another claim is live and not stale; never race forward", () => {
  const outcome = decideSquareOrderClaimOutcome(claimResult({ claimed: false }));
  assert.deepEqual(outcome, { kind: "CONCURRENT_CLAIM_IN_PROGRESS" });
});

test("PAID status takes priority over a reported squareOrderId if somehow both are present on a lost claim", () => {
  const outcome = decideSquareOrderClaimOutcome(claimResult({ claimed: false, currentStatus: "PAID", currentSquareOrderId: "sq-1" }));
  assert.deepEqual(outcome, { kind: "ALREADY_PAID", orderReference: "MO-TESTREF01" });
});
