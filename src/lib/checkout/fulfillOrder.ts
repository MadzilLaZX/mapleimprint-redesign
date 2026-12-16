import type { SupabaseClient } from "@supabase/supabase-js";
import { sendEmail } from "@/lib/automation/email/resend";
import { orderConfirmationEmail, adminOrderPaidEmail, adminOrderRefundedEmail } from "@/lib/automation/email/templates";
import { triggerDesignExport } from "@/lib/studio/exportDesign";
import { appendOrderRow, appendRefundRow } from "@/lib/automation/sheets";

/**
 * The single place an order is marked PAID and notified — called from BOTH the synchronous
 * /api/checkout/pay response path and the /api/webhooks/square reconciliation path, since either
 * can be the one that first learns a payment succeeded.
 *
 * The MapleOrder and PaymentAttempt transitions happen inside mark_order_paid_and_sync_attempt(),
 * a single Postgres function call — not two separate Supabase REST calls. That matters: a real
 * order was found live (MO-KZULY7SS) correctly PAID with its confirmation email already sent, but
 * PaymentAttempt still showing FAILED from an earlier synchronous decline that Square later
 * reversed, because those used to be two independent, non-atomic writes and only one completed.
 * Wrapping both inside one plpgsql function gives them the function's own implicit transaction —
 * Postgres's row lock on the first UPDATE's `WHERE status != 'PAID'` also serializes concurrent
 * callers (verified live against synthetic rows: two simultaneous calls for the same order always
 * produce exactly one winner), which is what makes calling this twice for the same order safe:
 * whichever call arrives first wins and transitions both tables together, the other becomes a
 * no-op that skips the email.
 */
export async function markOrderPaidAndNotify(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabaseAdmin: SupabaseClient<any, any, any>,
  {
    orderId,
    squareOrderId,
    squarePaymentId,
    rawResponse,
    idempotencyKey,
  }: {
    orderId: string;
    squareOrderId: string;
    squarePaymentId: string;
    /** The full Square payments.create() response, when this call is the synchronous /pay
     *  success path — kept on PaymentAttempt as an audit trail. Omitted when called from the
     *  webhook path, which has no equivalent payments.create() response of its own (the webhook
     *  event itself is already stored separately in ProcessedWebhookEvent.payload). */
    rawResponse?: object;
    /** The PaymentAttempt that actually succeeded, when known -- the synchronous /pay path always
     *  has this (it's the key of the request that just got a COMPLETED payment back). Omitted on
     *  the webhook path, which has no idempotencyKey of its own; the RPC falls back to its
     *  previous best-effort "the one still-CREATED attempt" matching for that case. Passing this
     *  precisely matters under genuine concurrency (two /pay requests racing the same order):
     *  confirmed live against Square sandbox that without it, a losing concurrent request's own
     *  still-CREATED PaymentAttempt row could be caught by the winner's blanket status-based
     *  update and briefly stamped with the winner's squarePaymentId before the loser's own
     *  failure-handling overwrote its status back to FAILED -- leaving a stale, misleading
     *  squarePaymentId on a failed record even though its status was correct. */
    idempotencyKey?: string;
  },
): Promise<void> {
  const { data: rows, error: rpcError } = await supabaseAdmin.rpc("mark_order_paid_and_sync_attempt", {
    p_order_id: orderId,
    p_square_order_id: squareOrderId,
    p_square_payment_id: squarePaymentId,
    p_raw_response: rawResponse ?? null,
    p_idempotency_key: idempotencyKey ?? null,
  });

  if (rpcError) {
    console.error("[checkout] mark_order_paid_and_sync_attempt failed:", rpcError);
    return;
  }
  const result = rows?.[0] as
    | {
        newly_paid: boolean;
        order_reference: string | null;
        contact_name: string | null;
        contact_email: string | null;
        total_cents: number | null;
        already_emailed: boolean | null;
      }
    | undefined;
  // newly_paid false means either the order didn't exist, or (far more likely) it was already
  // PAID — the other convergent path (sync response vs. webhook, or a duplicate webhook delivery)
  // got there first and already transitioned both tables together. Either way, there's nothing
  // further to do here.
  if (!result?.newly_paid) return;

  const transitioned = {
    reference: result.order_reference as string,
    contactName: result.contact_name as string,
    contactEmail: result.contact_email as string,
    totalCents: result.total_cents as number,
  };

  if (result.already_emailed) return;

  const { data: lines } = await supabaseAdmin
    .from("MapleOrderLine")
    .select(
      "id, productName, categorySlug, colourName, quantity, sizeBreakdown, designProjectId, designSnapshot",
    )
    .eq("orderId", orderId);

  // mark_order_paid_and_sync_attempt's return row doesn't carry shippingAddress or the
  // subtotal/shipping/tax breakdown (it was written before pickup and tax display existed) -- a
  // plain, cheap extra read rather than altering a live Postgres function, which would need its
  // own separate approval as a database change.
  const { data: orderDetails } = await supabaseAdmin
    .from("MapleOrder")
    .select("shippingAddress, subtotalCents, shippingCents, taxCents")
    .eq("id", orderId)
    .maybeSingle();
  const addressRecord = orderDetails?.shippingAddress as
    | { fulfillmentMethod?: "delivery" | "pickup"; pickupLocation?: { label: string; addressLine1: string; addressLine2: string; city: string; province: string; postalCode: string; hours: { days: string; time: string }[] } }
    | null
    | undefined;
  const fulfillment =
    addressRecord?.fulfillmentMethod === "pickup" && addressRecord.pickupLocation
      ? {
          method: "pickup" as const,
          pickupLabel: addressRecord.pickupLocation.label,
          pickupAddressLine: `${addressRecord.pickupLocation.addressLine1}, ${addressRecord.pickupLocation.addressLine2}, ${addressRecord.pickupLocation.city}, ${addressRecord.pickupLocation.province} ${addressRecord.pickupLocation.postalCode}`,
          pickupHoursLines: addressRecord.pickupLocation.hours.map((h) => `${h.days}: ${h.time}`),
        }
      : { method: "delivery" as const };
  const amountBreakdown =
    orderDetails?.subtotalCents != null
      ? {
          subtotalCents: orderDetails.subtotalCents as number,
          shippingCents: (orderDetails.shippingCents as number) ?? 0,
          taxCents: (orderDetails.taxCents as number) ?? 0,
        }
      : undefined;

  const { subject, html, text } = orderConfirmationEmail({
    reference: transitioned.reference,
    contactName: transitioned.contactName,
    contactEmail: transitioned.contactEmail,
    totalCents: transitioned.totalCents,
    lines: lines ?? [],
    fulfillment,
    amountBreakdown,
  });

  // emailSentAt is only set on a CONFIRMED send (sendEmail returning true), not unconditionally --
  // this is the one and only time this function ever runs for this order (newly_paid gates it, and
  // status never reverts away from PAID once set), so a Resend failure here used to permanently
  // record "sent" for an email that was never actually delivered, with no way to ever notice or
  // retry. Leaving emailSentAt null on a failed send doesn't yet give this codebase an automatic
  // retry mechanism, but it stops a real failure from being recorded as a false success -- a
  // necessary precondition for any future retry/outbox mechanism to be trustworthy at all.
  const sent = await sendEmail({ to: transitioned.contactEmail, subject, html, text });
  if (sent) {
    await supabaseAdmin.from("MapleOrder").update({ emailSentAt: new Date().toISOString() }).eq("id", orderId);
  } else {
    console.error(`[checkout] order confirmation email failed to send for order ${orderId} (${transitioned.reference}) -- emailSentAt left null`);
  }

  // Staff-facing counterpart — until now a paid order notified *only* the customer. Own try/catch,
  // same isolation style as the n8n-webhook block below: a Resend outage or missing
  // OWNER_NOTIFICATION_EMAIL must never affect the PAID transition or the customer's own email,
  // both of which have already succeeded by this point.
  const ownerEmail = process.env.OWNER_NOTIFICATION_EMAIL;
  if (ownerEmail) {
    try {
      const adminEmail = adminOrderPaidEmail({
        reference: transitioned.reference,
        contactName: transitioned.contactName,
        contactEmail: transitioned.contactEmail,
        totalCents: transitioned.totalCents,
        lines: (lines ?? []).map((l) => ({ productName: l.productName, quantity: l.quantity, colourName: l.colourName, sizeBreakdown: l.sizeBreakdown })),
        fulfillment,
        amountBreakdown,
      });
      await sendEmail({ to: ownerEmail, ...adminEmail });
    } catch (err) {
      console.error("[checkout] admin paid-order notification failed:", err);
    }
  }

  // Order log for the owner's records -- same best-effort isolation as the two email blocks
  // above. Reuses the Google service account already configured for the lead log (sheets.ts);
  // no new credential or scope needed. isCustomized is derived from designProjectId's presence,
  // never the design content itself.
  try {
    await appendOrderRow({
      reference: transitioned.reference,
      contactName: transitioned.contactName,
      contactEmail: transitioned.contactEmail,
      fulfillmentMethod: fulfillment.method,
      lines: (lines ?? []).map((l) => ({
        productName: l.productName as string,
        quantity: l.quantity as number,
        isCustomized: l.designProjectId != null,
      })),
      subtotalCents: amountBreakdown?.subtotalCents,
      taxCents: amountBreakdown?.taxCents,
      shippingCents: amountBreakdown?.shippingCents,
      totalCents: transitioned.totalCents,
    });
  } catch (err) {
    console.error("[checkout] order log (Google Sheets) failed:", err);
  }

  // Production file export (300dpi PNG + SVG where vector-eligible) for every CUSTOM line —
  // customer's payment confirmation must never wait on this, so each line is triggered
  // fire-and-forget rather than awaited in sequence. Uses the service-role client since there's
  // no customer session cookie available in a webhook/server-to-server context; safe because
  // triggerDesignExport only ever touches the one DesignProject row it's given.
  for (const line of lines ?? []) {
    if (!line.designProjectId) continue;
    triggerDesignExport(supabaseAdmin, line.designProjectId).catch((err) =>
      console.error("[checkout] export trigger failed for line", line.id, err),
    );
  }

  // Separate, best-effort production handoff to n8n — isolated in its own try/catch so an n8n
  // outage (or the env var being unset, e.g. in local dev) never blocks the customer email or the
  // PAID transition above. Each line's designSnapshot already carries every asset URL and layout
  // field n8n needs to build that item's Asset file (logos/PNGs) and Design file (the layout spec)
  // — nothing new had to be captured here, just forwarded.
  const n8nWebhookUrl = process.env.N8N_ORDER_CONFIRMATION_WEBHOOK_URL;
  if (n8nWebhookUrl) {
    try {
      await fetch(n8nWebhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId,
          reference: transitioned.reference,
          contactName: transitioned.contactName,
          contactEmail: transitioned.contactEmail,
          totalCents: transitioned.totalCents,
          lines: (lines ?? []).map((line) => ({
            orderLineId: line.id,
            productName: line.productName,
            categorySlug: line.categorySlug,
            colourName: line.colourName,
            quantity: line.quantity,
            sizeBreakdown: line.sizeBreakdown,
            designProjectId: line.designProjectId,
            designSnapshot: line.designSnapshot,
          })),
        }),
      });
    } catch (err) {
      console.error("[checkout] n8n order-confirmation webhook failed:", err);
    }
  }
}

/**
 * Records a refund Square told us about (via webhook) -- PASSIVE bookkeeping only. Nothing here or
 * anywhere else in this codebase calls Square's refunds API or moves any money; this exists so an
 * order refunded through Square's own dashboard doesn't silently keep showing PAID forever in our
 * own records.
 *
 * Idempotency is keyed on Square's own refund id (`squareRefundId`), NOT the webhook event id --
 * found this round while stress-testing: Square sends refund.created AND refund.updated as
 * SEPARATE events (different event_id each) for the very same refund reaching status COMPLETED,
 * so the webhook route's existing ProcessedWebhookEvent dedup (keyed on event_id) does NOT prevent
 * processing the same real-world refund twice. record_order_refund() (023_refund_idempotency_by_
 * square_refund_id.sql) closes this with its own atomic claim on squareRefundId, checked BEFORE
 * ever touching MapleOrder -- a second call for the same refund id is a guaranteed no-op
 * (`already_processed: true`) regardless of which webhook event triggered it, or how many times.
 */
export async function recordRefundAndNotify(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabaseAdmin: SupabaseClient<any, any, any>,
  {
    orderId,
    refundedCents,
    isFullRefund,
    squareRefundId,
  }: { orderId: string; refundedCents: number; isFullRefund: boolean; squareRefundId: string },
): Promise<void> {
  const { data: rows, error } = await supabaseAdmin.rpc("record_order_refund", {
    p_order_id: orderId,
    p_refunded_cents: refundedCents,
    p_full_refund: isFullRefund,
    p_square_refund_id: squareRefundId,
  });
  if (error) {
    console.error("[checkout] record_order_refund failed:", error);
    return;
  }
  const result = rows?.[0] as
    | {
        order_reference: string | null;
        contact_name: string | null;
        contact_email: string | null;
        new_refunded_cents: number | null;
        new_status: string | null;
        already_processed: boolean;
      }
    | undefined;
  // already_processed means this exact Square refund id was already recorded by an earlier call
  // (a different webhook event for the same refund, or a genuine retry) -- a guaranteed no-op, no
  // email, no Sheets row, since nothing new happened. A null order_reference with
  // already_processed=false means the function's own UPDATE matched nothing because the order was
  // never PAID/PARTIALLY_REFUNDED -- see record_order_refund's WHERE clause. Either way, nothing
  // further to do.
  if (result?.already_processed || !result?.order_reference) return;

  const { data: order } = await supabaseAdmin.from("MapleOrder").select("totalCents").eq("id", orderId).maybeSingle();
  const totalCents = (order?.totalCents as number) ?? result.new_refunded_cents ?? 0;

  const ownerEmail = process.env.OWNER_NOTIFICATION_EMAIL;
  if (ownerEmail) {
    try {
      const adminEmail = adminOrderRefundedEmail({
        reference: result.order_reference,
        contactName: result.contact_name ?? "",
        contactEmail: result.contact_email ?? "",
        refundedCents,
        newRefundedCents: result.new_refunded_cents ?? refundedCents,
        totalCents,
        isFullRefund,
      });
      await sendEmail({ to: ownerEmail, ...adminEmail });
    } catch (err) {
      console.error("[checkout] refund notification email failed:", err);
    }
  }

  try {
    await appendRefundRow({
      reference: result.order_reference,
      contactName: result.contact_name ?? "",
      contactEmail: result.contact_email ?? "",
      refundedCents,
      isFullRefund,
    });
  } catch (err) {
    console.error("[checkout] refund log (Google Sheets) failed:", err);
  }
}
