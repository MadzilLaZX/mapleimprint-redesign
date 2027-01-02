import type { SupabaseClient } from "@supabase/supabase-js";
import type { SquareClient } from "square";
import { recordRefundAndNotify } from "@/lib/checkout/fulfillOrder";
import { decideRefundReconciliationAction } from "@/lib/checkout/refundReconciliationDecision";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AdminClient = SupabaseClient<any, any, any>;

/** Refund-side twin of paymentReconciliation.ts's recordUnmatchedPaymentEvent -- same upsert
 *  semantics, same "never re-touch an already-resolved row" rule, against UnmatchedRefundEvent
 *  (migration 034) instead of UnmatchedPaymentEvent. */
export async function recordUnmatchedRefundEvent(
  supabaseAdmin: AdminClient,
  params: {
    squareRefundId: string;
    squarePaymentId: string;
    refundStatus: string;
    amountCents: number | null;
    source: "webhook" | "reconciliation_sweep";
    rawPayload?: object;
  },
): Promise<void> {
  const { data: existing } = await supabaseAdmin
    .from("UnmatchedRefundEvent")
    .select("id, checkCount, status")
    .eq("squareRefundId", params.squareRefundId)
    .maybeSingle();

  if (!existing) {
    const { error } = await supabaseAdmin.from("UnmatchedRefundEvent").insert({
      squareRefundId: params.squareRefundId,
      squarePaymentId: params.squarePaymentId,
      refundStatus: params.refundStatus,
      amountCents: params.amountCents,
      source: params.source,
      rawPayload: params.rawPayload ?? null,
    });
    if (error && error.code !== "23505") {
      console.error("[reconciliation] failed to persist unmatched refund event:", error);
    }
    return;
  }

  if (existing.status !== "unresolved") return;

  await supabaseAdmin
    .from("UnmatchedRefundEvent")
    .update({ lastCheckedAt: new Date().toISOString(), checkCount: (existing.checkCount as number) + 1 })
    .eq("id", existing.id);
}

async function resolveUnmatchedRefundEvent(supabaseAdmin: AdminClient, squareRefundId: string, note: string, resolvedMapleOrderId: string): Promise<void> {
  await supabaseAdmin
    .from("UnmatchedRefundEvent")
    .update({ status: "recovered", resolutionNote: note, resolvedAt: new Date().toISOString(), resolvedMapleOrderId })
    .eq("squareRefundId", squareRefundId);
}

export interface RefundReconciliationSweepResult {
  scanned: number;
  recorded: number;
  stillUnresolved: number;
}

const HEARTBEAT_EVERY_N_ITEMS = 25;

/**
 * Scans a time window of Square refunds and, for each COMPLETED one with a resolvable local
 * order (matched deterministically by squarePaymentId, same key the webhook route already uses),
 * reuses recordRefundAndNotify -- the SAME idempotent path the webhook calls -- which itself
 * handles duplicate delivery, partial refunds, multiple partial refunds, full refunds, and
 * already-sent notifications via record_order_refund()'s own atomic claim keyed on
 * squareRefundId. This function never computes "is this a duplicate" itself; it only decides
 * whether to call that RPC at all, and only does so for a deterministic match. Never initiates a
 * refund or charge -- reads Square, never writes to it.
 *
 * Window semantics: filters on updatedAtBeginTime/updatedAtEndTime, NOT beginTime/endTime (which
 * Square defines against created_at) -- an older refund that sits PENDING for a while before
 * transitioning to COMPLETED would otherwise be silently missed once its creation time scrolls
 * out of the scan window, even though its COMPLETED transition happened well inside it. This was
 * a real gap in this module's first draft, caught by the owner's own reliability audit, not
 * self-discovered.
 */
export async function runRefundReconciliationSweep(
  supabaseAdmin: AdminClient,
  square: SquareClient,
  params: { locationId: string; beginTime: string; endTime: string; onHeartbeat?: () => Promise<void> },
): Promise<RefundReconciliationSweepResult> {
  const result: RefundReconciliationSweepResult = { scanned: 0, recorded: 0, stillUnresolved: 0 };

  const page = await square.refunds.list({
    locationId: params.locationId,
    updatedAtBeginTime: params.beginTime,
    updatedAtEndTime: params.endTime,
  });

  let itemsSeen = 0;
  for await (const refund of page) {
    itemsSeen += 1;
    if (params.onHeartbeat && itemsSeen % HEARTBEAT_EVERY_N_ITEMS === 0) await params.onHeartbeat();
    if (!refund.id || !refund.paymentId || refund.status !== "COMPLETED") continue;
    result.scanned += 1;

    const squareRefundId = refund.id;
    const squarePaymentId = refund.paymentId;
    const amountCents = typeof refund.amountMoney?.amount === "bigint" ? Number(refund.amountMoney.amount) : null;

    const { data: matchedOrder } = await supabaseAdmin
      .from("MapleOrder")
      .select("id, totalCents, refundedCents")
      .eq("squarePaymentId", squarePaymentId)
      .maybeSingle();

    const action = decideRefundReconciliationAction({
      refundStatus: refund.status,
      matchedOrder: matchedOrder as { id: string; totalCents: number; refundedCents: number } | null,
    });

    if (action.kind === "still_unresolved") {
      result.stillUnresolved += 1;
      await recordUnmatchedRefundEvent(supabaseAdmin, {
        squareRefundId,
        squarePaymentId,
        refundStatus: refund.status,
        amountCents,
        source: "reconciliation_sweep",
        rawPayload: refund as unknown as object,
      });
      continue;
    }

    const refundedCents = amountCents ?? 0;
    const isFullRefund = action.refundedCentsSoFar + refundedCents >= action.totalCents;
    const { durableWriteOk } = await recordRefundAndNotify(supabaseAdmin, {
      orderId: action.orderId,
      refundedCents,
      isFullRefund,
      squareRefundId,
    });

    if (durableWriteOk) {
      result.recorded += 1;
      await resolveUnmatchedRefundEvent(supabaseAdmin, squareRefundId, "Recorded by reconciliation sweep via recordRefundAndNotify.", action.orderId);
    } else {
      result.stillUnresolved += 1;
      await recordUnmatchedRefundEvent(supabaseAdmin, {
        squareRefundId,
        squarePaymentId,
        refundStatus: refund.status,
        amountCents,
        source: "reconciliation_sweep",
        rawPayload: refund as unknown as object,
      });
    }
  }

  return result;
}
