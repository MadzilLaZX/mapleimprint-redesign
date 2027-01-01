import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";

// Real, disposable local PostgreSQL for migration/concurrency testing -- NOT a mock, NOT an
// in-memory fake of Postgres semantics: @electric-sql/pglite is actual PostgreSQL (confirmed this
// round via `select version()` -> "PostgreSQL 19.0 (PGlite 0.6.1)...") compiled to WASM and run
// fully in-process, with real MVCC, real row-level locking (confirmed via a direct concurrent
// `SELECT ... FOR UPDATE` test: a second transaction genuinely blocked until the first committed,
// not merely appeared to), and real constraint/grant enforcement. No Docker, no system Postgres
// install, and no network access are required -- this exists specifically because this
// engagement's repeated conclusion that "no local disposable Postgres is available" (checked via
// `docker`/`psql`/`pg_ctl` on PATH, several rounds in a row) was checking for the wrong thing: a
// real embeddable Postgres doesn't need any of those.
//
// Applies the ACTUAL migration files from supabase/migrations/ (read from disk, not retyped/
// reconstructed SQL) so a passing test here is evidence about the real migration SQL, not an
// approximation of it. Supabase-specific roles (anon/authenticated/service_role) don't exist in a
// fresh Postgres instance -- created here as plain roles so each migration's own
// revoke/grant...to service_role statements execute exactly as written, unmodified.
//
// What this DOES verify, genuinely: the migration SQL parses and applies against real Postgres;
// idempotent re-application; real row-lock/CAS concurrency behavior for the functions and
// conditional UPDATE patterns this engagement's dormant modules depend on. What this does NOT
// verify: Supabase-specific behavior this engine doesn't implement (PostgREST, realtime, the
// actual RLS policy semantics as enforced through Supabase's API layer rather than a raw SQL
// connection, Supabase's exact Postgres version/extensions). Evidence from this harness is
// labeled REAL-DB-DIRECT (local disposable instance) in this engagement's evidence taxonomy --
// genuinely stronger than LOCAL-MOCKED, but still explicitly NOT staging or Production.

const MIGRATIONS_DIR = fileURLToPath(new URL("../../../supabase/migrations/", import.meta.url));

function readMigration(filename: string): string {
  return readFileSync(`${MIGRATIONS_DIR}${filename}`, "utf8");
}

/** Boots a fresh, empty, real Postgres instance and applies exactly the given migration files, in
 *  the given order, reading each one's real contents from disk. Throws (does not swallow) on any
 *  SQL error -- a migration that fails to apply here is a real finding, not something to work
 *  around. */
export async function createMigratedTestDb(migrationFilenames: string[]): Promise<PGlite> {
  const db = new PGlite();
  // Supabase's standard roles don't exist in a fresh instance -- created so each migration's own
  // `revoke ... from anon/authenticated` / `grant ... to service_role` statements run unmodified,
  // exactly as they would against the real target project (which already has these roles).
  //
  // service_role gets BYPASSRLS -- this matches Supabase's real, documented setup (the service-role
  // key is meant to bypass Row Level Security entirely) and was missing here until Round 7's
  // systematic grant audit: a test that does `set role service_role` and then queries an RLS-enabled
  // table (e.g. RateLimitBucket, which has `enable row level security` with no policy granting this
  // role anything) would otherwise get a false "new row violates row-level security policy" failure
  // that has nothing to do with the table-level GRANT/REVOKE this harness exists to verify.
  await db.exec(`
    do $$
    begin
      if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
      if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
      if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role bypassrls; end if;
    end $$;
  `);
  for (const filename of migrationFilenames) {
    await db.exec(readMigration(filename));
  }
  return db;
}

const BASELINE_SQL = fileURLToPath(new URL("./fixtures/productionBaselineThroughMigration008.sql", import.meta.url));
// NOTE: Supabase's own migration history for Production lists an applied migration named
// "004b_design_object_asset_id" between "005_design_export" and "006_preview_export" -- but no
// such file exists anywhere in supabase/migrations/ today (confirmed via a fresh directory
// listing, 2026-12-22). Its real effect (DesignObject.assetId -> Asset(id)) is already baked into
// the baseline fixture above (queried live from Production's current columns), so it isn't missing
// from this rehearsal -- but the file's disappearance from the repo is a genuine discrepancy
// flagged in docs/migration-execution-plan.md, not silently worked around here.
const MIGRATIONS_001_TO_008 = [
  "001_design_freeze.sql",
  "002_maple_orders.sql",
  "003_quote_requests.sql",
  "004_assets.sql",
  "005_design_export.sql",
  "006_preview_export.sql",
  "007_mark_order_paid_atomic.sql",
  "008_supplier_product_weight.sql",
];

/** Boots a fresh instance, loads the hand-reconstructed pre-001 baseline (the tables Production
 *  already has that no repo migration file creates -- see fixtures/productionBaselineThroughMigration008.sql's
 *  own header for exactly what's included/excluded and why), then replays the real 001-008
 *  migration files on top. Represents "Production's exact current state" as closely as this
 *  sandbox can reproduce it -- the one documented gap is 027's `rls_auto_enable()`, a genuine
 *  Supabase-platform function this engine doesn't have (see docs/migration-execution-plan.md). */
export async function createProductionBaselineDb(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(`
    do $$
    begin
      if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
      if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
      if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role bypassrls; end if;
    end $$;
  `);
  await db.exec(readFileSync(BASELINE_SQL, "utf8"));
  for (const filename of MIGRATIONS_001_TO_008) {
    await db.exec(readMigration(filename));
  }
  return db;
}

/** Applies one additional migration file (009+) to an already-baselined db, by exact filename --
 *  thin wrapper kept separate from createMigratedTestDb so Phase 2's one-at-a-time rehearsal can
 *  checkpoint and verify between every single migration, not just at the end of a whole batch. */
export async function applyMigration(db: PGlite, filename: string): Promise<void> {
  await db.exec(readMigration(filename));
}
