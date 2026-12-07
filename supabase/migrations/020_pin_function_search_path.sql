-- Defense-in-depth hardening, found via a static Supabase-compatibility review (not a demonstrated
-- live exploit): none of this codebase's three payment/fulfillment RPC functions pin `search_path`,
-- and all reference their tables with unqualified names (e.g. "MapleOrder", not
-- public."MapleOrder"). Postgres's own documentation and Supabase's database-function security
-- guidance both recommend pinning search_path on every function that resolves unqualified object
-- names, specifically to prevent a "trojan-horse" attack: an object created in a schema that
-- appears earlier in the function's effective search_path at call time could silently shadow the
-- real table the function's author intended.
--
-- Practical risk today is LOW, not zero: all three functions are SECURITY INVOKER (the Postgres
-- default -- none of them specify SECURITY DEFINER), and EXECUTE is revoked from
-- public/anon/authenticated and granted only to service_role (009, 013, 014, 016, 017's own
-- grant blocks) -- so exploiting this would already require control over the service-role
-- connection's search_path, which this application's own server-side client does not expose to
-- any untrusted input. This migration closes the gap anyway because it costs nothing, carries no
-- behavioral change for any existing caller, and is the standard, Supabase-recommended posture
-- for every database function, not just SECURITY DEFINER ones.
--
-- Uses ALTER FUNCTION, not ALTER/DROP+CREATE on the function bodies themselves -- deliberately
-- does NOT touch 007/012/013/014/016/017's own CREATE FUNCTION statements (some of which may
-- already be applied to real Supabase projects; rewriting migration history that might already be
-- live is exactly the kind of risk this engagement avoids). ALTER FUNCTION ... SET search_path is
-- idempotent -- safe to run against a project regardless of which prior migrations have already
-- been applied, and safe to re-run.
--
-- NOT APPLIED to any live database by this commit -- same convention as every other migration file
-- in this directory, prepared for staging review/approval only. Verified (round 14) against a real
-- disposable local PostgreSQL instance (@electric-sql/pglite) with the full real migration chain
-- (002, 007, 009, 011, 012, 013, 014, 016, 017) applied first -- see
-- fulfillmentTransition.pglite.test.ts and this round's addition for the exact proof.

alter function mark_order_paid_and_sync_attempt(uuid, text, text, jsonb, text) set search_path = public, pg_temp;
alter function claim_square_order_creation(uuid, integer) set search_path = public, pg_temp;
alter function transition_order_fulfillment_status(uuid, text, text, text) set search_path = public, pg_temp;

-- Rollback: `alter function mark_order_paid_and_sync_attempt(uuid, text, text, jsonb, text) reset
-- search_path; alter function claim_square_order_creation(uuid, integer) reset search_path; alter
-- function transition_order_fulfillment_status(uuid, text, text, text) reset search_path;`. Safe
-- at any time -- this migration changes no table data and no function body, only a per-function
-- configuration setting.
