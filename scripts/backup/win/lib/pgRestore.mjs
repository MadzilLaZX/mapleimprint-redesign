import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import pg from "pg";
import { parseCopyCsvContent } from "./copyCsv.mjs";

const BATCH_SIZE = 500;

/**
 * Restores a backup produced by pgDump.mjs into TARGET (never assumed to be Production -- the
 * caller is responsible for passing a genuinely isolated target). Schema first, then data with
 * `session_replication_role = replica` active for the whole data-load phase -- the same technique
 * Supabase's own documented restore procedure uses, and the same one already proven correct in
 * this repo's own src/lib/server/backupRestoreDrill.pglite.test.ts (child-before-parent load
 * order, referential integrity correctly re-enforced afterward).
 *
 * Uses batched parameterized INSERT, not `COPY ... FROM STDIN` -- found directly, not assumed:
 * pg-copy-streams' COPY FROM protocol does not work against @electric-sql/pglite-socket (the
 * local disposable-Postgres target this file's own test suite uses), confirmed with the most
 * minimal possible reproduction (a two-row copy into a two-column scratch table) before concluding
 * it wasn't a bug in this file. Whether that's a real Postgres limitation or specific to
 * pglite-socket's own protocol implementation wasn't something worth resolving blind -- INSERT is
 * universally compatible with any real wire-protocol-speaking Postgres (including the actual
 * target this is for), at the cost of being slower than COPY for very large tables, which is an
 * acceptable trade for being able to prove this file correct end-to-end against synthetic data
 * before it ever touches a real connection string.
 */
// The known Production Supabase project reference for this app, checked unconditionally below --
// not an opt-in/configurable parameter, because there is no legitimate call site anywhere in this
// toolchain today that should ever restore INTO Production (the isolated verification path
// always targets a fresh local PGlite instance; a real disaster-recovery restore is its own
// separate, deliberate, never-automatic decision). Defense in depth: this check exists even
// though every current caller already passes a safe target by construction, specifically so a
// future bug in a caller -- or a connection string typo -- can't silently turn this into a
// Production overwrite. Same escape-hatch convention this codebase already uses elsewhere
// (ALLOW_PRODUCTION_DB_WRITES, src/lib/checkout/fulfillOrder.integration.test.ts) for the one
// legitimate case this would ever need to be bypassed.
const KNOWN_PRODUCTION_REF = "ovqkwedpwmuusnijbxro";

export async function runRestore({ connectionString, inDir, schema = "public", ssl = { rejectUnauthorized: true } }) {
  if (connectionString.includes(KNOWN_PRODUCTION_REF) && process.env.ALLOW_PRODUCTION_DB_WRITES !== "i-understand-this-writes-to-production") {
    throw new Error(
      `Refusing: this connection string references the known Production project (${KNOWN_PRODUCTION_REF}). ` +
        `runRestore() must never target Production by accident. If a real disaster-recovery restore into ` +
        `Production is genuinely intended, set ALLOW_PRODUCTION_DB_WRITES=i-understand-this-writes-to-production explicitly.`,
    );
  }
  const client = new pg.Client({ connectionString, ssl });
  await client.connect();
  try {
    const schemaSql = await readFile(path.join(inDir, "schema.sql"), "utf8");
    await client.query(schemaSql);

    const manifest = JSON.parse(await readFile(path.join(inDir, "manifest.json"), "utf8"));
    const dataDir = path.join(inDir, "data");
    const files = await readdir(dataDir);

    await client.query("SET session_replication_role = replica;");
    try {
      for (const table of manifest.tables) {
        const file = files.find((f) => f === `${table}.copy`);
        if (!file) continue; // an empty table produces a zero-row (possibly zero-byte) file; nothing to insert.
        const content = await readFile(path.join(dataDir, file), "utf8");
        if (content.length === 0) continue;
        const rows = parseCopyCsvContent(content);
        if (rows.length === 0) continue;

        const columns = manifest.columns[table];
        const colList = columns.map((c) => `"${c}"`).join(", ");
        for (let i = 0; i < rows.length; i += BATCH_SIZE) {
          const batch = rows.slice(i, i + BATCH_SIZE);
          const valuesSql = [];
          const params = [];
          for (const row of batch) {
            const placeholders = row.map((field) => {
              params.push(field.isNull ? null : field.value);
              return `$${params.length}`;
            });
            valuesSql.push(`(${placeholders.join(", ")})`);
          }
          await client.query(`INSERT INTO "${schema}"."${table}" (${colList}) VALUES ${valuesSql.join(", ")}`, params);
        }
      }
    } finally {
      await client.query("SET session_replication_role = DEFAULT;");
    }

    const verification = {};
    for (const table of manifest.tables) {
      const { rows } = await client.query(`select count(*)::int as c from "${schema}"."${table}"`);
      verification[table] = { expected: manifest.rowCounts[table], actual: rows[0].c, match: rows[0].c === manifest.rowCounts[table] };
    }
    return verification;
  } finally {
    await client.end();
  }
}
