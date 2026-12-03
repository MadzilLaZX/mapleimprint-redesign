// Mirrors QuoteRequest.status's real CHECK constraint (003_quote_requests.sql) -- unlike order
// fulfillment, there's no enforced state machine here: staff sales process doesn't move strictly
// forward (a "Lost" quote can legitimately come back to "Reviewing" if the customer re-engages),
// so any status is reachable from any other. The database's CHECK constraint is still the real
// authority on which values are valid; this list exists only so the UI can render consistent
// options without guessing.

export const QUOTE_STATUSES = ["SUBMITTED", "REVIEWING", "QUOTED", "WON", "LOST", "CANCELLED"] as const;
export type QuoteStatus = (typeof QUOTE_STATUSES)[number];

export const QUOTE_STATUS_LABELS: Record<QuoteStatus, string> = {
  SUBMITTED: "Submitted",
  REVIEWING: "Reviewing",
  QUOTED: "Quoted",
  WON: "Won",
  LOST: "Lost",
  CANCELLED: "Cancelled",
};

export function isQuoteStatus(value: unknown): value is QuoteStatus {
  return typeof value === "string" && (QUOTE_STATUSES as readonly string[]).includes(value);
}

/** A quote is "stale" if it's still sitting in the initial SUBMITTED state after this long --
 *  surfaced in the admin list as a visual flag, not a notification/automation (none exists), so
 *  staff can spot an inquiry that's at risk of being forgotten. 48h, not 24h: SUBMITTED Friday
 *  evening shouldn't flag as stale by Saturday morning before anyone's back at work. */
export const STALE_SUBMITTED_HOURS = 48;

export function isStaleSubmittedQuote(status: string, createdAt: string, now: Date = new Date()): boolean {
  if (status !== "SUBMITTED") return false;
  const ageMs = now.getTime() - new Date(createdAt).getTime();
  return ageMs >= STALE_SUBMITTED_HOURS * 60 * 60 * 1000;
}

/** The server-timestamp cutoff for the query that counts stale quotes -- a named helper (rather
 *  than an inline `new Date(Date.now() - ...)`) so the one-time `Date.now()` call needed to build
 *  a query filter doesn't read as an impure call inside a React Server Component's render body. */
export function staleCutoffIso(now: Date = new Date()): string {
  return new Date(now.getTime() - STALE_SUBMITTED_HOURS * 60 * 60 * 1000).toISOString();
}
