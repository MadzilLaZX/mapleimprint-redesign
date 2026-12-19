import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/server/supabaseAdmin";
import { isQuoteStatus } from "@/lib/checkout/quoteStatus";

/** Authorization: this route lives under /api/admin/, which proxy.ts's matcher already gates on
 *  a valid staff session cookie -- same posture as the order fulfillment route.
 *
 *  Unlike order fulfillment, there is no Postgres function enforcing a state machine here --
 *  QuoteRequest.status has no safety-critical invariant to protect (no money, no risk of a
 *  double-processed payment), and staff sales process doesn't move strictly forward. The
 *  database's own CHECK constraint (003_quote_requests.sql) is still the real authority on which
 *  values are valid; this route just writes whatever the constraint already allows. */
export async function POST(request: Request, { params }: { params: Promise<{ reference: string }> }) {
  const { reference } = await params;

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const toStatus = body.toStatus;
  if (!isQuoteStatus(toStatus)) {
    return NextResponse.json({ error: "Unknown quote status." }, { status: 400 });
  }

  const supabaseAdmin = createAdminClient();
  const { data, error } = await supabaseAdmin
    .from("QuoteRequest")
    .update({ status: toStatus, updatedAt: new Date().toISOString() })
    .eq("reference", reference)
    .select("status")
    .maybeSingle();

  if (error) {
    console.error("[admin] quote status update failed:", error);
    return NextResponse.json({ error: "Couldn't update quote status." }, { status: 502 });
  }
  if (!data) return NextResponse.json({ error: "Quote not found." }, { status: 404 });

  return NextResponse.json({ status: data.status });
}
