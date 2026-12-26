import { NextResponse } from "next/server";
import { runPreviewIsolationPreflight } from "@/lib/server/previewIsolationPreflight";
import { canDispatchRealFulfillmentSideEffect } from "@/lib/server/externalDispatchGuard";

/** Round 3B Phase 2: exposes runPreviewIsolationPreflight()'s report for a human to check before
 *  running any genuine Square Sandbox test order against this deployed Preview. Same two-layer
 *  protection as the fulfillment-capture route: gated by proxy.ts's staff-session requirement for
 *  anything under /api/admin/, and refuses outright in a genuine Production deployment (there is
 *  nothing to preflight there -- Production never runs Sandbox test orders). */
export async function GET() {
  if (canDispatchRealFulfillmentSideEffect()) {
    return NextResponse.json({ error: "Not available in Production." }, { status: 404 });
  }
  return NextResponse.json(runPreviewIsolationPreflight());
}
