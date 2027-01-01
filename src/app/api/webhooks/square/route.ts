import { NextResponse } from "next/server";
import { WebhooksHelper } from "square";
import { createAdminClient } from "@/lib/server/supabaseAdmin";
import { markOrderPaidAndNotify, recordRefundAndNotify } from "@/lib/checkout/fulfillOrder";

/**
 * Repairs uncertain client states: if a customer's browser loses the response after Square
 * already charged them, this is what still marks the order PAID and sends the confirmation email
 * — without this, that customer would show as unpaid despite having been charged.
 *
 * Requires Square's webhook subscription (Square Developer Dashboard → Webhooks → this URL) to
 * include, at minimum: payment.created, payment.updated, refund.created, refund.updated. The
 * refund.* subscriptions were added alongside recordRefundAndNotify (fulfillOrder.ts) — without
 * them being enabled in Square's dashboard, Square will simply never call this endpoint for a
 * refund, and the new refund-tracking code below will never run. This is a Square Dashboard
 * configuration step, not something any code change here can set on Square's side.
 */
export async function POST(request: Request) {
  const signatureKey = process.env.SQUARE_WEBHOOK_SIGNATURE_KEY;
  const notificationUrl = process.env.SQUARE_WEBHOOK_NOTIFICATION_URL;
  if (!signatureKey || !notificationUrl) {
    console.error("[webhook] Square webhook received but SQUARE_WEBHOOK_SIGNATURE_KEY/SQUARE_WEBHOOK_NOTIFICATION_URL is not configured.");
    return NextResponse.json({ error: "Webhook not configured." }, { status: 503 });
  }

  // Must verify against the exact raw bytes, before any JSON.parse — the signature covers
  // notificationUrl + this literal body string.
  const rawBody = await request.text();
  const signatureHeader = request.headers.get("x-square-hmacsha256-signature");
  if (!signatureHeader) return NextResponse.json({ error: "Missing signature." }, { status: 400 });

  const valid = await WebhooksHelper.verifySignature({ requestBody: rawBody, signatureHeader, signatureKey, notificationUrl });
  if (!valid) {
    console.error("[webhook] invalid Square webhook signature.");
    return NextResponse.json({ error: "Invalid signature." }, { status: 401 });
  }

  let event: {
    event_id?: string;
    type?: string;
    data?: {
      object?: {
        payment?: { id?: string; order_id?: string; status?: string };
        refund?: { id?: string; payment_id?: string; status?: string; amount_money?: { amount?: number } };
      };
    };
  };
  try {
    event = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const eventId = event.event_id;
  if (!eventId) return NextResponse.json({ error: "Missing event id." }, { status: 400 });

  const supabaseAdmin = createAdminClient();

  // Idempotency: rely on the unique constraint on squareEventId rather than a read-then-write
  // check, so two concurrent deliveries of the same event can't both slip past a race.
  const { error: insertError } = await supabaseAdmin
    .from("ProcessedWebhookEvent")
    .insert({ squareEventId: eventId, eventType: event.type ?? "unknown", payload: event });
  if (insertError) {
    // Unique violation = genuine duplicate delivery — acknowledge without reprocessing.
    if (insertError.code === "23505") {
      console.log("[webhook] processed", { eventId, type: event.type, action: "duplicate delivery, acknowledged" });
      return NextResponse.json({ ok: true, duplicate: true });
    }
    console.error("[webhook] failed to record event:", insertError);
    return NextResponse.json({ error: "Couldn't process webhook." }, { status: 502 });
  }

  let action = "ignored";

  if (event.type === "payment.created" || event.type === "payment.updated") {
    const payment = event.data?.object?.payment;
    if (payment?.status === "COMPLETED" && payment.order_id && payment.id) {
      const { data: order } = await supabaseAdmin
        .from("MapleOrder")
        .select("id")
        .eq("squareOrderId", payment.order_id)
        .maybeSingle();
      if (order) {
        await markOrderPaidAndNotify(supabaseAdmin, {
          orderId: order.id,
          squareOrderId: payment.order_id,
          squarePaymentId: payment.id,
        });
        action = "payment marked paid";
      } else {
        action = "payment completed, no matching order";
      }
    } else {
      action = `payment not completed yet (status: ${payment?.status ?? "unknown"})`;
    }
  }

  // Passive bookkeeping only -- see recordRefundAndNotify's header. This app never calls Square's
  // refunds API; it only reflects a refund that already happened via Square's own dashboard/API, so
  // our own records (and the owner notification/Sheets log) don't silently keep showing PAID.
  //
  // Deliberately handles BOTH refund.created and refund.updated -- Square can report a refund
  // reaching COMPLETED through either one depending on how fast it settles, and sends them as
  // genuinely separate events (different event_id). That's exactly why recordRefundAndNotify keys
  // its own idempotency on refund.id, not on this route's outer event_id dedup: the SAME refund.id
  // reaching COMPLETED via both events is expected, not an anomaly, and must still only be
  // recorded once.
  if (event.type === "refund.updated" || event.type === "refund.created") {
    const refund = event.data?.object?.refund;
    if (refund?.status === "COMPLETED" && refund.id && refund.payment_id && typeof refund.amount_money?.amount === "number") {
      const { data: order } = await supabaseAdmin
        .from("MapleOrder")
        .select("id, totalCents, refundedCents")
        .eq("squarePaymentId", refund.payment_id)
        .maybeSingle();
      if (order) {
        const refundedCents = refund.amount_money.amount;
        const priorRefunded = (order.refundedCents as number | null) ?? 0;
        const isFullRefund = priorRefunded + refundedCents >= (order.totalCents as number);
        await recordRefundAndNotify(supabaseAdmin, { orderId: order.id, refundedCents, isFullRefund, squareRefundId: refund.id });
        action = "refund recorded";
      } else {
        action = "refund completed, no matching order";
      }
    } else {
      action = `refund not completed yet (status: ${refund?.status ?? "unknown"})`;
    }
  }

  // Structured, non-sensitive success logging -- deliberately omits the raw payload (may contain
  // customer/card-adjacent fields) and any internal DB id. Square's own event id/type plus a short
  // action summary is enough to confirm delivery and outcome from Vercel's log viewer alone,
  // without a manual SQL query against ProcessedWebhookEvent every time.
  console.log("[webhook] processed", { eventId, type: event.type, action });

  return NextResponse.json({ ok: true });
}
