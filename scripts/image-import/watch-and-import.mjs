#!/usr/bin/env node
// Lowest-friction manual workflow (Phase 2, 2026-12-23 directive): drop an authorized, already-
// extracted supplier image folder into scripts/image-import/incoming/<any-name>/ and run this
// script. It is a thin wrapper around the same runImport() the CLI (import-supplier-images.mjs)
// already uses -- no new matching/validation logic here, just removing the need to remember the
// exact --supplier/--source flags for "whatever's sitting in this folder right now."
//
// Usage:
//   node scripts/image-import/watch-and-import.mjs           # dry-run every incoming folder
//   node scripts/image-import/watch-and-import.mjs --import   # actually import after the preview
import path from "node:path";
import { readdir } from "node:fs/promises";
import { runImport } from "./lib/runImport.mjs";
import { writeManifestMerged } from "./lib/manifest.mjs";

const INCOMING_DIR = path.join(process.cwd(), "scripts", "image-import", "incoming");
const OUT_DIR = path.join(process.cwd(), "public", "images", "products");

async function main() {
  const reallyImport = process.argv.includes("--import");

  let supplierFolders;
  try {
    supplierFolders = (await readdir(INCOMING_DIR, { withFileTypes: true })).filter((f) => f.isDirectory());
  } catch {
    console.log(`No ${INCOMING_DIR} folder found.`);
    console.log("Create it and place an extracted supplier image archive in a subfolder, e.g.:");
    console.log("  scripts/image-import/incoming/ss-activewear/*.jpg");
    return;
  }

  if (supplierFolders.length === 0) {
    console.log(`${INCOMING_DIR} exists but is empty -- nothing to process.`);
    return;
  }

  for (const dirent of supplierFolders) {
    const supplier = dirent.name;
    const sourceDir = path.join(INCOMING_DIR, supplier);
    console.log(`\n=== ${supplier} (${sourceDir}) ===`);

    const { report, newManifestEntries } = await runImport({
      sourceDir,
      supplier,
      outDir: OUT_DIR,
      dryRun: !reallyImport,
    });

    console.log(`  matched:          ${report.matched.length}`);
    console.log(`  unmatched:        ${report.unmatched.length}`);
    console.log(`  invalid:          ${report.invalid.length}`);
    console.log(`  duplicates:       ${report.duplicates.length}`);
    console.log(`  already imported: ${report.skippedExisting.length}`);

    if (!reallyImport) {
      console.log(`  (dry run -- re-run with --import to actually write files and update the manifest)`);
      continue;
    }

    if (Object.keys(newManifestEntries).length > 0) {
      await writeManifestMerged(newManifestEntries);
      console.log(`  imageManifest.json updated with ${Object.keys(newManifestEntries).length} new entries.`);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
