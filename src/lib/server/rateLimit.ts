import type { SupabaseClient } from "@supabase/supabase-js";

/** Vercel sets x-forwarded-for on every request reaching a Function; the first entry is the
 *  original client, later entries are intermediate proxies. Falls back to x-real-ip, then a
 *  constant -- a missing/unparseable IP must never throw or block the request, just collapse
 *  every such request into one shared bucket (strictly more restrictive than no limiting at all,
 *  never less).
 *
 *  Accepts anything with a `Headers`-shaped `.get()` -- a route handler's real `Request`, or the
 *  `ReadonlyHeaders` a Server Component gets from `await headers()` (next/headers) -- so a page
 *  component (which never receives a `Request` object at all) can rate-limit itself the same way
 *  an API route does, without this file needing two near-duplicate implementations.
 *
 *  PRODUCTION BUG (found via a genuine Square Sandbox test order this round, Round 3B Phase 5):
 *  this used to duck-type on `"headers" in headerSource` to decide between the two shapes above --
 *  but Next.js 16's own internal HeadersAdapter class (next/dist/server/web/spec-extension/
 *  adapters/headers.js) gives every instance it wraps an OWN `headers` property as its own
 *  implementation detail (`this.headers = new Proxy(rawHeaders, ...)`), and that's exactly the
 *  object `await headers()` resolves to on at least one runtime path. So `"headers" in
 *  headerSource` was true even for the direct ReadonlyHeaders case, and `headerSource.headers`
 *  then pointed at HeadersAdapter's INTERNAL raw-object proxy -- which has no real `.get` method at
 *  all -- rather than the real Headers-shaped object this function meant to use. The result: every
 *  real request to the order-confirmation and quote-status pages 500'd with "headers.get is not a
 *  function" in Preview (confirmed via Vercel runtime logs after a real order, MO-RMBNTN5C, was
 *  placed and its confirmation page crashed). Checking for a directly callable `.get` first is
 *  robust regardless of what internal properties either shape happens to also carry -- a real
 *  `Request` never has its own `.get`, so it correctly falls through to `.headers.get`; a real
 *  Headers-shaped object (native `Headers`, or whatever `await headers()` actually resolves to)
 *  always exposes a working `.get` directly, by the Web Headers API contract next/headers itself
 *  documents (`(await headers()).get('user-agent')`). */
export function getClientIp(headerSource: { headers: { get(name: string): string | null } } | { get(name: string): string | null }): string {
  const headers = typeof (headerSource as { get?: unknown }).get === "function" ? (headerSource as { get(name: string): string | null }) : (headerSource as { headers: { get(name: string): string | null } }).headers;
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = headers.get("x-real-ip");
  if (realIp) return realIp.trim();
  return "unknown";
}

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

// Postgres error codes for "the function doesn't exist" / "the table doesn't exist" -- the one
// realistic way this fails PERSISTENTLY (migration 024 never applied to this environment) rather
// than TRANSIENTLY (a brief Supabase blip). Both fail open identically (see checkRateLimit's own
// header for why), but logged differently: a transient error recovers on its own and doesn't need
// action, while a persistent misconfiguration means rate limiting has been silently providing ZERO
// protection since deployment -- worth a loud, specific, actionable log line rather than being
// indistinguishable from routine noise.
const MISSING_SCHEMA_ERROR_CODES = new Set(["42P01", "42883"]);

/**
 * Checks and increments a distributed (cross-Vercel-instance) rate-limit bucket, backed by
 * check_rate_limit() (024_rate_limit_bucket.sql) -- the same Supabase Postgres connection every
 * other durable pattern in this codebase already uses, not a new piece of infrastructure.
 *
 * FAILS OPEN on any infra error (RPC error, missing migration, Supabase outage): returns
 * `allowed: true` rather than throwing or blocking the request. This matches this codebase's own
 * established posture for every other optional/defense-in-depth dependency (Sheets, email,
 * shipping quotes all degrade gracefully rather than taking down the core feature) -- rate
 * limiting is a NEW layer of abuse mitigation on top of already-working routes, not a replacement
 * for an existing protection, so a transient Supabase hiccup must not turn into "the owner can't
 * log into their own admin panel" or "no customer can submit a quote." Logged loudly either way,
 * so a persistent failure (migration never applied, credentials wrong) is still visible in
 * practice, not silently inert forever.
 */
export async function checkRateLimit(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabaseAdmin: SupabaseClient<any, any, any>,
  key: string,
  maxCount: number,
  windowSeconds: number,
): Promise<RateLimitResult> {
  const { data, error } = await supabaseAdmin.rpc("check_rate_limit", {
    p_key: key,
    p_max_count: maxCount,
    p_window_seconds: windowSeconds,
  });
  if (error) {
    if (MISSING_SCHEMA_ERROR_CODES.has(error.code)) {
      console.error(
        `[rateLimit] check_rate_limit() or RateLimitBucket is missing in this environment (code ${error.code}) -- ` +
          "migration 024_rate_limit_bucket.sql has probably not been applied here. Failing open: " +
          `this route (key="${key}") currently has ZERO rate-limit protection, not a one-off blip. ` +
          "Apply the migration to restore it.",
        error,
      );
    } else {
      console.error("[rateLimit] check_rate_limit RPC failed -- failing open:", error);
    }
    return { allowed: true, retryAfterSeconds: 0 };
  }
  const row = data?.[0] as { allowed: boolean; retry_after_seconds: number } | undefined;
  if (!row) {
    console.error("[rateLimit] check_rate_limit returned no row -- failing open");
    return { allowed: true, retryAfterSeconds: 0 };
  }
  return { allowed: row.allowed, retryAfterSeconds: row.retry_after_seconds };
}

/** Named limits for this codebase's abuse-sensitive routes -- generous enough for a genuine
 *  customer/owner to never notice them, tight enough to make scripted abuse materially slower.
 *  Keyed per-IP (see getClientIp above); a route combines this with its own name as the bucket
 *  key (e.g. `admin-login:${ip}`) so different routes never share a bucket. */
export const RATE_LIMITS = {
  /** Brute-force friction for the one credential this app guards with a single shared password.
   *  Tighter than the lead-gen forms since a successful guess has real consequences. */
  ADMIN_LOGIN: { maxCount: 5, windowSeconds: 15 * 60 },
  /** The three public lead-gen forms (contact, appointment, quote) share this limit -- a real
   *  customer submits at most a handful of times per visit; a script submitting hundreds would
   *  flood the owner's inbox/Sheet and burn Resend/Google API quota. */
  LEAD_FORM: { maxCount: 5, windowSeconds: 10 * 60 },
  /** Studio artwork uploads and the general-purpose /api/upload (quote/contact attachments) --
   *  higher than the lead forms since one legitimate design session uploads several files. */
  UPLOAD: { maxCount: 20, windowSeconds: 10 * 60 },
  /** /api/track (order number + email lookup) and the customer-facing quote-status/order-
   *  confirmation PAGES. Order/quote references are high-entropy (see generateOrderReference.ts/
   *  generateQuoteReference.ts), and /api/track additionally requires a matching email -- but
   *  neither of those is throttling, and a script can still brute-force at network speed with
   *  zero friction without this. A real customer looks up their own order/quote a handful of
   *  times per visit; this is generous for that case and materially slows a scripted guesser. */
  REFERENCE_LOOKUP: { maxCount: 20, windowSeconds: 10 * 60 },
  /** /api/checkout/pay -- the single most sensitive route in the app: it calls Square's Payments
   *  API with a customer-supplied sourceId. Without this, a scripted attacker could validate many
   *  stolen-card tokens for free against a real payment processor (card testing/carding), or flood
   *  the route to run up Square API costs -- this endpoint had NO rate limiting at all before this
   *  was added (Round 3 Phase 13 finding). 10 per 10 minutes is generous for a genuine customer
   *  (a declined card, a typo'd postal code, a couple of real retries) while meaningfully slowing
   *  a scripted attempt -- existing idempotencyKey/checkoutAttemptId handling already makes a
   *  legitimate retry of the SAME attempt free of charge-risk; this only throttles the count of
   *  distinct attempts. */
  PAYMENT_ATTEMPT: { maxCount: 10, windowSeconds: 10 * 60 },
  /** /api/checkout/quote -- fires automatically (debounced) as a customer fills in the checkout
   *  form, so a single real visit can easily trigger a dozen+ calls (name, each address field,
   *  province, postal code, switching delivery/pickup). Much higher than the other limits for
   *  that reason -- this is still meaningfully tighter than "no limit at all" (its prior state)
   *  against a scripted flood, without being a real customer's problem. */
  CHECKOUT_QUOTE: { maxCount: 60, windowSeconds: 10 * 60 },
  /** /api/search -- fires automatically (debounced) as a customer types into the global search
   *  box, so one real visit can trigger dozens of calls while refining a single query. Generous
   *  for that reason; this route also fails OPEN at the admin-client level (not just the RPC
   *  level -- see searchCatalogueRoute's own comment) since SUPABASE_SERVICE_ROLE_KEY is
   *  deliberately absent in local dev/CI, and search must keep working there regardless. */
  SEARCH: { maxCount: 120, windowSeconds: 10 * 60 },
} as const;
