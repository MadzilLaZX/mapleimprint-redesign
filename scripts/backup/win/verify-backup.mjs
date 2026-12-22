// Isolated restoration test for a real backup produced by run-backup.mjs -- restores it into a
// fresh, disposable, local Postgres (@electric-sql/pglite, the same real embedded Postgres engine
// already used by this repo's own test suite) and verifies every table's row count matches the
// manifest. "Isolated" here means genuinely isolated: a brand-new in-process database that never
// existed before this script ran and is discarded the moment it exits -- not a copy inside
// Production, and not Production itself. Confirmed via test-backup-pipeline.mjs that the
// restore mechanism itself (schema DDL replay, NULL/empty-string/unicode/embedded-newline
// handling, FK integrity, function/RLS re-creation) is correct before this is ever pointed at a
// real backup.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { runRestore } from "./lib/pgRestore.mjs";

const backupDir = process.argv[2];
if (!backupDir) {
  console.error("Usage: node verify-backup.mjs <path-to-backup-directory>");
  process.exit(1);
}

const PORT = 55555 + Math.floor(Math.random() * 1000); // avoid colliding with a concurrent run

async function main() {
  const manifest = JSON.parse(await readFile(path.join(backupDir, "manifest.json"), "utf8"));
  console.log(`[verify] backup created ${manifest.createdAtUtc}, ${manifest.tables.length} tables.`);

  const db = new PGlite();
  const server = new PGLiteSocketServer({ db, port: PORT, host: "127.0.0.1" });
  await server.start();
  console.log(`[verify] isolated local Postgres started (PGlite, ephemeral, in-process -- not Production, not a copy inside Production).`);

  try {
    const verification = await runRestore({
      connectionString: `postgres://postgres@127.0.0.1:${PORT}/postgres`,
      inDir: backupDir,
      ssl: false,
    });

    let allMatch = true;
    for (const [table, v] of Object.entries(verification)) {
      const status = v.match ? "OK  " : "FAIL";
      if (!v.match) allMatch = false;
      console.log(`  ${status} ${table.padEnd(32)} expected=${v.expected} actual=${v.actual}`);
    }

    if (!allMatch) {
      console.error("\n[verify] FAILED -- at least one table's restored row count did not match the backup manifest.");
      process.exitCode = 1;
      return;
    }
    console.log("\n[verify] PASSED -- every table restored with the exact expected row count into a genuinely isolated local Postgres.");
  } finally {
    await server.stop();
  }
}

main().catch((err) => {
  console.error("[verify] crashed:", err);
  process.exitCode = 1;
});
