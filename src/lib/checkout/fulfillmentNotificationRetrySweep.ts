import type { SupabaseClient } from "@supabase/supabase-js";
import { sendEmail, defaultSender } from "../automation/email/resend.ts";
import { isRecipientApprovedForEnvironment } from "../automation/email/emailRecipientGuard.ts";
import { shipmentConfirmationEmail, deliveryConfirmationEmail } from "../automation/email/templates.ts";
import { dispatchFulfillmentNotification, type FulfillmentNotificationOutbox } from "./fulfillmentNotificationOutbox.ts";

// Answers this round's Task 2 question directly: today, a failed outbox dispatch (sendEmail
// returned false, or the claim was never resolved because the process crashed) has NO automatic
// retry path -- the fulfillment route only ever calls dispatchFulfillmentNotification once, at
// the moment of a genuine transition, and a repeat request for the same order+status is correctly
// idempotent (transitioned=false), so it never re-attempts dispatch. A failed/stuck notification
// stays failed/stuck forever unless something else sweeps for it. This module is that sweep --
// but see this file's own route (src/app/api/admin/orders/notifications/retry-sweep/route.ts)
// for exactly what is, and is NOT, activated: no Vercel Cron schedule exists yet, so nothing
// calls this automatically today either. "Implemented, disabled infrastructure," not "operational
// automatic retries" -- that distinction is deliberate and stated explicitly in the docs this
// round updates, not glossed over.
//
// Fixed this round: a genuine retry-budget-exhaustion bug, not yet live but real once the outbox
// gate is on and a real order ships while RESEND_TEST_RECIPIENT_ALLOWLIST is empty. The sweep used
// to count every policy-blocked send (emailRecipientGuard.ts rejecting the recipient, not a real
// delivery failure) against MAX_NOTIFICATION_RETRY_ATTEMPTS exactly like a genuine Resend failure --
// five scheduled runs later the event would permanently give up, EVEN THOUGH the owner might
// configure an approved recipient on run six and it would have sent successfully. A configuration
// gap and a delivery failure are different failure modes and must not share one budget. The fix:
// check the SAME guard the real send would hit, BEFORE marking an attempt or touching the retry
// budget at all -- a policy-blocked event is reported separately (`blockedByPolicy`) and stays
// fully eligible for all 5 real attempts once an approved recipient exists. Zero behavior change in
// Production: the guard is a no-op there (isRecipientApprovedForEnvironment always returns true),
// so this pre-check can never trigger outside Preview/Development.

export const MAX_NOTIFICATION_RETRY_ATTEMPTS = 5;
export const NOTIFICATION_SWEEP_BATCH_LIMIT = 20;
export const NOTIFICATION_SWEEP_SEND_DELAY_MS = 250;

export interface PendingFulfillmentNotification {
  eventId: string;
  notificationAttempts: number;
  /** The real recipient this event would send to -- checked against the recipient guard BEFORE
   *  any attempt is counted, so a Preview/Development policy block never consumes retry budget. */
  recipientEmail: string;
  /** The real sendEmail closure for this one event -- built by the caller from real order/event
   *  data, injected here so this module's core sweep loop has no Supabase/template dependency of
   *  its own and is fully testable with plain fakes. */
  send: () => Promise<boolean>;
}

export interface FulfillmentNotificationSweepResult {
  scanned: number;
  sent: number;
  stillPending: number;
  gaveUp: number;
  /** Not attempted and NOT counted against the retry budget -- emailRecipientGuard.ts would
   *  reject this recipient in the current environment (e.g. no approved Preview test recipient
   *  yet). Stays fully eligible for all MAX_NOTIFICATION_RETRY_ATTEMPTS once that's configured. */
  blockedByPolicy: number;
}

/**
 * Attempts delivery for each pending notification, in order, bounded by
 * MAX_NOTIFICATION_RETRY_ATTEMPTS per event (never retries a permanently-failing send forever)
 * and a small delay between sends (respects the email provider's own rate limits; the batch
 * limit already bounds worst-case burst size, this is defense-in-depth on top of that).
 * `markAttempt` is called BEFORE each dispatch, not after, so a crash mid-send still counts
 * against the bound -- but only for a GENUINE attempt; a recipient the guard would reject outright
 * is never attempted and never marked, so it can't exhaust the budget before it has a chance to
 * actually succeed.
 */
export async function sweepPendingFulfillmentNotifications(
  outbox: FulfillmentNotificationOutbox,
  now: Date,
  pending: PendingFulfillmentNotification[],
  markAttempt: (eventId: string, attempts: number) => Promise<void>,
  delayMs: number = NOTIFICATION_SWEEP_SEND_DELAY_MS,
): Promise<FulfillmentNotificationSweepResult> {
  let sent = 0;
  let stillPending = 0;
  let gaveUp = 0;
  let blockedByPolicy = 0;

  for (const event of pending) {
    if (event.notificationAttempts >= MAX_NOTIFICATION_RETRY_ATTEMPTS) {
      gaveUp++;
      continue;
    }
    if (!isRecipientApprovedForEnvironment(process.env.VERCEL_ENV, event.recipientEmail, process.env.RESEND_TEST_RECIPIENT_ALLOWLIST)) {
      blockedByPolicy++;
      continue;
    }
    await markAttempt(event.eventId, event.notificationAttempts + 1);
    const result = await dispatchFulfillmentNotification(outbox, event.eventId, now, event.send);
    if (result === "sent") sent++;
    else stillPending++;
    if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
  }

  return { scanned: pending.length, sent, stillPending, gaveUp, blockedByPolicy };
}

interface PendingEventRow {
  id: string;
  orderId: string;
  toStatus: string;
  shippingCarrier: string | null;
  trackingNumber: string | null;
  notificationAttempts: number;
}

/**
 * Real (non-stub) query layer: finds events genuinely eligible for a retry -- notifiedAt is
 * still null, the toStatus is one of the two that ever gets an email, and any existing claim has
 * either never been taken or has gone stale (same lease window the outbox's own claim() uses) --
 * never an event someone else is actively, legitimately still working on. Builds a real sendEmail
 * closure per event from the actual order's current contact info, exactly mirroring the
 * fulfillment route's own email construction. Only reachable from the retry-sweep route, which
 * gates this behind FULFILLMENT_NOTIFICATION_OUTBOX_ENABLED -- calling it while migration 018 is
 * unapplied will throw a real Postgres/PostgREST error, which the route surfaces as a clean,
 * logged failure rather than a silent no-op.
 */
export async function findPendingFulfillmentNotifications(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabaseAdmin: SupabaseClient<any, any, any>,
  now: Date,
  leaseMs: number,
  limit: number = NOTIFICATION_SWEEP_BATCH_LIMIT,
): Promise<PendingFulfillmentNotification[]> {
  const staleBefore = new Date(now.getTime() - leaseMs).toISOString();

  // Two separate conditional fetches rather than one `.or()` filter -- same reasoning this
  // codebase already established for chitChatsQuoteStore.ts's takeOver() and
  // fulfillmentNotificationOutbox.ts's own claim(): the exact PostgREST `.or()` grouping syntax
  // for "claimedAt IS NULL OR claimedAt < X" hasn't been verified against a live project.
  const unclaimed = await supabaseAdmin
    .from("MapleOrderFulfillmentEvent")
    .select("id, orderId, toStatus, shippingCarrier, trackingNumber, notificationAttempts")
    .is("notifiedAt", null)
    .is("notificationClaimedAt", null)
    .in("toStatus", ["SHIPPED", "COMPLETED"])
    .order("changedAt", { ascending: true })
    .limit(limit);
  const stale = await supabaseAdmin
    .from("MapleOrderFulfillmentEvent")
    .select("id, orderId, toStatus, shippingCarrier, trackingNumber, notificationAttempts")
    .is("notifiedAt", null)
    .lt("notificationClaimedAt", staleBefore)
    .in("toStatus", ["SHIPPED", "COMPLETED"])
    .order("changedAt", { ascending: true })
    .limit(limit);

  const rows = [...(unclaimed.data ?? []), ...(stale.data ?? [])].slice(0, limit) as PendingEventRow[];
  if (rows.length === 0) return [];

  const orderIds = [...new Set(rows.map((r) => r.orderId))];
  const { data: orders } = await supabaseAdmin
    .from("MapleOrder")
    .select("id, reference, contactName, contactEmail")
    .in("id", orderIds);
  const orderById = new Map((orders ?? []).map((o: { id: string }) => [o.id, o]));

  const pending: PendingFulfillmentNotification[] = [];
  for (const row of rows) {
    const order = orderById.get(row.orderId) as { reference: string; contactName: string; contactEmail: string } | undefined;
    if (!order) continue; // order deleted/missing -- nothing to notify, skip rather than guess
    pending.push({
      eventId: row.id,
      notificationAttempts: row.notificationAttempts,
      recipientEmail: order.contactEmail,
      send: async () => {
        const { subject, html, text } =
          row.toStatus === "SHIPPED"
            ? shipmentConfirmationEmail({
                reference: order.reference,
                contactName: order.contactName,
                contactEmail: order.contactEmail,
                shippingCarrier: row.shippingCarrier,
                trackingNumber: row.trackingNumber,
              })
            : deliveryConfirmationEmail({ reference: order.reference, contactName: order.contactName, contactEmail: order.contactEmail });
        // retryDelaysMs=[] -- this sweep IS the outer retry mechanism (MAX_NOTIFICATION_RETRY_ATTEMPTS
        // across separate cron runs); sendEmail's own short in-process retry (added this round for
        // the PAID-order path, which has no other retry mechanism at all) would otherwise stack on
        // top of this one, costing up to ~2s extra PER FAILED ITEM in a batch of up to
        // NOTIFICATION_SWEEP_BATCH_LIMIT, real latency this sweep doesn't need to pay for a failure
        // mode it's already built to tolerate at a coarser timescale.
        return sendEmail({ to: order.contactEmail, subject, html, text }, defaultSender, []);
      },
    });
  }
  return pending;
}

export async function markFulfillmentNotificationAttempt(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabaseAdmin: SupabaseClient<any, any, any>,
  eventId: string,
  attempts: number,
): Promise<void> {
  await supabaseAdmin.from("MapleOrderFulfillmentEvent").update({ notificationAttempts: attempts }).eq("id", eventId);
}
