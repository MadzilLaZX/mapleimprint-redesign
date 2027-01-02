import type { SupabaseClient } from "@supabase/supabase-js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AdminClient = SupabaseClient<any, any, any>;

export type ReconciliationRunKind = "payments" | "refunds";

/** 10 minutes -- generous relative to a SINGLE HEARTBEAT INTERVAL (see
 *  reconciliationHeartbeat.ts), not relative to a whole run's total duration. Migration 035
 *  changed staleness to be measured from the most recent heartbeat, not the run's start time, so
 *  a legitimately long-running sweep (large pagination volume) that keeps heartbeating never goes
 *  stale regardless of how long it's been running in total -- only a run that STOPS heartbeating
 *  (crashed, killed, network-partitioned) becomes reclaimable, 600s after its last proof of life. */
export const DEFAULT_STALE_AFTER_SECONDS = 600;

export interface ReconciliationRunClaim {
  claimed: boolean;
  runId: string;
  blockedSince: string | null;
}

/**
 * Atomically claims the right to run a reconciliation sweep of the given kind, via
 * claim_reconciliation_run() (migration 034, strengthened by 035) -- a Postgres advisory-lock-
 * backed function, the same mechanism class as claim_square_order_creation() (migration 016).
 * Prevents two overlapping executions from both acting at once; explicitly marks any prior stale
 * claim as 'abandoned' (not silently ignored) before issuing a fresh one.
 *
 * advancesCheckpoint: true ONLY for a run whose window was computed FROM the checkpoint (a true
 * scheduled/automatic invocation with no explicit beginTime/endTime from the caller) -- false for
 * any manually-specified historical window, so an investigative run (e.g. the Nov 21 - Dec 8 2026
 * historical sweep) can never move the production catch-up cursor. Decided by the caller
 * (the route), not here -- this function just records the caller's own declaration.
 */
export async function claimReconciliationRun(
  supabaseAdmin: AdminClient,
  kind: ReconciliationRunKind,
  beginTime: string,
  endTime: string,
  options: { staleAfterSeconds?: number; advancesCheckpoint?: boolean } = {},
): Promise<ReconciliationRunClaim> {
  const { data, error } = await supabaseAdmin.rpc("claim_reconciliation_run", {
    p_kind: kind,
    p_begin_time: beginTime,
    p_end_time: endTime,
    p_stale_after_seconds: options.staleAfterSeconds ?? DEFAULT_STALE_AFTER_SECONDS,
    p_advances_checkpoint: options.advancesCheckpoint ?? false,
  });
  if (error) throw new Error(`claim_reconciliation_run failed: ${error.message}`);
  const row = data?.[0] as { claimed: boolean; run_id: string; blocked_since: string | null } | undefined;
  if (!row) throw new Error("claim_reconciliation_run returned no row.");
  return { claimed: row.claimed, runId: row.run_id, blockedSince: row.blocked_since };
}

/** Proves liveness for a long-running sweep -- see this module's DEFAULT_STALE_AFTER_SECONDS doc.
 *  A no-op (returns false) if this run was already reclaimed as 'abandoned' out from under the
 *  caller; the caller should treat that as a signal to stop working, not retry the heartbeat. */
export async function heartbeatReconciliationRun(supabaseAdmin: AdminClient, runId: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin.rpc("heartbeat_reconciliation_run", { p_run_id: runId });
  if (error) {
    console.error("[reconciliation] heartbeat failed:", error);
    return false;
  }
  return Boolean(data);
}

/**
 * Marks a claimed run completed/failed via complete_reconciliation_run() -- a fencing-guarded
 * UPDATE that only ever transitions a row OUT of 'running'. Returns whether the completion
 * actually applied: false means this exact run was already reclaimed as 'abandoned' by a later
 * claimant (its heartbeats stopped for too long) -- in that case the caller MUST NOT advance the
 * checkpoint, since this run's own view of "I finished successfully" is no longer authoritative.
 */
export async function completeReconciliationRun(
  supabaseAdmin: AdminClient,
  runId: string,
  outcome: { status: "completed"; counts: Record<string, number> } | { status: "failed"; errorMessage: string },
): Promise<boolean> {
  const { data, error } = await supabaseAdmin.rpc("complete_reconciliation_run", {
    p_run_id: runId,
    p_status: outcome.status,
    p_error_message: outcome.status === "failed" ? outcome.errorMessage : null,
    p_scanned: outcome.status === "completed" ? (outcome.counts.scanned ?? null) : null,
    p_recovered: outcome.status === "completed" ? (outcome.counts.recovered ?? null) : null,
    p_already_resolved: outcome.status === "completed" ? (outcome.counts.alreadyResolved ?? null) : null,
    p_flagged: outcome.status === "completed" ? (outcome.counts.flagged ?? null) : null,
    p_still_unresolved: outcome.status === "completed" ? (outcome.counts.stillUnresolved ?? null) : null,
  });
  if (error) {
    console.error("[reconciliation] complete_reconciliation_run failed:", error);
    return false;
  }
  return Boolean(data);
}

/** Null when no scheduled run of this kind has ever completed successfully yet -- the caller
 *  falls back to a fixed initial lookback in that case (see the route's own DEFAULT_INITIAL_LOOKBACK_MS). */
export async function getReconciliationCheckpoint(supabaseAdmin: AdminClient, kind: ReconciliationRunKind): Promise<string | null> {
  const { data } = await supabaseAdmin.from("ReconciliationCheckpoint").select("lastCompletedEndTime").eq("kind", kind).maybeSingle();
  return (data?.lastCompletedEndTime as string | undefined) ?? null;
}

/** Only ever called after completeReconciliationRun returns true for a checkpoint-advancing run --
 *  never for a manually-windowed investigative run, and never for a run whose completion didn't
 *  actually apply (see completeReconciliationRun's own doc on why that matters). Monotonic: never
 *  moves the checkpoint backward, in case of out-of-order completion of two runs (shouldn't happen
 *  given the exclusive claim, but cheap and correct to guard anyway). */
export async function advanceReconciliationCheckpoint(supabaseAdmin: AdminClient, kind: ReconciliationRunKind, endTime: string): Promise<void> {
  const current = await getReconciliationCheckpoint(supabaseAdmin, kind);
  if (current && new Date(current).getTime() >= new Date(endTime).getTime()) return;
  await supabaseAdmin.from("ReconciliationCheckpoint").upsert({ kind, lastCompletedEndTime: endTime, updatedAt: new Date().toISOString() }, { onConflict: "kind" });
}
