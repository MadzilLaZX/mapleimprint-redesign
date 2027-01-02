-- Owner-approved (2027-01-03, "N8N AND ASSET FULFILLMENT", development/staging only): "Quote
-- requests are a legitimate business workflow and must not require payment before their designs
-- become accessible to staff" + "preserve and associate: Original customer-uploaded assets...
-- Order ID or quote reference."
--
-- Gap this closes: POST /api/quote already accepts a top-level `uploadedFiles` array (the quote
-- wizard's general file-attach step, /api/upload -> saveUpload.ts -- each entry already has a
-- real, durable Supabase `Asset` row, same bucket and signed-URL mechanism as every Studio-backed
-- design asset). But the route never wrote that association into the database at all -- only a
-- Google Sheets row and a best-effort notification email ever saw it (see route.ts's
-- `appendInquiryRow(scored, fileLinks)` / `notifyInquiry(scored)` calls). Nothing queryable tied
-- those Asset rows to the QuoteRequest they were submitted with, so staff viewing a quote in the
-- admin dashboard (src/app/(admin)/admin/(dashboard)/quotes/[reference]/page.tsx, via
-- buildFileInventory) had no way to find or re-download them -- Sheets/Drive were the only
-- record, despite the underlying files already living in Supabase Storage the whole time.
--
-- Fix: one nullable jsonb column storing exactly [{ "assetId": uuid, "fileName": text }, ...] --
-- the same (assetId, fileName) pair saveUpload.ts/the /api/upload response already returns,
-- nothing invented. NOT a foreign key array (Asset rows are looked up by id from application code,
-- same pattern designSnapshot/assistanceBrief already use elsewhere on this table for jsonb-nested
-- references) -- consistent with every other "snapshot reference" column on this table.
--
-- Purely additive -- no existing column changed, no data loss. Every existing QuoteRequest row
-- gets uploadedFiles = null (meaning "no general attachments recorded," accurate for every past
-- submission under the old code path), not a guessed/backfilled value.
--
-- Applied to the staging project (`mapleimprint-staging`) 2027-01-03, matching this round's
-- owner-approved "development and staging testing only" scope. NOT applied to Production.

alter table "QuoteRequest"
  add column if not exists "uploadedFiles" jsonb null;

-- Rollback: `alter table "QuoteRequest" drop column if exists "uploadedFiles";` -- additive only,
-- no existing column altered, no data loss for any row other than this column's own (currently
-- always-null, for every pre-existing row) value.
