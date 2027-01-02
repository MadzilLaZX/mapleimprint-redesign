import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/server/supabaseAdmin";
import { createSquareClient, squareLocationId } from "@/lib/server/squareClient";
import { isValidCronAuthHeader } from "@/lib/admin/cronAuth";
import { runPaymentReconciliationSweep } from "@/lib/checkout/paymentReconciliation";
import { runRefundReconciliationSweep } from "@/lib/checkout/refundReconciliation";
import {
  claimReconciliationRun,
  completeReconciliationRun,
  heartbeatReconciliationRun,
  getReconciliationCheckpoint,
  advanceReconciliationCheckpoint,
  type ReconciliationRunKind,
} from "@/lib/checkout/reconciliationRunLock";

/**
 * Production-grade payment + refund reconciliation sweep, authorized by the owner 2027-01-02 as a
 * Round 7 production-readiness requirement (docs/ROUND-7-PAYMENT-READINESS.md has the full design
 * rationale, strengthened per the owner's 2027-01-02 follow-up reliability audit). Cross-checks
 * Square's own payment/refund records against MapleOrder, recovering only deterministic/
 * unambiguous matches via the existing idempotent markOrderPaidAndNotify / recordRefundAndNotify
 * paths, and flagging anything else for manual review -- never fabricates an order, issues a
 * refund, or initiates a charge.
 *
 * Two distinct modes, decided entirely by whether the caller sends beginTime/endTime:
 *
 * - AUTOMATIC (no beginTime/endTime in the request): the window is computed FROM
 *   ReconciliationCheckpoint -- begin = last successful checkpoint minus a late-arrival overlap,
 *   capped to MAX_AUTO_WINDOW_MS per call so a long outage catches up incrementally across
 *   several scheduled runs rather than one huge call. The checkpoint advances ONLY when this run
 *   both fully completes (no thrown error) AND its completion CAS actually applies (wasn't
 *   reclaimed as abandoned out from under it mid-run) -- see reconciliationRunLock.ts.
 * - INVESTIGATIVE (explicit beginTime/endTime given): any window, capped at MAX_EXPLICIT_WINDOW_MS,
 *   for a manual/historical run (e.g. the Nov 21 - Dec 8 2026 investigation). NEVER touches the
 *   checkpoint, by design, so a manual run can never interfere with the automatic catch-up cursor.
 *
 * Overlapping-execution protection: each kind is independently claimed via
 * claim_reconciliation_run() before running -- a concurrent trigger for the SAME kind is refused
 * with a skipped outcome, not silently run twice. A run that stops heartbeating is explicitly
 * marked 'abandoned' by the next claim attempt, not left 'running' forever; its own late
 * completion attempt (if it wakes back up) is a guarded no-op.
 *
 * Security: same model as /api/admin/orders/notifications/retry-sweep -- a staff session cookie
 * OR Authorization: Bearer $CRON_SECRET, gated at proxy.ts first (its CRON_PATHS set lists this
 * route) with a defense-in-depth re-check inline.
 */
const MS_PER_SECOND = 1000;
const DEFAULT_INITIAL_LOOKBACK_MS = 2 * 60 * 60 * MS_PER_SECOND; // first-ever automatic run, no checkpoint yet
const CHECKPOINT_OVERLAP_MS = 10 * 60 * MS_PER_SECOND; // re-scan a buffer before the checkpoint for late-arriving/out-of-order events
const MAX_AUTO_WINDOW_MS = 6 * 60 * 60 * MS_PER_SECOND; // per-run cap so a long outage catches up incrementally, not in one giant call
const MAX_EXPLICIT_WINDOW_MS = 35 * 24 * 60 * 60 * MS_PER_SECOND; // generous enough for the Round 7 historical window, still bounded

async function resolveWindow(
  supabaseAdmin: ReturnType<typeof createAdminClient>,
  kind: ReconciliationRunKind,
  explicitBeginTime: string | null,
  explicitEndTime: string | null,
): Promise<{ beginTime: string; endTime: string; advancesCheckpoint: boolean } | { error: string }> {
  if (explicitBeginTime || explicitEndTime) {
    if (!explicitBeginTime || !explicitEndTime) return { error: "Provide both beginTime and endTime, or neither." };
    const windowMs = new Date(explicitEndTime).getTime() - new Date(explicitBeginTime).getTime();
    if (!Number.isFinite(windowMs) || windowMs <= 0) return { error: "beginTime must be before endTime (both RFC 3339)." };
    if (windowMs > MAX_EXPLICIT_WINDOW_MS) return { error: `Window too wide -- max ${MAX_EXPLICIT_WINDOW_MS / 86_400_000} days per call.` };
    return { beginTime: explicitBeginTime, endTime: explicitEndTime, advancesCheckpoint: false };
  }

  const now = Date.now();
  const checkpoint = await getReconciliationCheckpoint(supabaseAdmin, kind);
  const beginTimeMs = checkpoint ? new Date(checkpoint).getTime() - CHECKPOINT_OVERLAP_MS : now - DEFAULT_INITIAL_LOOKBACK_MS;
  const endTimeMs = Math.min(now, beginTimeMs + MAX_AUTO_WINDOW_MS);
  return { beginTime: new Date(beginTimeMs).toISOString(), endTime: new Date(endTimeMs).toISOString(), advancesCheckpoint: true };
}

async function handleReconcile(request: Request) {
  const authHeader = request.headers.get("authorization");
  if (authHeader !== null && !isValidCronAuthHeader(authHeader, process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const explicitBeginTime = url.searchParams.get("beginTime");
  const explicitEndTime = url.searchParams.get("endTime");
  const kindParam = url.searchParams.get("kind");
  if (kindParam !== null && kindParam !== "payments" && kindParam !== "refunds") {
    return NextResponse.json({ error: "kind must be 'payments' or 'refunds' if provided." }, { status: 400 });
  }
  const kinds: ReconciliationRunKind[] = kindParam ? [kindParam as ReconciliationRunKind] : ["payments", "refunds"];

  const supabaseAdmin = createAdminClient();
  let square: ReturnType<typeof createSquareClient>;
  let locationId: string;
  try {
    square = createSquareClient();
    locationId = squareLocationId();
  } catch (err) {
    console.error("[reconciliation] Square client not configured:", err);
    return NextResponse.json({ error: "Square is not configured in this environment." }, { status: 503 });
  }

  const outcomes: Record<string, unknown> = {};
  for (const kind of kinds) {
    const window = await resolveWindow(supabaseAdmin, kind, explicitBeginTime, explicitEndTime);
    if ("error" in window) {
      outcomes[kind] = { error: window.error };
      continue;
    }
    const { beginTime, endTime, advancesCheckpoint } = window;

    let claim;
    try {
      claim = await claimReconciliationRun(supabaseAdmin, kind, beginTime, endTime, { advancesCheckpoint });
    } catch (err) {
      console.error(`[reconciliation] failed to claim a ${kind} run:`, err);
      outcomes[kind] = { error: "Couldn't claim a run -- see server logs." };
      continue;
    }
    if (!claim.claimed) {
      outcomes[kind] = { skipped: true, reason: `Another ${kind} reconciliation run is already active (last proof of life: ${claim.blockedSince}).` };
      continue;
    }

    const onHeartbeat = () => heartbeatReconciliationRun(supabaseAdmin, claim.runId).then(() => undefined);

    try {
      const result =
        kind === "payments"
          ? await runPaymentReconciliationSweep(supabaseAdmin, square, { locationId, beginTime, endTime, onHeartbeat })
          : await runRefundReconciliationSweep(supabaseAdmin, square, { locationId, beginTime, endTime, onHeartbeat });

      const applied = await completeReconciliationRun(supabaseAdmin, claim.runId, { status: "completed", counts: result as unknown as Record<string, number> });
      if (applied && advancesCheckpoint) {
        await advanceReconciliationCheckpoint(supabaseAdmin, kind, endTime);
      } else if (!applied) {
        // This run was reclaimed as 'abandoned' by a later claimant while it was still working
        // (heartbeats stopped for too long, or a clock/scheduling anomaly) -- its own result is
        // real, but it's no longer the authoritative view of "did the checkpoint-worthy window
        // finish," so the checkpoint is deliberately NOT advanced. The next run's overlap covers it.
        console.error(`[reconciliation] ${kind} sweep finished but its run was already reclaimed as abandoned -- checkpoint not advanced.`);
      }
      console.log(`[reconciliation] ${kind} sweep complete`, { beginTime, endTime, advancesCheckpoint, checkpointApplied: applied, ...result });
      outcomes[kind] = { ok: true, beginTime, endTime, ...result };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[reconciliation] ${kind} sweep failed:`, err);
      await completeReconciliationRun(supabaseAdmin, claim.runId, { status: "failed", errorMessage: message });
      outcomes[kind] = { error: `${kind} sweep failed -- see server logs.` };
    }
  }

  const anyFailed = Object.values(outcomes).some((o) => o && typeof o === "object" && "error" in o);
  return NextResponse.json({ ...outcomes }, { status: anyFailed ? 502 : 200 });
}

export const GET = handleReconcile;
export const POST = handleReconcile;
