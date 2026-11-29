/** Pure decision logic for the durable payment-attempt state model from
 *  docs/payment-idempotency-design.md -- wired into /api/checkout/pay/route.ts (live-tested
 *  against Square sandbox; migrations 011-013). Deliberately has zero dependency on Supabase or
 *  Square's SDK: given "what MapleOrder (if any) already exists for this stable checkoutAttemptId,"
 *  decide what the route should do next. The actual DB lookup and Square calls stay in the route;
 *  this function only makes the decision testable in isolation, with a fake DB/Square client. */

export type MapleOrderStatus = "PENDING_PAYMENT" | "PAID" | "PAYMENT_FAILED" | "CANCELLED";

export interface ExistingOrderForAttempt {
  id: string;
  reference: string;
  status: MapleOrderStatus;
  squareOrderId: string | null;
}

export type CheckoutAttemptAction =
  /** No order has ever been created for this checkoutAttemptId -- this is genuinely the first
   *  attempt. Create a new MapleOrder/MapleOrderLine/PaymentAttempt and a new Square Order, same
   *  as today's behavior. */
  | { kind: "CREATE_NEW_ORDER" }
  /** A prior attempt for this SAME checkoutAttemptId already succeeded -- possibly one whose
   *  synchronous response never reached this browser (the exact lost-response scenario this
   *  model exists to close). Return success immediately. Must NEVER call Square again here. */
  | { kind: "ALREADY_PAID"; orderReference: string }
  /** An order exists for this attempt and isn't paid yet, but Square never got far enough to
   *  create a Square Order for it (e.g. the previous call failed before that step). Reuse the
   *  same MapleOrder row -- do not create a second one -- but a fresh Square Order is still
   *  needed. */
  | { kind: "REUSE_ORDER_NEW_SQUARE_ORDER"; orderId: string; orderReference: string }
  /** An order exists, isn't paid yet, and already has a Square Order -- reuse BOTH; only a new
   *  Payment (with a fresh idempotencyKey, since the source token is necessarily fresh too) needs
   *  to be attempted against the existing Square Order. */
  | { kind: "REUSE_ORDER_REUSE_SQUARE_ORDER"; orderId: string; orderReference: string; squareOrderId: string }
  /** The order for this checkoutAttemptId was explicitly cancelled (e.g. by an admin) --
   *  deliberately NOT silently resurrected by a stale retry. The route should reject this and
   *  tell the customer to start a new checkout (a fresh page load mints a new checkoutAttemptId). */
  | { kind: "REJECT_CANCELLED_ORDER"; orderReference: string };

/** Raw result of the claim_square_order_creation() RPC (supabase/migrations/016_square_order_
 *  creation_claim.sql) -- the atomic DB-level guard against the one race decideCheckoutAttemptAction
 *  alone can't close: two requests for the SAME checkoutAttemptId both seeing
 *  REUSE_ORDER_NEW_SQUARE_ORDER because neither has persisted a squareOrderId yet. */
export interface SquareOrderClaimResult {
  claimed: boolean;
  currentStatus: MapleOrderStatus | null;
  currentSquareOrderId: string | null;
  orderReference: string | null;
}

export type SquareOrderClaimOutcome =
  /** This request won the claim -- proceed to call square.orders.create(), exactly as before. */
  | { kind: "PROCEED_CREATE_SQUARE_ORDER" }
  /** A concurrent request for this order already completed payment between this request's
   *  earlier checkoutAttemptId lookup and this claim attempt -- return success, never call Square. */
  | { kind: "ALREADY_PAID"; orderReference: string }
  /** A concurrent request already created a Square Order for this same MapleOrder -- reuse it
   *  rather than creating a second one; Square's own "order already paid" rejection (confirmed
   *  live, migrations 012/013) is still the final backstop if that request's payment lands first. */
  | { kind: "REUSE_EXISTING_SQUARE_ORDER"; squareOrderId: string }
  /** Another request's claim is still live (not stale) -- never race forward; the caller should
   *  return a "still processing, try again shortly" response, same tone as the existing
   *  payment.status !== "COMPLETED" response in /api/checkout/pay. */
  | { kind: "CONCURRENT_CLAIM_IN_PROGRESS" };

export function decideSquareOrderClaimOutcome(result: SquareOrderClaimResult): SquareOrderClaimOutcome {
  if (result.claimed) return { kind: "PROCEED_CREATE_SQUARE_ORDER" };
  if (result.currentStatus === "PAID" && result.orderReference) {
    return { kind: "ALREADY_PAID", orderReference: result.orderReference };
  }
  if (result.currentSquareOrderId) {
    return { kind: "REUSE_EXISTING_SQUARE_ORDER", squareOrderId: result.currentSquareOrderId };
  }
  return { kind: "CONCURRENT_CLAIM_IN_PROGRESS" };
}

export function decideCheckoutAttemptAction(existingOrder: ExistingOrderForAttempt | null): CheckoutAttemptAction {
  if (!existingOrder) return { kind: "CREATE_NEW_ORDER" };

  if (existingOrder.status === "PAID") {
    return { kind: "ALREADY_PAID", orderReference: existingOrder.reference };
  }

  if (existingOrder.status === "CANCELLED") {
    return { kind: "REJECT_CANCELLED_ORDER", orderReference: existingOrder.reference };
  }

  // PENDING_PAYMENT or PAYMENT_FAILED -- a real retry of a not-yet-successful attempt.
  if (existingOrder.squareOrderId) {
    return {
      kind: "REUSE_ORDER_REUSE_SQUARE_ORDER",
      orderId: existingOrder.id,
      orderReference: existingOrder.reference,
      squareOrderId: existingOrder.squareOrderId,
    };
  }
  return { kind: "REUSE_ORDER_NEW_SQUARE_ORDER", orderId: existingOrder.id, orderReference: existingOrder.reference };
}
