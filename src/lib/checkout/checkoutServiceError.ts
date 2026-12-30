/**
 * Round 6 Phase 1 fix: `computeQuote()` and `/api/checkout/pay`'s handler both called
 * `createAdminClient()` (and, in `pay`'s case, `createSquareClient()`/`squareLocationId()`)
 * unconditionally, with no try/catch anywhere upstream — any missing required credential (or any
 * other unexpected construction failure) crashed the whole request with an unhandled exception:
 * a raw 500, no structured body, and the underlying error's message (which names the exact env
 * var that's missing, e.g. "SUPABASE_SERVICE_ROLE_KEY is not set...") was the only thing a caller
 * had to go on — safe for a trusted internal log, not something to let reach a browser response.
 *
 * This is a single, shared "something required to compute a real, authoritative quote or process
 * a real payment is unavailable" response shape for both routes. Never used to mask a decline, a
 * validation problem, or any other condition that already has its own specific, meaningful
 * status/message elsewhere — only for the genuinely unexpected "a required backend dependency
 * didn't construct" case, which by definition means NO authoritative price was computed and NO
 * payment may proceed.
 */

/** Deliberately generic — never includes the underlying error's own message, which could name an
 *  internal env var or other configuration detail. Status 503 (not 500): this is an honest
 *  "temporarily unavailable," not "your request was malformed" or "we have an unexpected bug." */
export const CHECKOUT_SERVICE_UNAVAILABLE_MESSAGE =
  "We're having trouble calculating your order total right now. Your cart and any designs are still saved — please try again in a moment, or contact us if this keeps happening.";

export interface ServiceUnavailableResult {
  status: 503;
  body: { error: string; code: "SERVICE_UNAVAILABLE" };
}

/**
 * Logs the REAL error server-side (safe — this never reaches the client) with enough context to
 * actually diagnose it, then returns a sanitized, structured result safe to send as-is. `context`
 * should be a short, specific label (e.g. "computeQuote", "checkout/pay") so the two call sites
 * are distinguishable in logs without needing the stack trace.
 */
export function buildServiceUnavailableResult(context: string, err: unknown): ServiceUnavailableResult {
  console.error(`[checkout] ${context}: required backend dependency unavailable:`, err);
  return {
    status: 503,
    body: { error: CHECKOUT_SERVICE_UNAVAILABLE_MESSAGE, code: "SERVICE_UNAVAILABLE" },
  };
}
