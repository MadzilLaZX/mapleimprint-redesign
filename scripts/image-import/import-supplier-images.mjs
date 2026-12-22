#!/usr/bin/env node
// Supplier image import CLI -- see scripts/image-import/README.md.
//
// Usage:
//   node scripts/image-import/import-supplier-images.mjs --supplier sanmar --source <extracted-dir> [--dry-run] [--force]
//
// Deliberately takes an already-extracted directory, not a .zip -- this machine has no system-wide
// unzip dependency we can assume (see scripts/backup/win/README.md's own no-Docker, no-admin-
// install constraint), and Windows' own Explorer "Extract All" or `tar -xf archive.zip` (built into
// Windows 10+) both already do this reliably without adding a new dependency here.
import path from "node:path";
import { writeFile } from "node:fs/promises";
import { runImport } from "./lib/runImport.mjs";
import { writeManifestMerged } from "./lib/manifest.mjs";

function parseArgs(argv) {
  const args = { dryRun: false, force: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--source") args.source = argv[++i];
    else if (a === "--supplier") args.supplier = argv[++i];
    else if (a === "--dry-run") args.dryRun = true;
    else if (a === "--force") args.force = true;
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.source || !args.supplier) {
    console.error("Usage: node import-supplier-images.mjs --supplier <sanmar|ss-activewear|...> --source <extracted-dir> [--dry-run] [--force]");
    process.exit(1);
  }

  const outDir = path.join(process.cwd(), "public", "images", "products");
  const { report, newManifestEntries } = await runImport({
    sourceDir: args.source,
    supplier: args.supplier,
    outDir,
    dryRun: args.dryRun,
    force: args.force,
  });

  console.log(`Matched:          ${report.matched.length}`);
  console.log(`Unmatched:        ${report.unmatched.length}`);
  console.log(`Invalid:          ${report.invalid.length}`);
  console.log(`Duplicates:       ${report.duplicates.length} (same bytes as another matched file this run)`);
  console.log(`Already imported: ${report.skippedExisting.length} (left untouched -- pass --force to replace)`);

  const reportPath = path.join(process.cwd(), "scripts", "image-import", `failed-product-report.${args.supplier}.json`);
  await writeFile(reportPath, JSON.stringify({ unmatched: report.unmatched, invalid: report.invalid }, null, 2) + "\n", "utf8");
  console.log(`\nUnmatched/invalid file report written to ${reportPath}`);

  if (args.dryRun) {
    console.log("\n--dry-run: no files written, imageManifest.json NOT updated.");
    return;
  }

  if (Object.keys(newManifestEntries).length > 0) {
    await writeManifestMerged(newManifestEntries);
    console.log(`\nimageManifest.json updated with ${Object.keys(newManifestEntries).length} new entr${Object.keys(newManifestEntries).length === 1 ? "y" : "ies"}.`);
  } else {
    console.log("\nNo new manifest entries -- nothing to merge.");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
