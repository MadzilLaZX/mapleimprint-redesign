import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/server/supabaseAdmin";
import {
  purchasePostageForOrder,
  ChitChatsPostagePurchaseDisabledError,
  ChitChatsPostageAuthError,
  ChitChatsPostageValidationError,
  ChitChatsPostageAmbiguousOutcomeError,
} from "@/lib/checkout/chitChatsPostagePurchase";

/** Authorization: this route lives under /api/admin/, which proxy.ts's matcher already gates on
 *  a valid staff session cookie -- same posture as every other admin route.
 *
 *  Will ALWAYS respond 503 ("not available yet") today: purchasePostageForOrder's real adapter is
 *  implemented against the confirmed Chit Chats API contract but stays behind
 *  CHIT_CHATS_POSTAGE_PURCHASE_ENABLED, which defaults to (and in every environment this codebase
 *  has access to, remains) disabled -- Chit Chats has no sandbox, so turning this on would create
 *  a route that spends real money the moment it's reachable. That line is deliberately not
 *  crossed. See docs/shipping-configuration.md for the explicit activation sequence.
 *
 *  Requires `confirm: true` in the body -- a deliberate server-side enforcement of the "purchase
 *  must require a confirmation step" rule, not just a UI convention the client could bypass by
 *  calling this route directly. */
export async function POST(request: Request, { params }: { params: Promise<{ reference: string }> }) {
  const { reference } = await params;

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  if (body.confirm !== true) {
    return NextResponse.json({ error: "This action requires explicit confirmation." }, { status: 400 });
  }
  const postageType = typeof body.postageType === "string" ? body.postageType.trim() : "";
  if (!postageType || postageType === "unknown") {
    return NextResponse.json({ error: "No specific postage type is known for this quote -- refusing to guess one." }, { status: 400 });
  }

  const supabaseAdmin = createAdminClient();
  const { data: order } = await supabaseAdmin.from("MapleOrder").select("id").eq("reference", reference).maybeSingle();
  if (!order) return NextResponse.json({ error: "Order not found." }, { status: 404 });

  try {
    const outcome = await purchasePostageForOrder(supabaseAdmin, order.id, postageType);
    return NextResponse.json({ ok: true, outcome: outcome.kind, shipment: outcome.shipment });
  } catch (err) {
    console.error("[admin] purchasePostageForOrder failed:", err);
    if (err instanceof ChitChatsPostagePurchaseDisabledError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    if (err instanceof ChitChatsPostageAmbiguousOutcomeError) {
      // Deliberately NOT 5xx -- this isn't a server error, it's a genuine "we don't know" state
      // that must be surfaced distinctly so the client never treats it as safe to silently retry.
      return NextResponse.json({ error: err.message, outcome: "ambiguous" }, { status: 409 });
    }
    if (err instanceof ChitChatsPostageAuthError) {
      return NextResponse.json({ error: err.message }, { status: 502 });
    }
    if (err instanceof ChitChatsPostageValidationError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    const message = err instanceof Error ? err.message : "Couldn't purchase postage for this order.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
