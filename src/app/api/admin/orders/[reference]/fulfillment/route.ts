import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/server/supabaseAdmin";
import { FULFILLMENT_STATUSES } from "@/lib/checkout/orderFulfillment";
import { sendEmail } from "@/lib/automation/email/resend";
import { shipmentConfirmationEmail, deliveryConfirmationEmail } from "@/lib/automation/email/templates";
import { withFulfillmentNotificationLock } from "@/lib/checkout/fulfillmentNotificationGuard";
import { isFulfillmentNotificationOutboxEnabled } from "@/lib/checkout/fulfillmentNotificationOutboxGate";
import { SupabaseFulfillmentNotificationOutbox, dispatchFulfillmentNotification } from "@/lib/checkout/fulfillmentNotificationOutbox";

type TransitionResult = {
  success: boolean;
  error: string | null;
  new_status: string | null;
  // Present only once migration 017 is applied to the target database -- absent (not merely
  // false/null) against the pre-017 function. Checked structurally below (`"transitioned" in
  // result`), not just via the env gate, so enabling the gate before the migration lands can
  // never reach the new code path by accident.
  transitioned?: boolean;
  event_id?: string | null;
};

function buildFulfillmentEmail(toStatus: "SHIPPED" | "COMPLETED", order: { contactName: string; contactEmail: string }, reference: string, shippingCarrier: string | null, trackingNumber: string | null) {
  return toStatus === "SHIPPED"
    ? shipmentConfirmationEmail({ reference, contactName: order.contactName, contactEmail: order.contactEmail, shippingCarrier, trackingNumber })
    : deliveryConfirmationEmail({ reference, contactName: order.contactName, contactEmail: order.contactEmail });
}

/** Authorization: this route lives under /api/admin/, which proxy.ts's matcher
 *  ("/api/admin/:path*") already gates on a valid staff session cookie -- no auth check needed
 *  here, the request never reaches this handler without one.
 *
 *  All real validation (allowed transitions, PAID precondition, tracking-number requirement,
 *  idempotent duplicate handling, the row lock that makes concurrent requests safe) happens inside
 *  transition_order_fulfillment_status() (014_order_fulfillment_status.sql) -- this route is a
 *  thin translation layer: look up the order's id from its reference, call the function, forward
 *  its result. It never writes to MapleOrder directly.
 *
 *  TWO notification paths exist, deliberately: the ORIGINAL pre-fetch-diff + direct sendEmail path
 *  (still the one actually used everywhere today -- it has a known, documented race, closed for
 *  the realistic case by withFulfillmentNotificationLock) and a DURABLE outbox path
 *  (fulfillmentNotificationOutbox.ts), gated behind FULFILLMENT_NOTIFICATION_OUTBOX_ENABLED
 *  (defaults OFF) AND a structural check that migration 017's `transitioned`/`event_id` columns
 *  are actually present on the RPC result -- so enabling the gate before migrations 017/018 are
 *  applied to the target database safely falls back to the original path instead of breaking.
 *  See docs/staging-migration-runbook-017-020.md for the activation sequence. */
export async function POST(request: Request, { params }: { params: Promise<{ reference: string }> }) {
  const { reference } = await params;

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const toStatus = typeof body.toStatus === "string" ? body.toStatus : "";
  const shippingCarrier = typeof body.shippingCarrier === "string" && body.shippingCarrier.trim() ? body.shippingCarrier.trim() : null;
  const trackingNumber = typeof body.trackingNumber === "string" && body.trackingNumber.trim() ? body.trackingNumber.trim() : null;

  if (!FULFILLMENT_STATUSES.includes(toStatus as (typeof FULFILLMENT_STATUSES)[number])) {
    return NextResponse.json({ error: "Unknown fulfillment status." }, { status: 400 });
  }

  const supabaseAdmin = createAdminClient();
  const { data: order } = await supabaseAdmin
    .from("MapleOrder")
    .select("id, fulfillmentStatus, contactName, contactEmail, shippingAddress")
    .eq("reference", reference)
    .maybeSingle();
  if (!order) return NextResponse.json({ error: "Order not found." }, { status: 404 });

  return withFulfillmentNotificationLock(order.id, toStatus, async () => {
    // fulfillmentStatus read BEFORE the transition, specifically so the ORIGINAL email logic below
    // can tell a genuine NEW transition apart from an idempotent repeat -- re-read here (inside the
    // lock), not reused from the earlier lookup above, so a request that had to wait for another
    // in-flight one on this same order sees that one's EFFECT, not a stale snapshot from before it
    // ran. Not needed by the durable outbox path (it uses `transitioned` directly), but computed
    // unconditionally since it's cheap and the structural fallback below may need it.
    const { data: freshOrder } = await supabaseAdmin.from("MapleOrder").select("fulfillmentStatus").eq("id", order.id).maybeSingle();
    const statusBefore = (freshOrder?.fulfillmentStatus ?? order.fulfillmentStatus) as string | null;
    const isPickup = (order.shippingAddress as { fulfillmentMethod?: string } | null)?.fulfillmentMethod === "pickup";

    const { data, error } = await supabaseAdmin.rpc("transition_order_fulfillment_status", {
      p_order_id: order.id,
      p_to_status: toStatus,
      p_shipping_carrier: shippingCarrier,
      p_tracking_number: trackingNumber,
    });

    if (error) {
      console.error("[admin] transition_order_fulfillment_status RPC failed:", error);
      return NextResponse.json({ error: "Couldn't update fulfillment status." }, { status: 502 });
    }

    const result = data?.[0] as TransitionResult | undefined;
    if (!result?.success) {
      return NextResponse.json({ error: result?.error ?? "Couldn't update fulfillment status." }, { status: 422 });
    }

    const migrationApplied = result !== undefined && "transitioned" in result;
    const contactInfo = { contactName: order.contactName as string, contactEmail: order.contactEmail as string };

    if (isFulfillmentNotificationOutboxEnabled() && migrationApplied) {
      if (result.transitioned && result.event_id && !isPickup && (result.new_status === "SHIPPED" || result.new_status === "COMPLETED")) {
        const outbox = new SupabaseFulfillmentNotificationOutbox(supabaseAdmin);
        await dispatchFulfillmentNotification(outbox, result.event_id, new Date(), async () => {
          const { subject, html, text } = buildFulfillmentEmail(result.new_status as "SHIPPED" | "COMPLETED", contactInfo, reference, shippingCarrier, trackingNumber);
          return sendEmail({ to: contactInfo.contactEmail, subject, html, text });
        });
      }
    } else {
      const isGenuineNewTransition = statusBefore !== result.new_status;
      if (isGenuineNewTransition && !isPickup && (result.new_status === "SHIPPED" || result.new_status === "COMPLETED")) {
        const { subject, html, text } = buildFulfillmentEmail(result.new_status, contactInfo, reference, shippingCarrier, trackingNumber);
        await sendEmail({ to: contactInfo.contactEmail, subject, html, text });
      }
    }

    return NextResponse.json({ fulfillmentStatus: result.new_status });
  });
}
