import type { SupabaseClient } from "@supabase/supabase-js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AdminClient = SupabaseClient<any, any, any>;

export type ReconciliationRunKind = "payments" | "refunds";

/** 10 minutes -- generous relative to any realistic single sweep execution (Vercel serverless
 *  function timeouts are well under this), so a genuinely still-running sweep is never mistaken
 *  for abandoned, while a crashed one doesn't block every future run indefinitely. */
export const DEFAULT_STALE_AFTER_SECONDS = 600;

export interface ReconciliationRunClaim {
  claimed: boolean;
  runId: string;
  blockedSince: string | null;
}

/**
 * Atomically claims the right to run a reconciliation sweep of the given kind, via
 * claim_reconciliation_run() (migration 034) -- a Postgres advisory-lock-backed function, the
 * same mechanism class as claim_square_order_creation() (migration 016). Prevents two overlapping
 * executions (e.g. a slow run plus the next scheduled trigger firing before it finishes) from
 * both acting at once; self-heals if a prior claim never reached 'completed'/'failed' within
 * staleAfterSeconds (e.g. the process crashed mid-sweep).
 */
export async function claimReconciliationRun(
  supabaseAdmin: AdminClient,
  kind: ReconciliationRunKind,
  beginTime: string,
  endTime: string,
  staleAfterSeconds: number = DEFAULT_STALE_AFTER_SECONDS,
): Promise<ReconciliationRunClaim> {
  const { data, error } = await supabaseAdmin.rpc("claim_reconciliation_run", {
    p_kind: kind,
    p_begin_time: beginTime,
    p_end_time: endTime,
    p_stale_after_seconds: staleAfterSeconds,
  });
  if (error) throw new Error(`claim_reconciliation_run failed: ${error.message}`);
  const row = data?.[0] as { claimed: boolean; run_id: string; blocked_since: string | null } | undefined;
  if (!row) throw new Error("claim_reconciliation_run returned no row.");
  return { claimed: row.claimed, runId: row.run_id, blockedSince: row.blocked_since };
}

export async function completeReconciliationRun(
  supabaseAdmin: AdminClient,
  runId: string,
  outcome:
    | { status: "completed"; counts: Record<string, number> }
    | { status: "failed"; errorMessage: string },
): Promise<void> {
  const base = { completedAt: new Date().toISOString(), status: outcome.status };
  const patch = outcome.status === "completed" ? { ...base, ...outcome.counts } : { ...base, errorMessage: outcome.errorMessage };
  await supabaseAdmin.from("PaymentReconciliationRun").update(patch).eq("id", runId);
}
