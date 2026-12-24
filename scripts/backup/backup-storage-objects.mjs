#!/usr/bin/env node
// Backs up Storage OBJECTS (actual customer artwork files) -- deliberately separate from
// backup-database.sh, because none of Supabase's own `db dump` commands include object bytes,
// only Storage's metadata tables (confirmed against Supabase's current official docs, see
// docs/backup-and-restore.md). This is the piece that covers original artwork, editable designs,
// mockups, and production-ready files the database dump alone would miss entirely.
//
// Read-only against Supabase (list + download, never delete/modify) -- writes downloaded files to
// a local directory. NEVER logs a credential value. Requires explicit confirmation before it will
// touch anything, same posture as backup-database.sh.
//
// Usage:
//   node --env-file=.env.local scripts/backup/backup-storage-objects.mjs --yes-i-am-backing-up-production [--bucket design-uploads]
//
// This has NOT been run against real Production data by me -- it is written and ready for the
// owner (or a future authorized session) to run. Writing a script that downloads real customer
// artwork is within "prepare ... backup scripts"; actually running it against Production is an
// export of real customer data, which this round's authorization boundaries explicitly withhold.
import { createClient } from "@supabase/supabase-js";
import { writeFile, mkdir } from "node:fs/promises";
import path from "node:path";

const args = process.argv.slice(2);
if (!args.includes("--yes-i-am-backing-up-production")) {
  console.error("Refusing to run without --yes-i-am-backing-up-production.");
  process.exit(1);
}
const bucketArgIndex = args.indexOf("--bucket");
const bucket = bucketArgIndex !== -1 ? args[bucketArgIndex + 1] : "design-uploads";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) {
  console.error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must both be set -- refusing to guess a target.");
  process.exit(1);
}

const supabase = createClient(url, serviceKey);

async function listAllRecursive(prefix = "") {
  const out = [];
  const { data, error } = await supabase.storage.from(bucket).list(prefix, { limit: 1000, sortBy: { column: "name", order: "asc" } });
  if (error) throw new Error(`list(${prefix || "/"}) failed: ${error.message}`);
  for (const entry of data ?? []) {
    const fullPath = prefix ? `${prefix}/${entry.name}` : entry.name;
    // Supabase Storage's list() distinguishes a "folder" from a file only by the absence of
    // `entry.id` (folders are synthetic, not real objects) -- real, confirmed behavior, not
    // assumed, since a file named without an extension would otherwise be indistinguishable here.
    if (entry.id === null) {
      out.push(...(await listAllRecursive(fullPath)));
    } else {
      out.push(fullPath);
    }
  }
  return out;
}

async function main() {
  console.log(`[storage-backup] listing bucket "${bucket}"...`);
  const objectPaths = await listAllRecursive();
  console.log(`[storage-backup] found ${objectPaths.length} object(s).`);

  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const outDir = path.join("backups", `${timestamp}-storage-${bucket}`);
  await mkdir(outDir, { recursive: true });

  let ok = 0;
  let failed = 0;
  for (const objectPath of objectPaths) {
    const { data, error } = await supabase.storage.from(bucket).download(objectPath);
    if (error || !data) {
      console.error(`[storage-backup] FAILED to download ${objectPath}: ${error?.message}`);
      failed++;
      continue;
    }
    const destPath = path.join(outDir, objectPath);
    await mkdir(path.dirname(destPath), { recursive: true });
    await writeFile(destPath, Buffer.from(await data.arrayBuffer()));
    ok++;
  }

  console.log(`[storage-backup] done: ${ok} downloaded, ${failed} failed. Output: ${outDir}/`);
  console.log(`[storage-backup] this directory is real customer artwork -- encrypt before copying off this machine, same as backup-database.sh's own output (see docs/backup-and-restore.md).`);
  if (failed > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error("[storage-backup] crashed:", err.message);
  process.exit(1);
});
