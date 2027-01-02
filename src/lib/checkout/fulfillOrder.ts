import type { SupabaseClient } from "@supabase/supabase-js";
import { sendEmail } from "@/lib/automation/email/resend";
import { orderConfirmationEmail, adminOrderPaidEmail, adminOrderRefundedEmail } from "@/lib/automation/email/templates";
import { triggerDesignExport } from "@/lib/studio/exportDesign";
import { appendOrderRow, appendRefundRow } from "@/lib/automation/sheets";
import { canDispatchRealFulfillmentSideEffect, captureSimulatedDispatch } from "@/lib/server/externalDispatchGuard";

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
): Promise<{ durableWriteOk: boolean }> {
  const { data: rows, error: rpcError } = await supabaseAdmin.rpc("mark_order_paid_and_sync_attempt", {
    p_order_id: orderId,
    p_square_order_id: squareOrderId,
    p_square_payment_id: squarePaymentId,
    p_raw_response: rawResponse ?? null,
    p_idempotency_key: idempotencyKey ?? null,
  });

  // durableWriteOk reflects only whether the RPC call itself succeeded -- the caller (specifically
  // the webhook route) uses this to decide whether to return a retryable 502 instead of 200, so
  // Square's own redelivery gets a genuine second chance rather than this failure being silently
  // swallowed and acknowledged as done. The SYNCHRONOUS /api/checkout/pay caller deliberately
  // ignores this return value (unchanged behavior): a customer who already has a confirmed Square
  // payment must never see that request come back as a decline just because this follow-up step
  // hit a transient error -- it has its own safety net (the webhook path will retry this same
  // transition later) and must not be conflated with the payment itself failing.
  if (rpcError) {
    console.error("[checkout] mark_order_paid_and_sync_attempt failed:", rpcError);
    return { durableWriteOk: false };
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
  // further to do here -- and the RPC itself still succeeded, so this is not a failure.
  if (!result?.newly_paid) return { durableWriteOk: true };

  const transitioned = {
    reference: result.order_reference as string,
    contactName: result.contact_name as string,
    contactEmail: result.contact_email as string,
    totalCents: result.total_cents as number,
  };

  if (result.already_emailed) return { durableWriteOk: true };

  const { data: lines } = await supabaseAdmin
    .from("MapleOrderLine")
    .select(
      "id, productName, categorySlug, colourName, quantity, sizeBreakdown, unitPriceCents, lineTotalCents, customizationType, designProjectId, designSnapshot",
    )
    .eq("orderId", orderId);

  // mark_order_paid_and_sync_attempt's return row doesn't carry shippingAddress or the
  // subtotal/shipping/tax breakdown (it was written before pickup and tax display existed) -- a
  // plain, cheap extra read rather than altering a live Postgres function, which would need its
  // own separate approval as a database change.
  const { data: orderDetails } = await supabaseAdmin
    .from("MapleOrder")
    .select("shippingAddress, subtotalCents, shippingCents, taxCents, squareLocationId, orderNotes")
    .eq("id", orderId)
    .maybeSingle();
  const dispatchOptions = { orderSquareLocationId: orderDetails?.squareLocationId as string | null | undefined };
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
  //
  // Gated on canDispatchRealFulfillmentSideEffect -- this round's audit found Sheets logging had
  // no environment cross-check of its own, trusting only whether GOOGLE_SHEET_ID happened to be
  // configured for the current deployment. That's accidentally safe today (Preview has no Google
  // credentials), but not a reliable guarantee; this makes it one.
  const orderRowPayload = {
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
  };
  if (canDispatchRealFulfillmentSideEffect(undefined, undefined, dispatchOptions)) {
    try {
      await appendOrderRow(orderRowPayload);
    } catch (err) {
      console.error("[checkout] order log (Google Sheets) failed:", err);
    }
  } else {
    captureSimulatedDispatch({
      kind: "sheets-order-row",
      reference: transitioned.reference,
      reason: "not a Production deployment with a Production Square environment",
      detail: orderRowPayload,
    });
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

  // Production handoff to n8n -- REMOVED from this synchronous path 2027-01-03 ("N8N AND ASSET
  // FULFILLMENT", owner-approved, development/staging only). This used to fire the real webhook
  // right here, synchronously, immediately after payment -- before triggerDesignExport (just
  // above, fire-and-forget) had any realistic chance to finish, and with no retry if the fetch
  // failed. The payload it sent carried each line's raw designSnapshot but never the 300dpi
  // production file or mockup preview image, because they didn't exist yet at the moment this
  // ran.
  //
  // Replaced by a durable, claimable, retryable sweep (n8nDispatchSweep.ts +
  // /api/admin/orders/notifications/n8n-dispatch-sweep, using the new n8nDispatchOutbox.ts --
  // same compare-and-swap pattern fulfillmentNotificationOutbox.ts already established for
  // shipment notifications). That sweep queries every PAID order with n8nDispatchedAt still null
  // (this function's own PAID transition above is the only thing that needs to happen here now --
  // no extra "enqueue" write required, the absence of n8nDispatchedAt already IS the pending
  // signal), waits until isOrderReadyForN8nDispatch() confirms every customized line's export has
  // actually finished, and only then builds the payload -- this time WITH each line's production/
  // preview files, resolved to signed (never public) URLs via the same buildFileInventory() staff
  // already use. Still gated by canDispatchRealFulfillmentSideEffect, exactly as before: a real
  // fetch to n8n only ever happens for a genuine Production deployment with a genuine Production
  // Square environment; everywhere else (including Preview, which carries a real webhook URL but
  // a Sandbox Square environment) the would-be dispatch is captured locally instead
  // (captureSimulatedDispatch), inspectable without ever reaching n8n.
  //
  // Nothing here makes a paid order's staff handoff depend on n8n at all -- the admin order page
  // and its ZIP download (buildFileInventory, unchanged) already surface every asset/design/
  // production/preview file directly from Supabase the moment it exists, independent of whether
  // or when n8n is ever successfully notified.

  return { durableWriteOk: true };
}

/** Pure payload-shape builder for the n8n production-handoff webhook, extracted from
 *  markOrderPaidAndNotify so the exact shape sent for a multi-product, multi-design, or
 *  missing-asset (blank/non-customized line) order is directly unit-testable without mocking a
 *  Supabase client or a real order lifecycle — see fulfillOrderN8nPayload.test.ts. No conditional
 *  logic lives here beyond what's written: a line with no designProjectId (never customized)
 *  passes through with designProjectId/designSnapshot both null, exactly as stored, never
 *  fabricated or omitted.
 *
 *  Round 3B Phase 3's payload audit (against the directive's own required-field list, since no
 *  separate written n8n contract doc exists anywhere in this repo -- confirmed absent, see
 *  docs/n8n-and-packaging-investigation-2026-12-22.md) found this payload was missing order/
 *  payment status, the tax/shipping/subtotal breakdown, the fulfillment method, and each line's
 *  own price -- all of it already computed or stored, just not threaded through here. Added
 *  below using only EXISTING columns (unitPriceCents/lineTotalCents/customizationType already
 *  exist on MapleOrderLine; amountBreakdown/fulfillment are already computed by the caller for
 *  the customer/owner emails) -- no schema change needed.
 *
 *  Round 3B found a second field from that same required list still missing: special/customer
 *  instructions (checkout never collected free-text order notes anywhere in this codebase at the
 *  time). Round 3C added that field end-to-end (checkout form -> validateOrderNotes -> MapleOrder.
 *  orderNotes, migration 028) and threads it through here as `orderNotes`.
 *
 *  The other field from that same required list -- a per-line supplier SKU/product code -- is
 *  still NOT present, and still can't be added without a real product-scope change rather than a
 *  payload-shape fix: MapleOrderLine has no such column (it stores productName/categorySlug/
 *  colourName, not a supplier catalogue code), and this frontend's own product data model
 *  (src/lib/products.ts) has no per-SKU catalogue at all to source one from -- confirmed by
 *  reading it this round. Supplier SKUs exist only in the separate catalogue-engine repo's
 *  ingestion pipeline, which this repo never receives. A genuine, pre-existing product-data gap,
 *  not something this payload builder can fabricate. */
export function buildN8nOrderConfirmationPayload(order: {
  orderId: string;
  reference: string;
  contactName: string;
  contactEmail: string;
  totalCents: number;
  amountBreakdown?: { subtotalCents: number; shippingCents: number; taxCents: number };
  fulfillment?: { method: "pickup" | "delivery"; pickupLabel?: string; pickupAddressLine?: string; pickupHoursLines?: string[] };
  orderNotes?: string | null;
  lines: {
    id: string;
    productName: string;
    categorySlug: string;
    colourName: string | null;
    quantity: number;
    sizeBreakdown: unknown;
    unitPriceCents?: number;
    lineTotalCents?: number;
    customizationType?: string | null;
    designProjectId: string | null;
    designSnapshot: unknown;
    /** The real export state for this line's DesignProject (null/"PROCESSING"/"READY"/"FAILED")
     *  -- sent honestly so n8n (or a human reviewing the payload) can tell "no production file
     *  yet" apart from "this line was never customized at all" (designProjectId null). Optional:
     *  defaults to null when the caller has no DesignProject row to check against (e.g. this
     *  builder's own pre-existing unit tests, which never needed this field). */
    exportStatus?: string | null;
    /** Signed (never public) URLs for the 300dpi production PNG/SVG and mockup preview this
     *  line's export produced, once `exportStatus` is "READY" -- resolved by the caller via the
     *  same buildFileInventory() staff already use, never a raw Storage path. Round 2027-01-03
     *  ("N8N AND ASSET FULFILLMENT"): the real fix for the gap where this payload used to fire
     *  before export completed and never referenced these files at all -- see
     *  n8nDispatchSweep.ts, which only calls this builder once isOrderReadyForN8nDispatch() is
     *  true. Defaults to an empty array, never omitted, so a receiving n8n workflow can always
     *  iterate this field without a null check. */
    productionFiles?: { sideType: string; pngUrl: string | null; svgUrl: string | null }[];
    previewFiles?: { sideType: string; url: string | null }[];
  }[];
}) {
  return {
    orderId: order.orderId,
    reference: order.reference,
    status: "PAID" as const,
    paymentStatus: "PAID" as const,
    contactName: order.contactName,
    contactEmail: order.contactEmail,
    totalCents: order.totalCents,
    amountBreakdown: order.amountBreakdown ?? null,
    fulfillment: order.fulfillment ?? null,
    orderNotes: order.orderNotes ?? null,
    lines: order.lines.map((line) => ({
      orderLineId: line.id,
      productName: line.productName,
      categorySlug: line.categorySlug,
      colourName: line.colourName,
      quantity: line.quantity,
      sizeBreakdown: line.sizeBreakdown,
      unitPriceCents: line.unitPriceCents ?? null,
      lineTotalCents: line.lineTotalCents ?? null,
      customizationType: line.customizationType ?? null,
      designProjectId: line.designProjectId,
      designSnapshot: line.designSnapshot,
      exportStatus: line.exportStatus ?? null,
      productionFiles: line.productionFiles ?? [],
      previewFiles: line.previewFiles ?? [],
    })),
  };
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
 * ever touching MapleOrder.
 *
 * The claim and the NOTIFICATION are deliberately decoupled (026_refund_notification_retry.sql),
 * found this round by stress-testing the exact question the directive asked: "an atomic claim
 * must not permanently suppress a refund event if processing fails afterward." Applying the
 * refund amount is exactly-once and final (never re-applied, regardless of outcome below) -- but
 * if the owner notification email fails (Resend outage, etc.), a LATER real Square event for the
 * same refund (e.g. refund.updated after refund.created) now gets to retry just the notification,
 * via outcome='retry_notification', instead of the whole thing being silently swallowed forever
 * as a duplicate. mark_square_refund_notified() is only called after a CONFIRMED-successful send
 * (or when no owner email is configured at all, which has nothing left to retry), the same
 * "never record false success" rule MapleOrder.emailSentAt already follows.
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
): Promise<{ durableWriteOk: boolean }> {
  const { data: rows, error } = await supabaseAdmin.rpc("record_order_refund", {
    p_order_id: orderId,
    p_refunded_cents: refundedCents,
    p_full_refund: isFullRefund,
    p_square_refund_id: squareRefundId,
  });
  // durableWriteOk reflects only whether the RPC call itself succeeded (e.g. not a permission or
  // connection error) -- it says nothing about the notification email/Sheets steps below, which
  // are genuinely best-effort and already have their own retry path via outcome='retry_notification'.
  // The caller (the webhook route) uses this to return a retryable 502 instead of 200 when the
  // refund amount itself was never durably recorded, so Square's own redelivery gets a real second
  // chance instead of this being silently acknowledged as done -- this is the exact gap Round 7
  // found live: a permission-denied error here used to be swallowed, and Square was told 200.
  if (error) {
    console.error("[checkout] record_order_refund failed:", error);
    return { durableWriteOk: false };
  }
  const result = rows?.[0] as
    | {
        order_reference: string | null;
        contact_name: string | null;
        contact_email: string | null;
        new_refunded_cents: number | null;
        new_status: string | null;
        outcome: "applied" | "retry_notification" | "already_notified" | "order_not_eligible";
      }
    | undefined;
  // already_notified: nothing new happened, and the owner was already successfully told -- a true
  // no-op. order_not_eligible: the order was never PAID/PARTIALLY_REFUNDED -- nothing to notify.
  // Only 'applied' (fresh) and 'retry_notification' (a real second chance after an earlier
  // notification failure) reach the code below. Both branches below are durable-write successes --
  // the RPC itself completed cleanly either way.
  if (!result || result.outcome === "already_notified" || result.outcome === "order_not_eligible") {
    return { durableWriteOk: true };
  }

  const { data: order } = await supabaseAdmin.from("MapleOrder").select("totalCents, squareLocationId").eq("id", orderId).maybeSingle();
  const totalCents = (order?.totalCents as number) ?? result.new_refunded_cents ?? 0;
  const dispatchOptions = { orderSquareLocationId: order?.squareLocationId as string | null | undefined };

  const ownerEmail = process.env.OWNER_NOTIFICATION_EMAIL;
  let notified = !ownerEmail; // nothing configured to notify -- vacuously "done," nothing to retry later.
  if (ownerEmail) {
    try {
      const adminEmail = adminOrderRefundedEmail({
        reference: result.order_reference as string,
        contactName: result.contact_name ?? "",
        contactEmail: result.contact_email ?? "",
        refundedCents,
        newRefundedCents: result.new_refunded_cents ?? refundedCents,
        totalCents,
        isFullRefund,
      });
      notified = await sendEmail({ to: ownerEmail, ...adminEmail });
    } catch (err) {
      console.error("[checkout] refund notification email failed:", err);
    }
  }

  if (notified) {
    const { error: markError } = await supabaseAdmin.rpc("mark_square_refund_notified", { p_square_refund_id: squareRefundId });
    if (markError) console.error("[checkout] mark_square_refund_notified failed (notification still sent; a future duplicate event may re-send it):", markError);
  } else {
    console.error(`[checkout] refund notification for Square refund ${squareRefundId} failed -- left unmarked so a future Square event for this refund can retry it.`);
  }

  // Best-effort, same posture as appendOrderRow -- NOT gated on `notified`, since a retry_notification
  // call means the email already failed once; re-attempting the Sheets row too is simple and safe
  // (worst case: one extra log row for the same refund if Sheets succeeded on an earlier attempt
  // whose email failed -- a cosmetic duplicate in a log, never a financial or correctness issue,
  // and far preferable to never logging the refund to Sheets at all if this IS the only attempt
  // that ever reaches this far).
  const refundRowPayload = {
    reference: result.order_reference as string,
    contactName: result.contact_name ?? "",
    contactEmail: result.contact_email ?? "",
    refundedCents,
    isFullRefund,
  };
  if (canDispatchRealFulfillmentSideEffect(undefined, undefined, dispatchOptions)) {
    try {
      await appendRefundRow(refundRowPayload);
    } catch (err) {
      console.error("[checkout] refund log (Google Sheets) failed:", err);
    }
  } else {
    captureSimulatedDispatch({
      kind: "sheets-refund-row",
      reference: refundRowPayload.reference,
      reason: "not a Production deployment with a Production Square environment",
      detail: refundRowPayload,
    });
  }

  return { durableWriteOk: true };
}
