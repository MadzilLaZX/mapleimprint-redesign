-- Durable, cross-instance claim state machine for postage purchase, added to
-- MapleOrderShippingQuote (migration 015, order-id-keyed) rather than a new table -- there is
-- exactly one real purchase decision per order's stored quote, so a few columns on the existing
-- row are the smallest reliable fit, consistent with this engagement's own "prefer the existing
-- domain model" instruction.
--
-- Why this is needed (reviewed critically, not assumed): purchasePostageForOrder
-- (chitChatsPostagePurchase.ts) already checks Chit Chats' OWN authoritative `GET /shipments/{id}`
-- status before every buy attempt -- that is real, durable, cross-instance protection for "was
-- this already purchased" and "is a purchase already being processed," because it reads Chit
-- Chats' own record, not anything local. What it does NOT close is the narrow window where TWO
-- requests both observe a safe-to-buy status (e.g. "pending") before EITHER has called buy --
-- Chit Chats' own documentation is silent on whether a second concurrent buy call for the same
-- shipment is itself safe, and that can never be tested without risking a real double purchase
-- (no sandbox exists). The current same-process lock (postagePurchaseInFlight,
-- chitChatsPostagePurchase.ts) closes the realistic single-instance version of that race but
-- cannot close a genuinely cross-instance one. This migration adds a durable, Postgres-level
-- claim so two requests on two different Vercel instances can never both win the right to call
-- buy for the same order, closing the gap the GET-status check alone cannot.
--
-- States (deliberately not the literal READY/PURCHASE_IN_PROGRESS/PURCHASED/
-- RECONCILIATION_REQUIRED/FAILED_BEFORE_REQUEST list from this round's directive -- adapted to
-- what this table actually needs):
--   - null (no row, or column null): no purchase ever attempted -- "ready," same convention as
--     MapleOrder.fulfillmentStatus using null for "not started" rather than a magic string.
--   - 'PURCHASE_IN_PROGRESS': claimed, a buy call is in flight or was left mid-flight by a crash
--     (distinguished from a live claim only by whether the lease has expired).
--   - 'PURCHASED': terminal, confirmed success.
--   - 'RECONCILIATION_REQUIRED': the buy call's outcome was ambiguous (timeout/network failure/
--     unparseable 2xx) -- NEVER auto-resolved. Moving out of this state requires an explicit
--     resolution step that consults Chit Chats' real GET-status first (see
--     chitChatsPostagePurchaseClaim.ts's resolveReconciliation) -- this migration does not by
--     itself decide what that resolution should be, only that automatic retry is blocked until it
--     happens.
-- A definite, known-not-attempted failure (gate disabled, bad postage_type, auth error) does NOT
-- get its own persisted state -- the claim is simply released back to null, since nothing was
-- risked and an immediate retry is always safe. ("FAILED_BEFORE_REQUEST" as a column value would
-- add a distinction with no different behavior from null, which is not worth the complexity.)
--
-- NOT APPLIED to any live database by this commit -- same convention as every other migration
-- file in this directory, prepared for staging review/approval only. The application code that
-- would use these columns (chitChatsPostagePurchaseClaim.ts) is fully implemented and
-- unit-tested against a fake client this round, but deliberately NOT wired into
-- purchasePostageForOrder -- doing so before this migration is applied to staging would reference
-- columns that don't exist yet and break the admin postage-purchase route (today's honest
-- "not available yet" 503) the instant it deployed. Moot in practice today regardless: the real
-- buy adapter stays behind CHIT_CHATS_POSTAGE_PURCHASE_ENABLED, which remains disabled -- this is
-- a prepared fix for BEFORE that gate is ever turned on, not an urgent live gap.

alter table "MapleOrderShippingQuote"
  add column if not exists "postagePurchaseState" text null
    check ("postagePurchaseState" in ('PURCHASE_IN_PROGRESS', 'PURCHASED', 'RECONCILIATION_REQUIRED')),
  add column if not exists "postagePurchaseClaimedAt" timestamptz null,
  add column if not exists "postagePurchaseClaimToken" text null,
  -- When the purchase was actually confirmed -- distinct from postagePurchaseClaimedAt (when an
  -- attempt started claiming), for staff-facing display/audit.
  add column if not exists "postagePurchasedAt" timestamptz null,
  -- When a purchase attempt was flagged ambiguous -- lets staff/ops see how long an order has
  -- been stuck in RECONCILIATION_REQUIRED, since that state is never auto-resolved.
  add column if not exists "postagePurchaseFlaggedAt" timestamptz null;

-- No new function, no new grants -- same posture as 018: plain conditional UPDATE...RETURNING
-- statements via the existing service-role client, RLS already deny-all/service-role-only on
-- this table (015's own posture, matching every other MapleOrder*-prefixed table).

-- Rollback: `alter table "MapleOrderShippingQuote" drop column if exists "postagePurchaseState",
-- drop column if exists "postagePurchaseClaimedAt", drop column if exists
-- "postagePurchaseClaimToken", drop column if exists "postagePurchasedAt", drop column if exists
-- "postagePurchaseFlaggedAt";`. Safe at any time while chitChatsPostagePurchaseClaim.ts remains
-- unwired (per this file's header, it is this round) -- no application code reads these columns
-- yet. No data loss: the existing quote columns (carrier/service/originalQuotedCents/
-- chitChatsShipmentId/destinationAddress/quotedAt) are untouched either way.
