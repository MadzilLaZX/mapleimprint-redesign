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
  await db.exec(`
    do $$
    begin
      if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
      if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
      if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if;
    end $$;
  `);
  for (const filename of migrationFilenames) {
    await db.exec(readMigration(filename));
  }
  return db;
}
