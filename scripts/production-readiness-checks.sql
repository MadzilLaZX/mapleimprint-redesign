-- Production/staging schema readiness checks -- 100% read-only (SELECT only, zero DDL/DML).
-- Paste into the Supabase SQL editor for whichever project you have authorized access to.
-- Safe to run against Production once access is granted (docs/production-migration-and-
-- launch-plan.md section 9) -- nothing here writes, locks, or mutates anything.
--
-- Companion to docs/production-migration-and-launch-plan.md section 1-2. Run this BEFORE applying
-- any migration, to see the database's actual current state rather than trusting the repo-evidence
-- reconstruction in that doc. Then re-run it AFTER applying migrations 001-016 to confirm the
-- expected end state was reached.

-- ============================================================================
-- 1. Migration presence matrix -- which of 001-016's new tables/columns/functions already exist
-- ============================================================================
select
  'table: MapleOrder' as artifact, (to_regclass('"MapleOrder"') is not null) as exists_, '002' as migration
union all select 'table: MapleOrderLine', (to_regclass('"MapleOrderLine"') is not null), '002'
union all select 'table: PaymentAttempt', (to_regclass('"PaymentAttempt"') is not null), '002'
union all select 'table: ProcessedWebhookEvent', (to_regclass('"ProcessedWebhookEvent"') is not null), '002'
union all select 'table: QuoteRequest', (to_regclass('"QuoteRequest"') is not null), '003'
union all select 'table: QuoteRequestLine', (to_regclass('"QuoteRequestLine"') is not null), '003'
union all select 'table: Asset', (to_regclass('"Asset"') is not null), '004'
union all select 'table: ChitChatsShippingQuote', (to_regclass('"ChitChatsShippingQuote"') is not null), '010'
union all select 'table: MapleOrderFulfillmentEvent', (to_regclass('"MapleOrderFulfillmentEvent"') is not null), '014'
union all select 'table: MapleOrderShippingQuote', (to_regclass('"MapleOrderShippingQuote"') is not null), '015'
union all select 'column: MapleOrder.checkoutAttemptId',
  (exists (select 1 from information_schema.columns where table_name = 'MapleOrder' and column_name = 'checkoutAttemptId')), '011'
union all select 'column: MapleOrder.fulfillmentStatus',
  (exists (select 1 from information_schema.columns where table_name = 'MapleOrder' and column_name = 'fulfillmentStatus')), '014'
union all select 'column: MapleOrder.squareOrderCreationClaimedAt',
  (exists (select 1 from information_schema.columns where table_name = 'MapleOrder' and column_name = 'squareOrderCreationClaimedAt')), '016'
union all select 'column: DesignProject.frozenAt',
  (exists (select 1 from information_schema.columns where table_name = 'DesignProject' and column_name = 'frozenAt')), '001'
union all select 'column: SupplierProduct.unitWeightLb',
  (exists (select 1 from information_schema.columns where table_name = 'SupplierProduct' and column_name = 'unitWeightLb')), '008 (catalogue-engine domain, separate from the main sequence)'
order by migration, artifact;

-- ============================================================================
-- 2. Payment/fulfillment function signatures and grants -- confirm correct version + lockdown
-- ============================================================================
select p.oid::regprocedure as signature
from pg_proc p
where p.proname in ('mark_order_paid_and_sync_attempt', 'transition_order_fulfillment_status', 'claim_square_order_creation')
order by p.proname;
-- Expect exactly:
--   mark_order_paid_and_sync_attempt(uuid,text,text,jsonb,text)   -- 5-param (013+); NOT the old 4-param (007/009) version
--   transition_order_fulfillment_status(uuid,text,text,text)     -- 014
--   claim_square_order_creation(uuid,integer)                    -- 016

select routine_name, grantee, privilege_type
from information_schema.routine_privileges
where routine_name in ('mark_order_paid_and_sync_attempt', 'transition_order_fulfillment_status', 'claim_square_order_creation')
order by routine_name, grantee;
-- Expect ONLY the table owner and service_role with EXECUTE on each -- never anon/authenticated.
-- If any row shows grantee = 'anon' or 'authenticated', that function is unsafely exposed.

-- ============================================================================
-- 3. RLS posture -- every payment/order/quote/shipping-quote table must have RLS enabled
-- ============================================================================
select relname as table_name, relrowsecurity as rls_enabled
from pg_class
where relname in (
  'MapleOrder', 'MapleOrderLine', 'PaymentAttempt', 'ProcessedWebhookEvent',
  'QuoteRequest', 'QuoteRequestLine', 'Asset',
  'ChitChatsShippingQuote', 'MapleOrderFulfillmentEvent', 'MapleOrderShippingQuote'
)
order by relname;
-- Expect rls_enabled = true for every row. A false here means a table that should be deny-all
-- is actually readable/writable by anon/authenticated via PostgREST.

-- Confirm no permissive anon/authenticated policy exists on the deny-all tables (should return 0 rows)
select schemaname, tablename, policyname, roles
from pg_policies
where tablename in (
  'MapleOrder', 'MapleOrderLine', 'PaymentAttempt', 'ProcessedWebhookEvent',
  'ChitChatsShippingQuote', 'MapleOrderFulfillmentEvent', 'MapleOrderShippingQuote'
);
-- Expect ZERO rows -- these ten tables should have no policies at all (deny-all is enforced by
-- RLS-enabled-with-no-policies, not by a permissive policy that happens to be narrow).

-- ============================================================================
-- 4. Storage bucket posture -- design-uploads must be private with no anon SELECT policy
-- ============================================================================
select id, name, public from storage.buckets where id = 'design-uploads';
-- Expect public = false.

select policyname, roles, cmd
from pg_policies
where schemaname = 'storage' and tablename = 'objects'
order by policyname;
-- Manually confirm: no policy here grants 'anon' role a SELECT ("cmd" = 'SELECT') on this bucket's
-- objects. An INSERT/UPDATE policy scoped to the uploader's own session folder is expected and
-- correct (see docs/private-bucket-cutover.md) -- only an anon SELECT/listing policy is the concern.

-- ============================================================================
-- 5. Real-data sanity (counts only -- confirms nothing was accidentally run against an empty/
--    wrong database, without reading any actual customer PII)
-- ============================================================================
select
  (select count(*) from "MapleOrder") as maple_order_count,
  (select count(*) from "QuoteRequest") as quote_request_count,
  (select count(*) from "Asset") as asset_count;
-- On Production, expect non-zero counts (real historical orders/quotes/assets exist). On a fresh
-- staging project, zero is expected and correct.
