-- Round 6 Phase 8: staff order/production handoff -- adds a real per-line wholesale-supplier
-- reference to MapleOrderLine so staff can identify what to order/produce without
-- cross-referencing the catalogue by product name alone (the gap the Round 5C Final Report
-- flagged, and 028_order_notes.sql explicitly declined to close that round: "Supplier SKUs live
-- only in the separate catalogue-engine repo's ingestion pipeline... which this repo never
-- receives"). That was accurate when 028 was written, but is no longer true -- catalogue-engine/
-- was merged into THIS repo on 2026-11-11 (same day as migration 008's weight backfill), and its
-- export-products-for-frontend.mjs already has direct access to the real, populated
-- maple-imprint-catalogue Supabase project's Supplier/MasterProduct/SupplierProduct/
-- SupplierVariantOffer tables (4 real suppliers confirmed live: SanMar Canada, S&S Activewear
-- Canada, Condé Systems, Joto Imaging Supplies Canada -- all integrationStatus: 'not_configured',
-- i.e. no live automated sync, consistent with the Final Report's "no Condé or Joto integration
-- exists" -- but the one-time-imported catalogue-match data itself is real and populated: 1794
-- MasterProduct rows, 1779 SupplierProduct rows, 63314 ProductVariant rows, 63223
-- SupplierVariantOffer rows).
--
-- Architecture (see docs/ROUND-6-PROGRESS.md's Phase 8 section for the full investigation):
-- CatalogueProduct.supplierRef (src/lib/products.ts, Round 6 Phase 8) is the one place a
-- product's real supplier identity is meant to live once export-products-for-frontend.mjs is
-- extended to resolve it from the chain above (not done yet -- the export script's own
-- resolution logic for this specific field doesn't exist yet, only the destination field does).
-- At checkout, priceCartItem.ts already copies it onto PricedCartLine.supplierRef
-- (server-derived only, from the server's own catalogue lookup -- never from the browser-
-- submitted cart item), and api/checkout/pay/route.ts copies that onto the new columns below as
-- a point-in-time snapshot at order-creation time, so a later catalogue change never rewrites a
-- past order's own record -- the same denormalization pattern already used for
-- designSnapshot/pricingSnapshot on this same table.
--
-- Purely additive -- no existing column changed, no data loss, every new column nullable. Every
-- existing MapleOrderLine row, and every new line until the export script is extended and
-- re-run, keeps all four columns null -- staff see "no supplier on file" rather than a guessed or
-- fabricated value, same "don't fabricate a SKU" rule the Round 6 directive itself states.
--
-- NOT APPLIED to any live database by this commit -- prepared for review/approval only, same
-- convention as every other migration file in this directory. Intended target for approval is the
-- staging project (`mapleimprint-staging`) only; Production access remains paused and must not be
-- touched.

alter table "MapleOrderLine"
  add column if not exists "supplierCode" text null,
  add column if not exists "supplierName" text null,
  add column if not exists "supplierProductReference" text null,
  add column if not exists "supplierSku" text null;

-- Rollback: `alter table "MapleOrderLine" drop column if exists "supplierCode", drop column if
-- exists "supplierName", drop column if exists "supplierProductReference", drop column if exists
-- "supplierSku";` -- additive only, no existing column altered, no data loss for any row other
-- than these four columns' own (currently always-null) values.
