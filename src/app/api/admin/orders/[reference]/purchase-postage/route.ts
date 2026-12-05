import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/server/supabaseAdmin";
import { purchasePostageForOrder } from "@/lib/checkout/chitChatsPostagePurchase";

/** Authorization: this route lives under /api/admin/, which proxy.ts's matcher already gates on
 *  a valid staff session cookie -- same posture as every other admin route.
 *
 *  This route will ALWAYS fail today with a clear 501-style message: purchasePostageForOrder's
 *  default purchaser is still an intentional throwing stub (chitChatsPostagePurchase.ts) -- Chit
 *  Chats has no sandbox/test environment (confirmed against the live API docs), so implementing
 *  the real PATCH .../buy call here would create a route that could spend real money the moment
 *  it's reachable. That line is deliberately not crossed by this route. What IS real: the lookup,
 *  the authorization gate, and the honest error -- staff get a clear "not available yet" message
 *  instead of this feature not existing at all. See docs/shipping-configuration.md. */
export async function POST(request: Request, { params }: { params: Promise<{ reference: string }> }) {
  const { reference } = await params;

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  const postageType = typeof body.postageType === "string" && body.postageType.trim() ? body.postageType.trim() : "unknown";

  const supabaseAdmin = createAdminClient();
  const { data: order } = await supabaseAdmin.from("MapleOrder").select("id").eq("reference", reference).maybeSingle();
  if (!order) return NextResponse.json({ error: "Order not found." }, { status: 404 });

  try {
    await purchasePostageForOrder(supabaseAdmin, order.id, postageType);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn't purchase postage for this order.";
    console.error("[admin] purchasePostageForOrder failed:", err);
    return NextResponse.json({ error: message }, { status: 501 });
  }
}
