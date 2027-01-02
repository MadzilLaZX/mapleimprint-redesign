import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/server/supabaseAdmin";
import { createSquareClient, squareLocationId } from "@/lib/server/squareClient";
import { isValidCronAuthHeader } from "@/lib/admin/cronAuth";
import { runPaymentReconciliationSweep } from "@/lib/checkout/paymentReconciliation";
import { runRefundReconciliationSweep } from "@/lib/checkout/refundReconciliation";
import { claimReconciliationRun, completeReconciliationRun, type ReconciliationRunKind } from "@/lib/checkout/reconciliationRunLock";

/**
 * Production-grade payment + refund reconciliation sweep, authorized by the owner 2027-01-02 as a
 * Round 7 production-readiness requirement (docs/ROUND-7-PAYMENT-READINESS.md has the full design
 * rationale). Cross-checks Square's own payment/refund records against MapleOrder, recovering only
 * deterministic/unambiguous matches via the existing idempotent markOrderPaidAndNotify /
 * recordRefundAndNotify paths, and flagging anything else for manual review in
 * UnmatchedPaymentEvent/UnmatchedRefundEvent -- never fabricates an order, issues a refund, or
 * initiates a charge.
 *
 * Called either by a staff member (session cookie, via proxy.ts) or by Vercel Cron / the Preview
 * GitHub Actions equivalent (Authorization: Bearer $CRON_SECRET) -- identical security model to
 * /api/admin/orders/notifications/retry-sweep; see that route's own header for why both GET and
 * POST are exported and why this check is defense-in-depth only (proxy.ts is the primary gate,
 * and is NOT auto-updated by this file -- its CRON_PATHS set must list this route's path too,
 * done alongside this file).
 *
 * Overlapping-execution protection: each kind ('payments'/'refunds') is independently claimed via
 * claim_reconciliation_run() (migration 034, a Postgres-advisory-lock-backed atomic claim) before
 * running. A concurrent trigger for the SAME kind (e.g. a slow run plus the next scheduled one
 * firing before it finishes) is refused with a 409, not silently run twice. A still-unclaimable
 * run past its staleness window self-heals on the next attempt, same posture as
 * claim_square_order_creation(). This is layered ON TOP OF, not instead of, the deliberately
 * overlapping scan windows below -- the window handles "a run was skipped/interrupted and some
 * payments were never looked at," the claim handles "two runs are executing at the same moment."
 *
 * Query params (all optional):
 *   beginTime, endTime -- RFC 3339. Defaults to a 2-hour lookback ending now.
 *   kind -- "payments", "refunds", or omitted for both (default, run sequentially).
 *   Explicit beginTime/endTime let a manual, authenticated run investigate any historical window
 *   (e.g. the Nov 21 - Dec 8 2026 window from Round 7's historical investigation) without waiting
 *   for the schedule -- the window length is capped below to bound one call's Square API usage.
 */
const MAX_WINDOW_MS = 35 * 24 * 60 * 60 * 1000; // 35 days -- generous enough for the Round 7 historical window, still bounded

async function handleReconcile(request: Request) {
  const authHeader = request.headers.get("authorization");
  if (authHeader !== null && !isValidCronAuthHeader(authHeader, process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const now = new Date();
  const endTime = url.searchParams.get("endTime") ?? now.toISOString();
  const beginTime = url.searchParams.get("beginTime") ?? new Date(now.getTime() - 2 * 60 * 60 * 1000).toISOString();
  const kindParam = url.searchParams.get("kind");
  if (kindParam !== null && kindParam !== "payments" && kindParam !== "refunds") {
    return NextResponse.json({ error: "kind must be 'payments' or 'refunds' if provided." }, { status: 400 });
  }
  const kinds: ReconciliationRunKind[] = kindParam ? [kindParam as ReconciliationRunKind] : ["payments", "refunds"];

  const windowMs = new Date(endTime).getTime() - new Date(beginTime).getTime();
  if (!Number.isFinite(windowMs) || windowMs <= 0) {
    return NextResponse.json({ error: "beginTime must be before endTime (both RFC 3339)." }, { status: 400 });
  }
  if (windowMs > MAX_WINDOW_MS) {
    return NextResponse.json({ error: `Window too wide -- max ${MAX_WINDOW_MS / 86_400_000} days per call. Run multiple calls for a longer historical range.` }, { status: 400 });
  }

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
    let claim;
    try {
      claim = await claimReconciliationRun(supabaseAdmin, kind, beginTime, endTime);
    } catch (err) {
      console.error(`[reconciliation] failed to claim a ${kind} run:`, err);
      outcomes[kind] = { error: "Couldn't claim a run -- see server logs." };
      continue;
    }
    if (!claim.claimed) {
      outcomes[kind] = { skipped: true, reason: `Another ${kind} reconciliation run is already in progress (running since ${claim.blockedSince}).` };
      continue;
    }

    try {
      const result =
        kind === "payments"
          ? await runPaymentReconciliationSweep(supabaseAdmin, square, { locationId, beginTime, endTime })
          : await runRefundReconciliationSweep(supabaseAdmin, square, { locationId, beginTime, endTime });
      await completeReconciliationRun(supabaseAdmin, claim.runId, { status: "completed", counts: result as unknown as Record<string, number> });
      console.log(`[reconciliation] ${kind} sweep complete`, { beginTime, endTime, ...result });
      outcomes[kind] = { ok: true, ...result };
    } catch (err) {
      // Square API errors (rate limit, outage) or an unexpected DB error -- never silently
      // swallowed. The run is marked 'failed' (not left 'running' forever); the next scheduled
      // run's overlapping window naturally covers whatever this run didn't finish.
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[reconciliation] ${kind} sweep failed:`, err);
      await completeReconciliationRun(supabaseAdmin, claim.runId, { status: "failed", errorMessage: message });
      outcomes[kind] = { error: `${kind} sweep failed -- see server logs.` };
    }
  }

  const anyFailed = Object.values(outcomes).some((o) => o && typeof o === "object" && "error" in o);
  return NextResponse.json({ beginTime, endTime, ...outcomes }, { status: anyFailed ? 502 : 200 });
}

export const GET = handleReconcile;
export const POST = handleReconcile;
