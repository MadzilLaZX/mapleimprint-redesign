import { NextResponse } from "next/server";
import { computeQuote, type QuoteRequestBody } from "@/lib/checkout/computeQuote";
import { createAdminClient } from "@/lib/server/supabaseAdmin";
import { checkRateLimit, getClientIp, RATE_LIMITS } from "@/lib/server/rateLimit";
import { buildServiceUnavailableResult } from "@/lib/checkout/checkoutServiceError";

/**
 * Display-only recompute of the checkout total — never trusts any price the browser sends,
 * independently re-derives every line from the real catalogue / frozen design snapshot. This is
 * NOT the authoritative charge amount: /api/checkout/pay repeats this exact recompute immediately
 * before calling Square, so a stale quote can never be used to pay a stale total. The real logic
 * lives in computeQuote() (computeQuote.ts); this is just the HTTP plumbing around it.
 */
export async function POST(request: Request) {
  // Phase 13 finding: this route had no rate limiting at all. Limit is high (CHECKOUT_QUOTE) since
  // a genuine customer's own checkout form fires this automatically, debounced, several times per
  // visit -- this only meaningfully slows a scripted flood, never a real customer filling in a form.
  let supabaseAdmin: ReturnType<typeof createAdminClient>;
  try {
    supabaseAdmin = createAdminClient();
  } catch (err) {
    const result = buildServiceUnavailableResult("checkout/quote", err);
    return NextResponse.json(result.body, { status: result.status });
  }
  const rateLimit = await checkRateLimit(
    supabaseAdmin,
    `checkout-quote:${getClientIp(request)}`,
    RATE_LIMITS.CHECKOUT_QUOTE.maxCount,
    RATE_LIMITS.CHECKOUT_QUOTE.windowSeconds,
  );
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please wait a few minutes and try again." },
      { status: 429, headers: { "Retry-After": String(rateLimit.retryAfterSeconds) } },
    );
  }

  let body: QuoteRequestBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const result = await computeQuote(body, { supabaseAdmin });
  if (!result.ok) return NextResponse.json(result.body, { status: result.status });
  return NextResponse.json(result.body);
}
