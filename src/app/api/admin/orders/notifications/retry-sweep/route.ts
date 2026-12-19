import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/server/supabaseAdmin";
import { isFulfillmentNotificationOutboxEnabled } from "@/lib/checkout/fulfillmentNotificationOutboxGate";
import { SupabaseFulfillmentNotificationOutbox, DEFAULT_NOTIFICATION_LEASE_MS } from "@/lib/checkout/fulfillmentNotificationOutbox";
import {
  sweepPendingFulfillmentNotifications,
  findPendingFulfillmentNotifications,
  markFulfillmentNotificationAttempt,
} from "@/lib/checkout/fulfillmentNotificationRetrySweep";
import { isValidCronAuthHeader } from "@/lib/admin/cronAuth";

/**
 * Retry sweep for failed fulfillment notification dispatches. Called either by a staff member
 * (session cookie, via proxy.ts) or by Vercel Cron (Authorization: Bearer $CRON_SECRET, also
 * via proxy.ts's CRON_PATHS bypass). The check below is defense-in-depth only -- proxy.ts is
 * the primary gate. Requires FULFILLMENT_NOTIFICATION_OUTBOX_ENABLED=true and migration 018.
 * Schedule: vercel.json cron at "0 * * * *" (hourly) -- GET only, confirmed against Vercel's own
 * docs (vercel.com/docs/schedules/cron-jobs/manage-cron-jobs: every secured-cron example handler
 * is `export function GET`). CORRECTED 2026-12-09: this route previously only exported POST --
 * Vercel's real cron invocation would have 405'd against it even once deployed to Production.
 * POST is kept as a second export for manual/scripted staff triggers (session cookie), which this
 * route has always also supported and which nothing currently calling it would break by also
 * accepting GET.
 */
async function handleRetrySweep(request: Request) {
  // Defense-in-depth: if an Authorization header is present but doesn't match CRON_SECRET,
  // reject immediately. Requests without an Authorization header arrived via the session-cookie
  // path in proxy.ts (already validated there). isValidCronAuthHeader returns false when
  // CRON_SECRET is undefined, so a misconfigured deployment with no secret is fail-closed.
  const authHeader = request.headers.get("authorization");
  if (authHeader !== null && !isValidCronAuthHeader(authHeader, process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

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

export const GET = handleRetrySweep;
export const POST = handleRetrySweep;
