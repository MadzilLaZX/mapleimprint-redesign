import type { SupabaseClient } from "@supabase/supabase-js";
import type { SquareClient } from "square";
import { markOrderPaidAndNotify } from "@/lib/checkout/fulfillOrder";
import { decidePaymentReconciliationAction } from "@/lib/checkout/paymentReconciliationDecision";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AdminClient = SupabaseClient<any, any, any>;

/**
 * Persists a completed Square payment that had no resolvable local MapleOrder at the time it was
 * checked -- called from BOTH the webhook route (source: "webhook", the moment it's first seen)
 * and the reconciliation sweep below (source: "reconciliation_sweep", re-checking later). Upsert
 * keyed on squarePaymentId: a redelivery or a later sweep re-scanning the same payment bumps
 * lastCheckedAt/checkCount on the same row instead of creating duplicates.
 *
 * Deliberately never creates a MapleOrder -- this table is an investigation queue, not a recovery
 * mechanism by itself. Recovery only happens via decidePaymentReconciliationAction finding a real,
 * already-existing, unambiguous order to attach the payment to.
 */
export async function recordUnmatchedPaymentEvent(
  supabaseAdmin: AdminClient,
  params: {
    squarePaymentId: string;
    squareOrderId: string | null;
    paymentStatus: string;
    amountCents: number | null;
    source: "webhook" | "reconciliation_sweep";
    rawPayload?: object;
  },
): Promise<void> {
  const { data: existing } = await supabaseAdmin
    .from("UnmatchedPaymentEvent")
    .select("id, checkCount, status")
    .eq("squarePaymentId", params.squarePaymentId)
    .maybeSingle();

  if (!existing) {
    const { error } = await supabaseAdmin.from("UnmatchedPaymentEvent").insert({
      squarePaymentId: params.squarePaymentId,
      squareOrderId: params.squareOrderId,
      paymentStatus: params.paymentStatus,
      amountCents: params.amountCents,
      source: params.source,
      rawPayload: params.rawPayload ?? null,
    });
    // A concurrent insert winning this exact race (webhook and sweep both seeing it unmatched at
    // once) is the only expected error here -- harmless, the other writer's row already exists.
    if (error && error.code !== "23505") {
      console.error("[reconciliation] failed to persist unmatched payment event:", error);
    }
    return;
  }

  // Never re-touch a row already resolved or flagged -- only bump bookkeeping on one still
  // genuinely unresolved, so a late-arriving duplicate webhook can't un-resolve a recovered row.
  if (existing.status !== "unresolved") return;

  await supabaseAdmin
    .from("UnmatchedPaymentEvent")
    .update({ lastCheckedAt: new Date().toISOString(), checkCount: (existing.checkCount as number) + 1 })
    .eq("id", existing.id);
}

async function resolveUnmatchedPaymentEvent(
  supabaseAdmin: AdminClient,
  squarePaymentId: string,
  status: "recovered" | "flagged_for_review",
  note: string,
  resolvedMapleOrderId?: string,
): Promise<void> {
  await supabaseAdmin
    .from("UnmatchedPaymentEvent")
    .update({
      status,
      resolutionNote: note,
      resolvedAt: new Date().toISOString(),
      resolvedMapleOrderId: resolvedMapleOrderId ?? null,
    })
    .eq("squarePaymentId", squarePaymentId);
}

export interface PaymentReconciliationSweepResult {
  scanned: number;
  recovered: number;
  alreadyResolved: number;
  flagged: number;
  stillUnresolved: number;
}

/** Heartbeat every N processed payments during a long sweep -- see reconciliationRunLock.ts's own
 *  doc on why staleness is now judged from the most recent heartbeat, not the run's start time. */
const HEARTBEAT_EVERY_N_ITEMS = 25;

/**
 * Scans a time window of Square payments and reconciles each COMPLETED one against MapleOrder.
 * Authorized by the owner 2027-01-02 as a production-readiness requirement -- see
 * docs/ROUND-7-PAYMENT-READINESS.md for the full design rationale.
 *
 * Window semantics: filters on Square's `updated_at`, not `created_at` (updatedAtBeginTime/
 * updatedAtEndTime below) -- a payment can transition status (e.g. an async payment method
 * resolving to COMPLETED) well after it was first created, and created_at-based filtering would
 * silently miss that transition if it happened after the creation-time window already passed.
 * Checkpoint-driven calls (see the route) compute this window from ReconciliationCheckpoint, not
 * a fixed lookback, so extended downtime doesn't permanently skip anything -- each run only
 * advances the checkpoint on a full, successful completion (reconciliationRunLock.ts).
 *
 * Rate limits / pagination: square.payments.list() returns an auto-paginating Page -- iterating it
 * with `for await` fetches subsequent pages as needed; a fetch failure partway through throws,
 * which propagates to the caller's try/catch (the run is marked 'failed', not silently partial).
 */
export async function runPaymentReconciliationSweep(
  supabaseAdmin: AdminClient,
  square: SquareClient,
  params: { locationId: string; beginTime: string; endTime: string; onHeartbeat?: () => Promise<void> },
): Promise<PaymentReconciliationSweepResult> {
  const result: PaymentReconciliationSweepResult = {
    scanned: 0,
    recovered: 0,
    alreadyResolved: 0,
    flagged: 0,
    stillUnresolved: 0,
  };

  const page = await square.payments.list({
    locationId: params.locationId,
    updatedAtBeginTime: params.beginTime,
    updatedAtEndTime: params.endTime,
    sortField: "CREATED_AT",
  });

  let itemsSeen = 0;
  for await (const payment of page) {
    itemsSeen += 1;
    if (params.onHeartbeat && itemsSeen % HEARTBEAT_EVERY_N_ITEMS === 0) await params.onHeartbeat();
    if (!payment.id || payment.status !== "COMPLETED") continue;
    result.scanned += 1;

    const squarePaymentId = payment.id;
    const squareOrderId = payment.orderId ?? null;
    const amountCents = typeof payment.amountMoney?.amount === "bigint" ? Number(payment.amountMoney.amount) : null;

    const { data: matchedOrder } = squareOrderId
      ? await supabaseAdmin
          .from("MapleOrder")
          .select("id, status, squarePaymentId")
          .eq("squareOrderId", squareOrderId)
          .maybeSingle()
      : { data: null };

    const action = decidePaymentReconciliationAction({
      squarePaymentId,
      paymentStatus: payment.status,
      matchedOrder: matchedOrder as { id: string; status: string; squarePaymentId: string | null } | null,
    });

    if (action.kind === "still_unresolved") {
      result.stillUnresolved += 1;
      await recordUnmatchedPaymentEvent(supabaseAdmin, {
        squarePaymentId,
        squareOrderId,
        paymentStatus: payment.status,
        amountCents,
        source: "reconciliation_sweep",
        // Square's own Payment object, not a webhook envelope -- the sweep's rawPayload carries
        // real forensic fields (buyerEmailAddress, receiptNumber, referenceId) directly from
        // Square, useful for distinguishing genuine external test traffic from a deleted local
        // order (see docs/ROUND-7-PAYMENT-READINESS.md §26's Round-20-deletion hypothesis).
        rawPayload: payment as unknown as object,
      });
      continue;
    }

    if (action.kind === "already_resolved") {
      result.alreadyResolved += 1;
      await resolveUnmatchedPaymentEvent(supabaseAdmin, squarePaymentId, "recovered", "Already correctly linked -- normal webhook path won the race.", matchedOrder!.id);
      continue;
    }

    if (action.kind === "flagged_for_review") {
      result.flagged += 1;
      await recordUnmatchedPaymentEvent(supabaseAdmin, {
        squarePaymentId,
        squareOrderId,
        paymentStatus: payment.status,
        amountCents,
        source: "reconciliation_sweep",
        rawPayload: payment as unknown as object,
      });
      await resolveUnmatchedPaymentEvent(supabaseAdmin, squarePaymentId, "flagged_for_review", action.reason);
      continue;
    }

    // action.kind === "recover" -- reuse the SAME idempotent path the webhook/checkout routes use.
    // Safe to call even if something else recorded this payment in the meantime: the RPC's own
    // row lock makes a second call a no-op (see fulfillOrder.ts's own header).
    const { durableWriteOk } = await markOrderPaidAndNotify(supabaseAdmin, {
      orderId: action.orderId,
      squareOrderId: squareOrderId!,
      squarePaymentId,
    });
    if (durableWriteOk) {
      result.recovered += 1;
      await resolveUnmatchedPaymentEvent(supabaseAdmin, squarePaymentId, "recovered", "Recovered by reconciliation sweep via markOrderPaidAndNotify.", action.orderId);
    } else {
      // Durable write failed (e.g. a permission gap) -- leave unresolved rather than claiming
      // recovery; the next sweep run will retry it, same as the webhook route's own 502 retry.
      result.stillUnresolved += 1;
      await recordUnmatchedPaymentEvent(supabaseAdmin, { squarePaymentId, squareOrderId, paymentStatus: payment.status, amountCents, source: "reconciliation_sweep" });
    }
  }

  return result;
}
