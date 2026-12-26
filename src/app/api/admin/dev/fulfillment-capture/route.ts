import { NextResponse } from "next/server";
import { getSimulatedDispatchLog, clearSimulatedDispatchLog, canDispatchRealFulfillmentSideEffect } from "@/lib/server/externalDispatchGuard";

/** Phase 3's local test fulfillment receiver: lets staff inspect exactly what WOULD have been
 *  sent to n8n (or Google Sheets) for a Sandbox test order, without ever reaching those real
 *  integrations. Reads externalDispatchGuard.ts's in-process capture log -- the same list every
 *  blocked dispatch in fulfillOrder.ts/chitChatsPostagePurchaseGate.ts writes to.
 *
 *  Two layers of protection, deliberately redundant:
 *   1. This route lives under /api/admin/, which proxy.ts's matcher ("/api/admin/:path*") already
 *      gates on a valid staff session cookie -- never reachable by an anonymous customer.
 *   2. Even with a valid staff session, this hard-refuses in a genuine Production deployment
 *      (same canDispatchRealFulfillmentSideEffect() check every real dispatch site now uses) --
 *      a dev/test tool must never become a second way to read live order data in Production, and
 *      in Production the capture log is never populated anyway (every dispatch there is real, not
 *      simulated), so there is nothing legitimate to serve. */
export async function GET() {
  if (canDispatchRealFulfillmentSideEffect()) {
    return NextResponse.json({ error: "Not available in Production." }, { status: 404 });
  }
  return NextResponse.json({ captured: getSimulatedDispatchLog() });
}

export async function DELETE() {
  if (canDispatchRealFulfillmentSideEffect()) {
    return NextResponse.json({ error: "Not available in Production." }, { status: 404 });
  }
  clearSimulatedDispatchLog();
  return NextResponse.json({ ok: true });
}
