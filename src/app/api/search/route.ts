import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/server/supabaseAdmin";
import { checkRateLimit, getClientIp, RATE_LIMITS } from "@/lib/server/rateLimit";
import { searchCatalogue } from "@/lib/search/searchCatalogue";

const MAX_QUERY_LENGTH = 100;
const SUGGESTION_LIMIT = 8;

/**
 * Live search suggestions for the header's global search box. Unlike every other rate-limited
 * route in this codebase (e.g. /api/track), this one is called automatically on nearly every
 * keystroke (debounced) by every visitor browsing the site, not just a customer submitting a
 * form -- so rate limiting here is strictly a nice-to-have, never something search correctness
 * should depend on. createAdminClient() throws when SUPABASE_SERVICE_ROLE_KEY is unset, which it
 * deliberately is in local dev and in e2e CI (see e2e-playwright.yml) -- without this try/catch,
 * every single search request would 500 in those environments before checkRateLimit's own
 * "fail open on infra error" logic ever got a chance to run. Catching here extends this
 * codebase's existing fail-open posture one level earlier, specifically for this low-stakes,
 * read-only, high-frequency route.
 */
async function checkSearchRateLimit(request: Request): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  try {
    const admin = createAdminClient();
    return await checkRateLimit(
      admin,
      `search:${getClientIp(request)}`,
      RATE_LIMITS.SEARCH.maxCount,
      RATE_LIMITS.SEARCH.windowSeconds,
    );
  } catch (error) {
    console.error("[api/search] admin client unavailable -- skipping rate limit for this request:", error);
    return { allowed: true, retryAfterSeconds: 0 };
  }
}

export async function GET(request: Request) {
  const rateLimit = await checkSearchRateLimit(request);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Too many searches. Please try again shortly." },
      { status: 429, headers: { "Retry-After": String(rateLimit.retryAfterSeconds) } },
    );
  }

  const { searchParams } = new URL(request.url);
  const query = (searchParams.get("q") ?? "").slice(0, MAX_QUERY_LENGTH);

  const response = searchCatalogue(query, { limit: SUGGESTION_LIMIT });
  return NextResponse.json(response);
}
