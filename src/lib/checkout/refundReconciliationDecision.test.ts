import { test } from "node:test";
import assert from "node:assert/strict";
import { decideRefundReconciliationAction } from "./refundReconciliationDecision";

test("non-COMPLETED refund -- left unresolved", () => {
  const result = decideRefundReconciliationAction({
    refundStatus: "PENDING",
    matchedOrder: { id: "order_1", totalCents: 1000, refundedCents: 0 },
  });
  assert.deepEqual(result, { kind: "still_unresolved" });
});

test("no matching order -- still unresolved, never fabricated", () => {
  const result = decideRefundReconciliationAction({ refundStatus: "COMPLETED", matchedOrder: null });
  assert.deepEqual(result, { kind: "still_unresolved" });
});

test("matched order -- always 'record', letting record_order_refund's own idempotency decide duplicate/partial/full", () => {
  const result = decideRefundReconciliationAction({
    refundStatus: "COMPLETED",
    matchedOrder: { id: "order_1", totalCents: 1581, refundedCents: 100 },
  });
  assert.deepEqual(result, { kind: "record", orderId: "order_1", totalCents: 1581, refundedCentsSoFar: 100 });
});
