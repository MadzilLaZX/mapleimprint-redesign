/**
 * Pure decision logic for the refund half of the reconciliation sweep. Deliberately much simpler
 * than paymentReconciliationDecision.ts: record_order_refund() (migrations 021/023/026) is ALREADY
 * a fully idempotent, atomic RPC that itself handles duplicate delivery, partial refunds,
 * multiple partial refunds, full refunds, and already-sent notifications, keyed on squareRefundId
 * -- exactly the same RPC the webhook route already calls. This module's only real job is the
 * deterministic-matching decision the owner's authorization calls for: is there a local order to
 * attach this refund to at all. Everything downstream of "yes" is a call to the SAME existing
 * idempotent mechanism, not new logic that needs to re-prove partial/duplicate correctness
 * (already covered by refundTracking.pglite.test.ts / the migration 023/026 checkpoints).
 */

export type RefundReconciliationAction =
  | { kind: "record"; orderId: string; totalCents: number; refundedCentsSoFar: number }
  | { kind: "still_unresolved" };

export function decideRefundReconciliationAction(params: {
  refundStatus: string;
  matchedOrder: { id: string; totalCents: number; refundedCents: number } | null;
}): RefundReconciliationAction {
  if (params.refundStatus !== "COMPLETED") return { kind: "still_unresolved" };
  if (!params.matchedOrder) return { kind: "still_unresolved" };
  return {
    kind: "record",
    orderId: params.matchedOrder.id,
    totalCents: params.matchedOrder.totalCents,
    refundedCentsSoFar: params.matchedOrder.refundedCents,
  };
}
