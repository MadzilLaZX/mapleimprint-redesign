-- Closes a real gap found and deliberately deferred last round, re-raised explicitly this round:
-- the contact and appointment forms have NO persisted database row at all (only a Google Sheets
-- append + email/Telegram notification) -- unlike the quote wizard, which already has DB-backed
-- idempotency via a unique constraint on QuoteRequest.idempotencyKey. A double-click, a client
-- network retry, or a browser back-button resubmission on either of those two forms duplicates
-- the lead email/Telegram ping/Sheets row with no way to recognize the resubmission.
--
-- Mirrors QuoteRequest's own proven pattern exactly, generalized to any form type rather than
-- adding two near-identical tables: one row per genuine submission attempt, claimed via a unique
-- constraint on the CLIENT-SUPPLIED idempotencyKey (generated once per form-mount, unchanged
-- across retries of the SAME attempt -- see the client-side submission-locking changes in the
-- same commit as this migration).

create table if not exists "FormSubmissionIdempotency" (
  "idempotencyKey" text primary key,
  "formType" text not null check ("formType" in ('contact', 'appointment')),
  -- Null until the real work (Sheets append + notifications) actually completes -- a row existing
  -- with a null reference means a submission is CURRENTLY in flight (claimed, not yet finished),
  -- not that it already succeeded. Distinguishing these two states is what lets a genuinely
  -- concurrent duplicate (two tabs submitting the same form at the same instant) get a clear
  -- "try again in a moment" rather than being told it already succeeded before it actually has.
  reference text null,
  "createdAt" timestamptz not null default now()
);

alter table "FormSubmissionIdempotency" enable row level security;

-- Rollback:
--   drop table if exists "FormSubmissionIdempotency";
