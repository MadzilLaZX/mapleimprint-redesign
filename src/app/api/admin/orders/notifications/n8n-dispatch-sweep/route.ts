import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/server/supabaseAdmin";
import { SupabaseN8nDispatchOutbox, DEFAULT_N8N_DISPATCH_LEASE_MS } from "@/lib/checkout/n8nDispatchOutbox";
import { findPendingN8nDispatches, sweepPendingN8nDispatches, markN8nDispatchAttempt } from "@/lib/checkout/n8nDispatchSweep";
import { isValidCronAuthHeader } from "@/lib/admin/cronAuth";

/**
 * Retry sweep for the n8n production-handoff webhook -- the durable replacement for the old
 * one-shot, synchronous dispatch that used to live inline in markOrderPaidAndNotify (see
 * fulfillOrder.ts's removal comment, and migration 038's header, for the full gap this closes).
 * Called either by a staff member (session cookie, via proxy.ts) or by Vercel Cron (Authorization:
 * Bearer $CRON_SECRET, also via proxy.ts's CRON_PATHS bypass). The check below is defense-in-depth
 * only -- proxy.ts is the primary gate.
 *
 * GET only is what Vercel's real cron invocation sends; POST is kept for manual/scripted staff
 * triggers, exactly matching the retry-sweep route's own convention.
 *
 * Still gated by canDispatchRealFulfillmentSideEffect inside each order's own `send` closure
 * (built by findPendingN8nDispatches) -- running this sweep on Preview or locally never fires a
 * real webhook call; it marks every ready order dispatched via the SIMULATED path instead
 * (captureSimulatedDispatch), exactly mirroring the guard the old inline call already had.
 */
async function handleN8nDispatchSweep(request: Request) {
  const authHeader = request.headers.get("authorization");
  if (authHeader !== null && !isValidCronAuthHeader(authHeader, process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabaseAdmin = createAdminClient();
  const now = new Date();

  let found: Awaited<ReturnType<typeof findPendingN8nDispatches>>;
  try {
    found = await findPendingN8nDispatches(supabaseAdmin, now, DEFAULT_N8N_DISPATCH_LEASE_MS);
  } catch (err) {
    console.error("[admin] n8n dispatch sweep: could not query pending orders (is migration 038 applied?):", err);
    return NextResponse.json({ error: "Couldn't query pending orders -- see server logs. If migration 038 hasn't been applied yet, this is expected." }, { status: 502 });
  }

  const outbox = new SupabaseN8nDispatchOutbox(supabaseAdmin);
  const result = await sweepPendingN8nDispatches(outbox, now, found, (orderId, attempts) => markN8nDispatchAttempt(supabaseAdmin, orderId, attempts));

  return NextResponse.json({ ok: true, ...result });
}

export const GET = handleN8nDispatchSweep;
export const POST = handleN8nDispatchSweep;
