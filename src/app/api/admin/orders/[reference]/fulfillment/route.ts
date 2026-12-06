import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/server/supabaseAdmin";
import { FULFILLMENT_STATUSES } from "@/lib/checkout/orderFulfillment";
import { sendEmail } from "@/lib/automation/email/resend";
import { shipmentConfirmationEmail, deliveryConfirmationEmail } from "@/lib/automation/email/templates";
import { withFulfillmentNotificationLock } from "@/lib/checkout/fulfillmentNotificationGuard";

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
 *  The genuine-transition-vs-idempotent-repeat diff below (statusBefore !== new_status) has a real
 *  race: the pre-fetch isn't inside the RPC's own row lock, so two near-simultaneous requests can
 *  both read the same "before" value and both conclude "genuine transition," sending a duplicate
 *  email even though the database only transitioned once. withFulfillmentNotificationLock closes
 *  the realistic (same-instance double-click/retry) version of this -- see its own header and
 *  supabase/migrations/017_fulfillment_transition_flag.sql for the complete, migration-based fix
 *  (prepared, not yet applied: no staging access this round to verify it). */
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
    // fulfillmentStatus read BEFORE the transition, specifically so the email logic below can
    // tell a genuine NEW transition apart from an idempotent repeat -- re-read here (inside the
    // lock), not reused from the earlier lookup above, so a request that had to wait for another
    // in-flight one on this same order sees that one's EFFECT, not a stale snapshot from before it
    // ran.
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

    const result = data?.[0] as { success: boolean; error: string | null; new_status: string | null } | undefined;
    if (!result?.success) {
      return NextResponse.json({ error: result?.error ?? "Couldn't update fulfillment status." }, { status: 422 });
    }

    const isGenuineNewTransition = statusBefore !== result.new_status;
    if (isGenuineNewTransition && !isPickup && result.new_status === "SHIPPED") {
      const { subject, html, text } = shipmentConfirmationEmail({
        reference,
        contactName: order.contactName as string,
        contactEmail: order.contactEmail as string,
        shippingCarrier,
        trackingNumber,
      });
      await sendEmail({ to: order.contactEmail as string, subject, html, text });
    }
    if (isGenuineNewTransition && !isPickup && result.new_status === "COMPLETED") {
      const { subject, html, text } = deliveryConfirmationEmail({
        reference,
        contactName: order.contactName as string,
        contactEmail: order.contactEmail as string,
      });
      await sendEmail({ to: order.contactEmail as string, subject, html, text });
    }

    return NextResponse.json({ fulfillmentStatus: result.new_status });
  });
}
