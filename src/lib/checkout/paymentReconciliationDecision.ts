/**
 * Pure decision logic for the payment reconciliation sweep (src/lib/checkout/paymentReconciliation.ts).
 * Kept separate from any DB/Square call so every branch is directly unit-testable, same pattern as
 * classifyWebhookEventInsert (webhookEventClassification.ts) and decideSquareOrderClaimOutcome
 * (checkoutAttemptState.ts).
 *
 * Authorized by the owner (2027-01-02) as part of Round 7's production-grade reconciliation
 * requirement, with explicit constraints: "Automatically recover transactions only where the
 * association is deterministic and verified. Flag genuinely unmatched or ambiguous transactions
 * for manual investigation. Never fabricate orders, automatically issue refunds, or initiate
 * additional charges." Every branch below honors that: "recover" only fires for an unambiguous
 * match (an existing order, not yet linked to any payment), never for a conflict, and never
 * creates a MapleOrder row that doesn't already exist.
 */

export type PaymentReconciliationAction =
  | { kind: "recover"; orderId: string }
  | { kind: "already_resolved" }
  | { kind: "flagged_for_review"; reason: string }
  | { kind: "still_unresolved" };

export interface MatchedOrderForReconciliation {
  id: string;
  status: string;
  squarePaymentId: string | null;
}

const RECOVERABLE_STATUSES = new Set(["PENDING_PAYMENT", "PAYMENT_FAILED"]);

export function decidePaymentReconciliationAction(params: {
  squarePaymentId: string;
  paymentStatus: string;
  matchedOrder: MatchedOrderForReconciliation | null;
}): PaymentReconciliationAction {
  const { squarePaymentId, paymentStatus, matchedOrder } = params;

  if (paymentStatus !== "COMPLETED") {
    // Reconciliation only ever acts on a payment Square itself reports as COMPLETED -- anything
    // else (PENDING/CANCELED/FAILED) has nothing to recover and is deliberately left alone.
    return { kind: "still_unresolved" };
  }

  if (!matchedOrder) {
    return { kind: "still_unresolved" };
  }

  if (matchedOrder.squarePaymentId === squarePaymentId) {
    // Already correctly linked -- most likely the normal webhook path won the race after this
    // payment was first flagged unresolved. Nothing to do; safe to mark resolved.
    return { kind: "already_resolved" };
  }

  if (matchedOrder.squarePaymentId) {
    // The matched order already has a DIFFERENT payment attached. Recording this payment over it
    // would silently overwrite a real payment record -- exactly what "never fabricate orders...
    // flag genuinely ambiguous transactions" rules out doing automatically.
    return {
      kind: "flagged_for_review",
      reason: `Matched MapleOrder ${matchedOrder.id} already has a different squarePaymentId recorded.`,
    };
  }

  if (!RECOVERABLE_STATUSES.has(matchedOrder.status)) {
    // An order that's CANCELLED (or already PAID/refunded under some other payment, covered
    // above) is not a safe automatic-recovery target -- e.g. a cancelled order should not be
    // silently resurrected by a reconciliation sweep.
    return {
      kind: "flagged_for_review",
      reason: `Matched MapleOrder ${matchedOrder.id} has status ${matchedOrder.status}, not eligible for automatic recovery.`,
    };
  }

  return { kind: "recover", orderId: matchedOrder.id };
}
