import { NextResponse } from "next/server";
import { WebhooksHelper } from "square";
import { createAdminClient } from "@/lib/server/supabaseAdmin";
import { markOrderPaidAndNotify, recordRefundAndNotify } from "@/lib/checkout/fulfillOrder";
import { classifyWebhookEventInsert } from "@/lib/checkout/webhookEventClassification";
import { recordUnmatchedPaymentEvent } from "@/lib/checkout/paymentReconciliation";
import { recordUnmatchedRefundEvent } from "@/lib/checkout/refundReconciliation";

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
    // A unique violation means THIS event id was seen before -- but that is not by itself proof it
    // was ever fully handled. Round 7 found a real case where the first delivery's business logic
    // (recordRefundAndNotify) failed with a permission error, yet the route still answered 200 --
    // so Square never got a reason to redeliver. classifyWebhookEventInsert (pure, directly unit-
    // tested) decides: only a row that actually finished is a genuine duplicate; a row that was
    // previously inserted but never completed is a legitimate retry and must fall through to be
    // reprocessed, not be silently re-acknowledged forever.
    const { data: existing } =
      insertError.code === "23505"
        ? await supabaseAdmin.from("ProcessedWebhookEvent").select("processedSuccessfully").eq("squareEventId", eventId).maybeSingle()
        : { data: null };
    const outcome = classifyWebhookEventInsert(insertError.code, existing?.processedSuccessfully);

    if (outcome === "duplicate") {
      console.log("[webhook] processed", { eventId, type: event.type, action: "duplicate delivery, acknowledged" });
      return NextResponse.json({ ok: true, duplicate: true });
    }
    if (outcome === "insert_error") {
      console.error("[webhook] failed to record event:", insertError);
      return NextResponse.json({ error: "Couldn't process webhook." }, { status: 502 });
    }
    // outcome === "retry": fall through to reprocess below. Duplicate financial processing is
    // still prevented by the unrelated, already-existing atomic claims inside
    // record_order_refund()/mark_order_paid_and_sync_attempt(), keyed on
    // squareRefundId/squareOrderId -- this outer dedup only governs whether route.ts attempts
    // reprocessing at all.
    console.log("[webhook] processed", { eventId, type: event.type, action: "retrying previously-failed delivery" });
  }

  let action = "ignored";
  let durableWriteFailed = false;

  if (event.type === "payment.created" || event.type === "payment.updated") {
    const payment = event.data?.object?.payment;
    if (payment?.status === "COMPLETED" && payment.order_id && payment.id) {
      const { data: order } = await supabaseAdmin
        .from("MapleOrder")
        .select("id")
        .eq("squareOrderId", payment.order_id)
        .maybeSingle();
      if (order) {
        const { durableWriteOk } = await markOrderPaidAndNotify(supabaseAdmin, {
          orderId: order.id,
          squareOrderId: payment.order_id,
          squarePaymentId: payment.id,
        });
        if (!durableWriteOk) durableWriteFailed = true;
        action = durableWriteOk ? "payment marked paid" : "payment durable write failed, will retry";
      } else {
        action = "payment completed, no matching order";
        // Round 7: previously only logged (console.log below) -- nothing persisted it, so an
        // orphaned completed payment was only ever discoverable by manual SQL investigation, and
        // Square had no reason to redeliver (this branch still returns 200; there's no failed
        // write to react to). This gives it a durable, investigable record instead; the periodic
        // reconciliation sweep (paymentReconciliation.ts) re-checks it later.
        await recordUnmatchedPaymentEvent(supabaseAdmin, {
          squarePaymentId: payment.id,
          squareOrderId: payment.order_id,
          paymentStatus: payment.status,
          amountCents: null,
          source: "webhook",
          rawPayload: event,
        });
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
        const { durableWriteOk } = await recordRefundAndNotify(supabaseAdmin, {
          orderId: order.id,
          refundedCents,
          isFullRefund,
          squareRefundId: refund.id,
        });
        if (!durableWriteOk) durableWriteFailed = true;
        action = durableWriteOk ? "refund recorded" : "refund durable write failed, will retry";
      } else {
        action = "refund completed, no matching order";
        await recordUnmatchedRefundEvent(supabaseAdmin, {
          squareRefundId: refund.id,
          squarePaymentId: refund.payment_id,
          refundStatus: refund.status,
          amountCents: refund.amount_money.amount,
          source: "webhook",
          rawPayload: event,
        });
      }
    } else {
      action = `refund not completed yet (status: ${refund?.status ?? "unknown"})`;
    }
  }

  if (durableWriteFailed) {
    // Do NOT mark processedSuccessfully -- leave it false (fresh insert) or unchanged (retry
    // attempt) so the next delivery of this same event is recognized as a legitimate retry, not a
    // duplicate. Returning a non-2xx status is what gives Square a reason to redeliver at all.
    console.error("[webhook] durable write failed, returning 502 so Square retries", { eventId, type: event.type, action });
    return NextResponse.json({ error: "Couldn't process webhook." }, { status: 502 });
  }

  await supabaseAdmin.from("ProcessedWebhookEvent").update({ processedSuccessfully: true }).eq("squareEventId", eventId);

  // Structured, non-sensitive success logging -- deliberately omits the raw payload (may contain
  // customer/card-adjacent fields) and any internal DB id. Square's own event id/type plus a short
  // action summary is enough to confirm delivery and outcome from Vercel's log viewer alone,
  // without a manual SQL query against ProcessedWebhookEvent every time.
  console.log("[webhook] processed", { eventId, type: event.type, action });

  return NextResponse.json({ ok: true });
}
