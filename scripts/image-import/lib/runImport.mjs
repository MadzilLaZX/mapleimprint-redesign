import path from "node:path";
import { readdir, readFile, mkdir, writeFile, access } from "node:fs/promises";
import { buildSourceIndex, stemOf } from "./sourceIndex.mjs";
import { validateImage } from "./validateImage.mjs";
import { convertToWebp } from "./convertToWebp.mjs";
import { hashBuffer } from "./dedupe.mjs";
import { readManifest } from "./manifest.mjs";

async function exists(p) {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

/**
 * Processes every file in `sourceDir` against the real catalogue's known-unreliable image URLs,
 * producing WebP files under `outDir`/`supplier`/ and a set of manifest entries to merge in --
 * without ever touching the real imageManifest.json itself (the caller decides whether/how to
 * persist). Safe to call repeatedly against a growing archive: a sourceUrl that already has a
 * manifest entry pointing at a file that still exists is left alone unless `force` is set, so
 * re-running never silently replaces a previously-imported real photo.
 *
 * `existingManifest` defaults to the real imageManifest.json but is injectable so tests can
 * simulate "this sourceUrl was already imported" without ever writing to the real file.
 *
 * `publicDir` defaults to the real public/ directory (what "already on disk" actually means at
 * runtime) but is injectable so tests can simulate "already imported" without touching the real
 * repo's public/ folder.
 *
 * @param {{ sourceDir: string, supplier: string, outDir: string, dryRun?: boolean, force?: boolean, existingManifest?: Record<string, string>, publicDir?: string }} opts
 */
export async function runImport({ sourceDir, supplier, outDir, dryRun = false, force = false, existingManifest, publicDir }) {
  const resolvedPublicDir = publicDir ?? path.join(process.cwd(), "public");
  const index = buildSourceIndex();
  const manifest = existingManifest ?? (await readManifest());
  const files = (await readdir(sourceDir, { withFileTypes: true })).filter((f) => f.isFile()).map((f) => f.name);

  const report = { matched: [], unmatched: [], invalid: [], duplicates: [], skippedExisting: [] };
  const newManifestEntries = {};
  /** @type {Map<string, string>} content-hash -> hosted path already produced THIS run, for in-run dedupe. */
  const hashToHostedPath = new Map();

  const supplierOutDir = path.join(outDir, supplier);
  if (!dryRun) await mkdir(supplierOutDir, { recursive: true });

  for (const filename of files) {
    const stem = stemOf(filename);
    const catalogueMatches = index.get(stem);
    if (!catalogueMatches || catalogueMatches.length === 0) {
      report.unmatched.push(filename);
      continue;
    }

    const buffer = await readFile(path.join(sourceDir, filename));
    const validation = await validateImage(buffer);
    if (!validation.ok) {
      report.invalid.push({ filename, reason: validation.reason });
      continue;
    }

    const hash = hashBuffer(buffer);
    const hostedRelativePath = `/images/products/${supplier}/${stem}.webp`;
    let isDuplicateOfEarlierFile = false;

    if (hashToHostedPath.has(hash)) {
      report.duplicates.push({ filename, duplicateOf: hashToHostedPath.get(hash) });
      isDuplicateOfEarlierFile = true;
    } else {
      hashToHostedPath.set(hash, hostedRelativePath);
    }

    for (const match of catalogueMatches) {
      const alreadyMapped = manifest[match.sourceUrl] ?? newManifestEntries[match.sourceUrl];
      if (alreadyMapped && !force) {
        const hostedAbsolutePath = path.join(resolvedPublicDir, alreadyMapped);
        if (await exists(hostedAbsolutePath)) {
          report.skippedExisting.push({ sourceUrl: match.sourceUrl, hostedPath: alreadyMapped });
          continue;
        }
      }
      newManifestEntries[match.sourceUrl] = hostedRelativePath;
      report.matched.push({ filename, sourceUrl: match.sourceUrl, productSlug: match.productSlug, hostedPath: hostedRelativePath });
    }

    if (!dryRun && !isDuplicateOfEarlierFile) {
      const webp = await convertToWebp(buffer);
      await writeFile(path.join(outDir, supplier, `${stem}.webp`), webp);
    }
  }

  return { report, newManifestEntries };
}
