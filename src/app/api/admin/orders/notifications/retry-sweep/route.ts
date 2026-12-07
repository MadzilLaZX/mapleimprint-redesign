import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/server/supabaseAdmin";
import { isFulfillmentNotificationOutboxEnabled } from "@/lib/checkout/fulfillmentNotificationOutboxGate";
import { SupabaseFulfillmentNotificationOutbox, DEFAULT_NOTIFICATION_LEASE_MS } from "@/lib/checkout/fulfillmentNotificationOutbox";
import {
  sweepPendingFulfillmentNotifications,
  findPendingFulfillmentNotifications,
  markFulfillmentNotificationAttempt,
} from "@/lib/checkout/fulfillmentNotificationRetrySweep";

/**
 * Answers this round's Task 2 directly: today, a failed shipment/delivery-email dispatch has NO
 * automatic retry -- the fulfillment route only ever calls dispatchFulfillmentNotification once,
 * at the moment of a genuine transition. This route is the retry mechanism, but it is
 * "implemented, disabled infrastructure," NOT an operational automatic retry:
 *
 *   - NOT a live scheduler -- nothing calls this route automatically. No Vercel Cron entry exists
 *     in vercel.json; adding one is a separate, explicit, future activation step (same posture as
 *     the existing /api/admin/chit-chats-quotes/cleanup/route.ts, which this route deliberately
 *     mirrors).
 *   - Gated behind FULFILLMENT_NOTIFICATION_OUTBOX_ENABLED (default OFF) -- returns a clear,
 *     honest "not enabled" response rather than attempting a sweep that would reference
 *     migration 018's columns before they're confirmed active.
 *   - Protected the same way every other /api/admin/* route is today: src/proxy.ts's matcher
 *     requires a valid staff session cookie -- so a staff member CAN trigger a manual sweep right
 *     now, safely, once the gate above is on and the migration is applied; nothing here sends a
 *     real email while the gate is off; see fulfillmentNotificationOutboxGate.ts.
 *
 * CAVEAT for whoever adds the Vercel Cron entry later (identical to the cleanup route's own
 * caveat): Cron invocations don't carry a staff session cookie, so this route as written would
 * reject them too. Wiring that in -- Vercel's own documented `Authorization: Bearer $CRON_SECRET`
 * convention -- is part of that same future activation step, not added speculatively here before
 * a schedule exists. See docs/staging-migration-runbook-017-020.md and
 * docs/shipping-configuration.md for the exact sequencing this depends on.
 */
export async function POST() {
  if (!isFulfillmentNotificationOutboxEnabled()) {
    return NextResponse.json(
      { error: "The notification outbox is not enabled (FULFILLMENT_NOTIFICATION_OUTBOX_ENABLED). Nothing to sweep." },
      { status: 503 },
    );
  }

  const supabaseAdmin = createAdminClient();
  const now = new Date();

  let pending: Awaited<ReturnType<typeof findPendingFulfillmentNotifications>>;
  try {
    pending = await findPendingFulfillmentNotifications(supabaseAdmin, now, DEFAULT_NOTIFICATION_LEASE_MS);
  } catch (err) {
    console.error("[admin] fulfillment notification retry sweep: could not query pending events (is migration 018 applied?):", err);
    return NextResponse.json({ error: "Couldn't query pending notifications -- see server logs. If migration 018 hasn't been applied yet, this is expected." }, { status: 502 });
  }

  const outbox = new SupabaseFulfillmentNotificationOutbox(supabaseAdmin);
  const result = await sweepPendingFulfillmentNotifications(outbox, now, pending, (eventId, attempts) =>
    markFulfillmentNotificationAttempt(supabaseAdmin, eventId, attempts),
  );

  return NextResponse.json({ ok: true, ...result });
}
