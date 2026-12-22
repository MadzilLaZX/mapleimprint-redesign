import { readFile, writeFile } from "node:fs/promises";

const MANIFEST_PATH = new URL("../../../src/lib/images/imageManifest.json", import.meta.url);

export async function readManifest() {
  const raw = await readFile(MANIFEST_PATH, "utf8");
  return JSON.parse(raw);
}

/** Merges new entries into the real manifest -- never replaces the whole file, so an import run
 *  against a partial archive can never erase sourceUrl -> hostedUrl mappings a previous run (or a
 *  previous supplier's archive) already wrote. Keeps keys sorted for a stable, reviewable git diff. */
export async function writeManifestMerged(newEntries) {
  const current = await readManifest();
  const merged = { ...current, ...newEntries };
  const sorted = Object.fromEntries(Object.entries(merged).sort(([a], [b]) => a.localeCompare(b)));
  await writeFile(MANIFEST_PATH, JSON.stringify(sorted, null, 2) + "\n", "utf8");
  return sorted;
}

export function manifestPath() {
  return MANIFEST_PATH;
}
