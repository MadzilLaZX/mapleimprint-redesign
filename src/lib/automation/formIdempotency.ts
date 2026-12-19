import type { SupabaseClient } from "@supabase/supabase-js";

export type FormType = "contact" | "appointment";

export type FormIdempotencyOutcome =
  | { kind: "claimed" }
  | { kind: "duplicate_completed"; reference: string }
  | { kind: "duplicate_in_flight" };

/**
 * Generalizes the exact pattern QuoteRequest.idempotencyKey already uses (quote/route.ts) to the
 * contact and appointment forms, which previously had NO persisted database row at all -- only a
 * Sheets append + email/Telegram notification, with nothing to recognize a resubmission. Backed
 * by 025_form_submission_idempotency.sql's unique constraint on idempotencyKey, so two genuinely
 * concurrent requests for the same key can never both believe they won the claim (one INSERT
 * succeeds, the other hits 23505 and reads back the winner's state) -- not a read-then-write race.
 */
export async function claimFormSubmission(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabaseAdmin: SupabaseClient<any, any, any>,
  idempotencyKey: string,
  formType: FormType,
): Promise<FormIdempotencyOutcome> {
  const { error } = await supabaseAdmin.from("FormSubmissionIdempotency").insert({ idempotencyKey, formType });
  if (!error) return { kind: "claimed" };
  if (error.code !== "23505") throw error;

  // Someone else (an earlier request with the same key -- a retry or a double-click) already
  // claimed this key. Find out whether they finished.
  const { data: existing } = await supabaseAdmin
    .from("FormSubmissionIdempotency")
    .select("reference")
    .eq("idempotencyKey", idempotencyKey)
    .maybeSingle();
  if (existing?.reference) return { kind: "duplicate_completed", reference: existing.reference };
  // Claimed but reference is still null: a genuinely concurrent request (e.g. two browser tabs
  // submitting at the same instant) is mid-flight right now, not finished yet.
  return { kind: "duplicate_in_flight" };
}

/** Marks a claimed submission as finished -- called only after the real work (Sheets append +
 *  notifications) has actually completed, so a later duplicate request reading this row back
 *  knows it's safe to return this reference rather than waiting. */
export async function completeFormSubmission(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabaseAdmin: SupabaseClient<any, any, any>,
  idempotencyKey: string,
  reference: string,
): Promise<void> {
  await supabaseAdmin.from("FormSubmissionIdempotency").update({ reference }).eq("idempotencyKey", idempotencyKey);
}
