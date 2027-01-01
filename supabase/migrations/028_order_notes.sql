-- Round 3C Phase 7: adds the customer-facing "order notes" free-text field (e.g. "leave at the
-- back door," "please call on arrival") the directive asked for. Entirely optional -- null for
-- every pre-existing order and for any new order where the customer leaves it blank.
--
-- A per-line SUPPLIER SKU column was also requested this round, but is deliberately NOT added
-- here: MapleOrderLine stores productName/categorySlug/colourName, never a supplier catalogue
-- code, because this frontend's own product data model (src/lib/products.ts) has no per-SKU
-- catalogue at all -- confirmed by reading it this round. Supplier SKUs live only in the separate
-- catalogue-engine repo's ingestion pipeline (SSActivewearConnector.ts and similar), which this
-- repo never receives. Adding a column here with nothing to populate it would be a schema change
-- with no real data behind it -- that gap is a catalogue-engine/product-data concern, out of scope
-- for this checkout repo, and is reported as such rather than faked.
--
-- The 500-character cap mirrors validateOrderNotes()'s own app-level limit (src/lib/checkout/
-- validation.ts) -- kept here too as a second, authoritative line of defense, same reasoning as
-- every other server-trusts-nothing-client-sent check in this codebase (see route.ts's email/
-- phone/postal-code re-validation comments).
--
-- CONFIRMED APPLIED to the staging project (`mapleimprint-staging`, ref `yqtkfogdcozqrvqblicn`),
-- applied and verified directly by the owner 2027-01-01 (out-of-band, same process as every other
-- migration in this directory): the column genuinely did not exist before this (the owner's own
-- pre-check returned zero rows, ruling out a stale-cache explanation), the `ALTER TABLE` below was
-- run exactly as written including the 500-character constraint, and `NOTIFY pgrst, 'reload
-- schema';` was run immediately after. STILL NOT APPLIED to `maple-imprint-catalogue` (Production,
-- `ovqkwedpwmuusnijbxro`) -- do not run this there without separate explicit approval.

alter table "MapleOrder"
  add column if not exists "orderNotes" text null
    constraint "MapleOrder_orderNotes_length_check" check (char_length("orderNotes") <= 500);

-- Rollback: `alter table "MapleOrder" drop column if exists "orderNotes";` -- additive only, no
-- existing column altered, no data loss for any row other than the dropped column's own values.
