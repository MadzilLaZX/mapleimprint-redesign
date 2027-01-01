/**
 * Pure decision logic for the Square webhook route's outer idempotency check, extracted so it's
 * directly unit-testable without a DB or mocking seam -- route.test.ts's own header already
 * documented that the route's DB-dependent branches had no way to be covered. This is exactly the
 * logic Round 7 found broken: a unique-constraint hit used to always mean "duplicate, stop,"
 * which is what let a genuinely-failed delivery (e.g. the ProcessedSquareRefund permission error)
 * get permanently acknowledged as done. "retry" means a previously-inserted row whose business
 * logic never actually finished -- safe and necessary to reprocess, not a true duplicate.
 */
export type WebhookEventInsertOutcome = "fresh" | "duplicate" | "retry" | "insert_error";

export function classifyWebhookEventInsert(
  insertErrorCode: string | null | undefined,
  existingProcessedSuccessfully: boolean | null | undefined,
): WebhookEventInsertOutcome {
  if (!insertErrorCode) return "fresh";
  if (insertErrorCode !== "23505") return "insert_error";
  return existingProcessedSuccessfully ? "duplicate" : "retry";
}
