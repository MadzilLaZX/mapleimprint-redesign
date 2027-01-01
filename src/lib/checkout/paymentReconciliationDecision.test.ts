import { test } from "node:test";
import assert from "node:assert/strict";
import { decidePaymentReconciliationAction } from "./paymentReconciliationDecision";

test("non-COMPLETED payment is left unresolved regardless of match", () => {
  const result = decidePaymentReconciliationAction({
    squarePaymentId: "pay_1",
    paymentStatus: "PENDING",
    matchedOrder: { id: "order_1", status: "PENDING_PAYMENT", squarePaymentId: null },
  });
  assert.deepEqual(result, { kind: "still_unresolved" });
});

test("no matching order at all -- still unresolved, never fabricated", () => {
  const result = decidePaymentReconciliationAction({
    squarePaymentId: "pay_1",
    paymentStatus: "COMPLETED",
    matchedOrder: null,
  });
  assert.deepEqual(result, { kind: "still_unresolved" });
});

test("order already linked to this exact payment -- already resolved, no write", () => {
  const result = decidePaymentReconciliationAction({
    squarePaymentId: "pay_1",
    paymentStatus: "COMPLETED",
    matchedOrder: { id: "order_1", status: "PAID", squarePaymentId: "pay_1" },
  });
  assert.deepEqual(result, { kind: "already_resolved" });
});

test("order linked to a DIFFERENT payment -- flagged, never overwritten", () => {
  const result = decidePaymentReconciliationAction({
    squarePaymentId: "pay_new",
    paymentStatus: "COMPLETED",
    matchedOrder: { id: "order_1", status: "PAID", squarePaymentId: "pay_old" },
  });
  assert.equal(result.kind, "flagged_for_review");
});

test("order with no linked payment, PENDING_PAYMENT -- recoverable", () => {
  const result = decidePaymentReconciliationAction({
    squarePaymentId: "pay_1",
    paymentStatus: "COMPLETED",
    matchedOrder: { id: "order_1", status: "PENDING_PAYMENT", squarePaymentId: null },
  });
  assert.deepEqual(result, { kind: "recover", orderId: "order_1" });
});

test("order with no linked payment, PAYMENT_FAILED -- recoverable (Square later completed it)", () => {
  const result = decidePaymentReconciliationAction({
    squarePaymentId: "pay_1",
    paymentStatus: "COMPLETED",
    matchedOrder: { id: "order_1", status: "PAYMENT_FAILED", squarePaymentId: null },
  });
  assert.deepEqual(result, { kind: "recover", orderId: "order_1" });
});

test("order with no linked payment but CANCELLED -- flagged, never resurrected", () => {
  const result = decidePaymentReconciliationAction({
    squarePaymentId: "pay_1",
    paymentStatus: "COMPLETED",
    matchedOrder: { id: "order_1", status: "CANCELLED", squarePaymentId: null },
  });
  assert.equal(result.kind, "flagged_for_review");
});
