import { NextResponse } from "next/server";
import { computeQuote, type QuoteRequestBody } from "@/lib/checkout/computeQuote";

/**
 * Display-only recompute of the checkout total — never trusts any price the browser sends,
 * independently re-derives every line from the real catalogue / frozen design snapshot. This is
 * NOT the authoritative charge amount: /api/checkout/pay repeats this exact recompute immediately
 * before calling Square, so a stale quote can never be used to pay a stale total. The real logic
 * lives in computeQuote() (computeQuote.ts); this is just the HTTP plumbing around it.
 */
export async function POST(request: Request) {
  let body: QuoteRequestBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const result = await computeQuote(body);
  if (!result.ok) return NextResponse.json(result.body, { status: result.status });
  return NextResponse.json(result.body);
}
