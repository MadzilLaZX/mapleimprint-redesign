import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/server/supabaseAdmin";
import { createSquareClient, squareLocationId } from "@/lib/server/squareClient";
import { isValidCronAuthHeader } from "@/lib/admin/cronAuth";
import { runPaymentReconciliationSweep } from "@/lib/checkout/paymentReconciliation";

/**
 * Production-grade payment reconciliation sweep, authorized by the owner 2027-01-02 as a Round 7
 * production-readiness requirement (docs/ROUND-7-PAYMENT-READINESS.md has the full design
 * rationale). Cross-checks Square's own payment records against MapleOrder, recovering only
 * deterministic/unambiguous matches via the existing idempotent markOrderPaidAndNotify path, and
 * flagging anything else for manual review in UnmatchedPaymentEvent -- never fabricates an order,
 * issues a refund, or initiates a charge.
 *
 * Called either by a staff member (session cookie, via proxy.ts) or by Vercel Cron / the
 * Preview GitHub Actions equivalent (Authorization: Bearer $CRON_SECRET) -- identical security
 * model to /api/admin/orders/notifications/retry-sweep; see that route's own header for why both
 * GET and POST are exported and why this check is defense-in-depth only (proxy.ts is the primary
 * gate, and is NOT auto-updated by this file -- its CRON_PATHS set must list this route's path
 * too, done alongside this file).
 *
 * Query params (all optional):
 *   beginTime, endTime -- RFC 3339. Defaults to a 2-hour lookback ending now, deliberately
 *     overlapping the previous run (see paymentReconciliation.ts's own header on why overlap,
 *     not a resume cursor, is how this handles interrupted/skipped runs).
 *   Explicit params let a manual, session-cookie-authenticated run investigate any historical
 *   window (e.g. the Nov 21 - Dec 8 2026 window from Round 7's historical investigation) without
 *   waiting for the schedule -- read-only against MapleOrder beyond the same idempotent recovery
 *   path a live sweep would take; the window length itself is capped below to bound one call's
 *   Square API usage.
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

  try {
    const result = await runPaymentReconciliationSweep(supabaseAdmin, square, { locationId, beginTime, endTime });
    console.log("[reconciliation] sweep complete", { beginTime, endTime, ...result });
    return NextResponse.json({ ok: true, beginTime, endTime, ...result });
  } catch (err) {
    // Square API errors (rate limit, outage) or an unexpected DB error -- never silently
    // swallowed. A 502 here gives the caller (cron, or the GitHub Actions equivalent) a clear
    // failure signal; the next scheduled run's overlapping window naturally covers whatever this
    // run didn't finish, so nothing needs to be resumed from where it failed.
    console.error("[reconciliation] sweep failed:", err);
    return NextResponse.json({ error: "Reconciliation sweep failed -- see server logs." }, { status: 502 });
  }
}

export const GET = handleReconcile;
export const POST = handleReconcile;
