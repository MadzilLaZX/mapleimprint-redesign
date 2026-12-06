// Closes a real duplicate-notification race in /api/admin/orders/[reference]/fulfillment: that
// route decides whether to send a shipment/delivery email by comparing fulfillmentStatus read
// BEFORE calling transition_order_fulfillment_status() against the status AFTER -- but that read
// is a separate, unlocked SELECT, not inside the RPC's own `for update` row lock
// (014_order_fulfillment_status.sql). Two near-simultaneous requests for the same order AND THE
// SAME target status (a staff double-click, or a client retry after a dropped connection) can
// both read the SAME "before" status, then both observe the SAME "after" status once the RPC's
// lock resolves them in some order -- the RPC itself correctly treats the second as an idempotent
// no-op, but the ROUTE has no way to tell the two calls apart from its own pre-fetched snapshot,
// so both would conclude "genuine new transition" and both would send the customer a duplicate
// email.
//
// The fully correct fix is for the RPC itself to report, atomically inside its own row lock,
// whether a REAL transition happened -- see supabase/migrations/017_fulfillment_transition_flag.sql
// (prepared, NOT applied: Supabase staging access has been unavailable this round to test a new
// migration against, and this round's directive explicitly requires any migration be verified in
// staging before being treated as real). Until that lands, this provides a same-process mutual
// exclusion keyed by (orderId, toStatus), which closes the realistic version of this race today: a
// staff member's double-click or a UI retry targets the exact same status and almost always lands
// on the SAME warm serverless instance within the same short window.
//
// Deliberately keyed by (orderId, toStatus), NOT orderId alone -- two requests for the SAME order
// but DIFFERENT target statuses (e.g. one staff member clicking "Mark Shipped" while another,
// looking at a stale page, clicks "Mark Completed") are legitimately different actions, each
// already made safe independently by the RPC's own row lock and allowed-transition checks; merging
// them under one lock would make the second request silently receive the FIRST request's response
// for a status it never asked for, which would be a new, worse bug than the one this fixes.
//
// NOT a claim of cross-instance durability -- two requests landing on genuinely different
// serverless instances at the exact same moment would still both pass through (same caveat
// chitChatsPostagePurchase.ts's postagePurchaseInFlight documents for the same reason).
const inFlightTransitions = new Map<string, Promise<unknown>>();

export async function withFulfillmentNotificationLock<T>(orderId: string, toStatus: string, attempt: () => Promise<T>): Promise<T> {
  const key = `${orderId}:${toStatus}`;
  const existing = inFlightTransitions.get(key);
  if (existing) return existing as Promise<T>;

  const promise = attempt().finally(() => {
    inFlightTransitions.delete(key);
  });
  inFlightTransitions.set(key, promise);
  return promise;
}
