// Proves the dump/restore pipeline (pgDump.mjs/pgRestore.mjs) against a REAL, disposable, local
// Postgres (PGlite via its socket adapter -- a genuine wire-protocol server, not a mock), using
// entirely synthetic data -- no real Production connection, no Docker, no system-installed
// PostgreSQL. This is the "test using synthetic data first" step the backup workflow requires
// before ever touching a real connection string.
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { runBackup } from "./lib/pgDump.mjs";
import { runRestore } from "./lib/pgRestore.mjs";

const SOURCE_PORT = 55432;
const TARGET_PORT = 55433;

async function startServer(port) {
  const db = new PGlite();
  const server = new PGLiteSocketServer({ db, port, host: "127.0.0.1" });
  await server.start();
  // Standing in for Supabase's always-present platform roles (anon/authenticated/service_role) --
  // real Production always has these; restoring INTO an already-existing Supabase project means
  // they already exist there too, same as every other pglite-based test harness in this repo
  // creates them before applying real migrations.
  await db.exec(`create role "svc_role"; create role "anon_role";`);
  return { db, server, connectionString: `postgres://postgres@127.0.0.1:${port}/postgres` };
}

async function main() {
  console.log("[test] starting two disposable local Postgres instances (source + target)...");
  const source = await startServer(SOURCE_PORT);
  const target = await startServer(TARGET_PORT);

  try {
    console.log("[test] loading synthetic schema + data into source...");
    await source.db.exec(`
      create table "Widget" (
        id uuid primary key default gen_random_uuid(),
        name text not null,
        notes text null,
        "createdAt" timestamptz not null default now()
      );
      create table "WidgetPart" (
        id uuid primary key default gen_random_uuid(),
        "widgetId" uuid not null references "Widget"(id) on delete cascade,
        label text not null
      );
      create function widget_count() returns bigint language sql as $$ select count(*) from "Widget"; $$;
      revoke all on function widget_count() from public;
      revoke all on function widget_count() from "anon_role";
      grant execute on function widget_count() to "svc_role";
      alter table "Widget" enable row level security;
      create policy "deny_all_widget" on "Widget" for select to public using (false);

      insert into "Widget" (name, notes) values
        ('Synthetic Widget A', 'has notes'),
        ('Synthetic Widget B', null),
        ('Synthetic Widget C', 'unicode test: café, 日本語, emoji 🎉'),
        ('Synthetic Widget D', E'a multi-line note\nwith a real embedded newline\nand a trailing comma, too'),
        ('Synthetic Widget E', '');
    `);
    const { rows: widgetIds } = await source.db.query(`select id from "Widget" order by name`);
    await source.db.query(
      `insert into "WidgetPart" ("widgetId", label) values ($1, 'Part 1'), ($1, 'Part 2'), ($2, 'Part 1')`,
      [widgetIds[0].id, widgetIds[1].id],
    );

    const tmpDir = await mkdtemp(path.join(os.tmpdir(), "mi-backup-test-"));
    const dumpDir = path.join(tmpDir, "dump");

    console.log("[test] running runBackup() against the source instance...");
    const manifest = await runBackup({ connectionString: source.connectionString, outDir: dumpDir, ssl: false });
    console.log("[test] manifest:", JSON.stringify(manifest.rowCounts), "migrations:", manifest.migrations);
    if (manifest.rowCounts.Widget !== 5) throw new Error(`expected 5 Widget rows in manifest, got ${manifest.rowCounts.Widget}`);
    if (manifest.rowCounts.WidgetPart !== 3) throw new Error(`expected 3 WidgetPart rows in manifest, got ${manifest.rowCounts.WidgetPart}`);

    console.log("[test] running runRestore() against a SEPARATE, fresh target instance...");
    const verification = await runRestore({ connectionString: target.connectionString, inDir: dumpDir, ssl: false });
    console.log("[test] restore verification:", JSON.stringify(verification));
    for (const [table, v] of Object.entries(verification)) {
      if (!v.match) throw new Error(`row count mismatch for ${table}: expected ${v.expected}, got ${v.actual}`);
    }

    console.log("[test] spot-checking restored content (names, null handling, unicode, FK integrity)...");
    const { rows: restoredWidgets } = await target.db.query(`select name, notes from "Widget" order by name`);
    if (restoredWidgets[0].name !== "Synthetic Widget A" || restoredWidgets[0].notes !== "has notes") throw new Error("row A content mismatch");
    if (restoredWidgets[1].notes !== null) throw new Error("expected NULL notes to survive as NULL, not a string");
    if (!restoredWidgets[2].notes.includes("café") || !restoredWidgets[2].notes.includes("🎉")) throw new Error("unicode content corrupted");
    const widgetD = restoredWidgets.find((w) => w.name === "Synthetic Widget D");
    if (!widgetD?.notes?.includes("\n")) throw new Error("embedded newline inside a quoted field did not survive -- likely misparsed as a row break");
    if (widgetD.notes.split("\n").length !== 3) throw new Error(`expected 3 lines in Widget D's note, got ${widgetD.notes.split("\n").length}`);
    const widgetE = restoredWidgets.find((w) => w.name === "Synthetic Widget E");
    if (widgetE?.notes !== "") throw new Error(`expected Widget E's notes to be an empty STRING (quoted empty field), not null or another value -- got ${JSON.stringify(widgetE?.notes)}`);

    const { rows: fkCheck } = await target.db.query(
      `select count(*)::int as c from "WidgetPart" wp join "Widget" w on w.id = wp."widgetId"`,
    );
    if (fkCheck[0].c !== 3) throw new Error("foreign key relationships did not survive restore correctly");

    const { rows: fnCheck } = await target.db.query(`select widget_count() as c`);
    if (Number(fnCheck[0].c) !== 5) throw new Error("restored function did not compute the correct result -- schema.sql's function DDL may be broken");

    const { rows: rlsCheck } = await target.db.query(
      `select relrowsecurity from pg_class where relname = 'Widget'`,
    );
    if (rlsCheck[0].relrowsecurity !== true) throw new Error("RLS was not re-enabled on the restored table");

    console.log("[test] verifying function grants survived restore correctly (not reverted to default-public)...");
    const { rows: grantCheck } = await target.db.query(
      `select grantee from information_schema.routine_privileges where routine_name = 'widget_count' and grantee <> 'postgres' order by grantee`,
    );
    const grantees = grantCheck.map((r) => r.grantee).sort();
    if (JSON.stringify(grantees) !== JSON.stringify(["svc_role"])) {
      throw new Error(`expected widget_count() to be executable by svc_role ONLY after restore, got: ${JSON.stringify(grantees)} -- a restore that silently re-opens this to PUBLIC/anon would reintroduce a real, previously-fixed permission gap`);
    }

    await rm(tmpDir, { recursive: true, force: true });
    console.log("\n[test] ALL CHECKS PASSED -- dump/restore pipeline proven against synthetic data, zero real connections used.");
  } finally {
    await source.server.stop();
    await target.server.stop();
  }
}

main().catch((err) => {
  console.error("[test] FAILED:", err);
  process.exitCode = 1;
});
