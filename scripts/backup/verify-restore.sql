-- Run against a just-restored database (via the Supabase SQL editor, or `psql --dbname <target>
-- --file scripts/backup/verify-restore.sql`) before trusting it for anything. Read-only.

select 'table row counts' as check, table_name, (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', table_schema, table_name), false, true, '')))[1]::text::int as row_count
from information_schema.tables
where table_schema = 'public'
order by table_name;

select 'function grants' as check, routine_name, grantee, privilege_type
from information_schema.routine_privileges
where routine_schema = 'public'
order by routine_name, grantee;

select 'RLS enabled' as check, relname, relrowsecurity
from pg_class
where relnamespace = 'public'::regnamespace and relkind = 'r'
order by relname;

select 'migration history' as check, version, name
from supabase_migrations.schema_migrations
order by version;

-- Spot-check: no MapleOrder should exist with a NULL reference or a status outside the known set
-- -- a real sign of a partial/corrupted restore, not something the schema alone would catch.
select 'orphan check' as check, count(*) as suspect_orders
from "MapleOrder"
where reference is null or status not in ('PENDING_PAYMENT', 'PAID', 'PAYMENT_FAILED', 'CANCELLED', 'PARTIALLY_REFUNDED', 'REFUNDED');
