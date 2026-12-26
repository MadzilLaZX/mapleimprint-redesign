# Supplier image import pipeline

Imports an **authorized** supplier image archive (already extracted to a local directory),
matches each file to the real catalogue by filename, converts to WebP, and writes
`src/lib/images/imageManifest.json` entries that `resolveHostedImage()` picks up automatically —
no other code change is needed anywhere in the app once the manifest has a real entry.

**Status as of 2026-12-23: fully built and tested end-to-end with synthetic fixtures. Never run
against a real supplier archive** — that requires supplier authorization first (see
`catalogue-engine/OUTREACH_DRAFTS.md` and `docs/supplier-image-resources-2026-12-23.md`).

## Quick start (once you have an authorized archive extracted to a folder)

```bash
# Preview what would happen -- writes nothing, changes nothing
node scripts/image-import/import-supplier-images.mjs --supplier ss-activewear --source ./incoming/ss-images --dry-run

# Actually import
node scripts/image-import/import-supplier-images.mjs --supplier ss-activewear --source ./incoming/ss-images
```

`--supplier` is just a label (used for the output subfolder and report filename) — use `sanmar`,
`ss-activewear`, or whatever matches your source. `--force` re-imports a sourceUrl even if it
already has a manifest entry pointing at a file that still exists (normally skipped, to make
re-runs safe).

## Watch-folder workflow (new, this round)

For the simplest possible manual process: drop extracted supplier image folders into
`scripts/image-import/incoming/<supplier-name>/` and run:

```bash
node scripts/image-import/watch-and-import.mjs
```

This scans every subfolder of `incoming/`, dry-runs each one first (prints the match/unmatched/
invalid counts), and only imports for real if you confirm. It's a thin wrapper around the same
`runImport()` used by the CLI above — no new matching/validation logic, just a lower-friction way
to process "whatever's sitting in this folder right now" without remembering the exact flags.
`incoming/` is gitignored — never commit a supplier's raw archive to this repo.

## How matching works

See `lib/sourceIndex.mjs`'s own header comment: every product image URL currently pointing at a
known-unreliable host (`isKnownUnreliableImageHost()`) is indexed by its filename stem (e.g.
`102738_f_fm` from `.../102738_f_fm.jpg`). A file in your source folder with the same stem is
assumed to be that same photo. This works because both SanMar and S&S's own filenames are already
the unique key their feeds use per SKU+colour+view — the catalogue was imported FROM those same
filenames, so an authorized bulk archive should already line up with zero reverse-engineering.

## What this pipeline already does (verified, 6 passing tests in `import-supplier-images.test.mjs`)

- Matches source files to catalogue entries by filename stem — never guesses an ambiguous mapping.
- Validates every file is a real, decodable image above a minimum size (rejects HTML error pages
  or corrupt/truncated downloads saved with an image extension).
- Converts to WebP (quality 82 — matches this repo's existing logo re-encode precedent).
- Deduplicates by SHA-256 content hash, both within one run and against files already on disk from
  a previous run — a supplier legitimately reusing one photo across colours never becomes multiple
  copies.
- Idempotent re-runs: a sourceUrl already mapped to a file that still exists is left alone unless
  `--force` is passed.
- `--dry-run` previews every effect (match/unmatched/invalid counts, proposed manifest entries)
  without writing anything.
- Writes an `unmatched`/`invalid` report to `failed-product-report.<supplier>.json` every run, so
  nothing silently disappears — a file that didn't match anything is always visible afterward, not
  just dropped.
- Manifest writes MERGE into the existing file (never overwrite), with stable sorted key order for
  a reviewable git diff.

## What this pipeline does NOT yet do (genuinely missing, not yet needed)

- **External object storage upload** (DigitalOcean Spaces, Vercel Blob, etc.). Today, imported
  WebP files land in `public/images/products/<supplier>/` — fine for a small curated batch (the
  existing static category/logo images already live there), but committing the full catalogue's
  worth of images (≈1.5–4.2GB, see `docs/supplier-image-resources-2026-12-23.md`) to `public/`
  would mean committing gigabytes to GitHub, which this project's standing instructions
  explicitly rule out. Before running this pipeline at full-catalogue scale, the output step needs
  a real upload target (DigitalOcean Spaces is S3-API-compatible — swapping `writeFile(outDir, …)`
  for an S3-compatible `PutObject` call is a contained, well-scoped change once real credentials
  exist) — not built yet because this environment has no DigitalOcean credentials to build and
  test against, and provisioning new storage is explicitly not authorized without the owner.
- **Automated rollback of a specific prior import run.** There's no `--undo <run-id>` command.
  Manual recovery today: `imageManifest.json` is a plain JSON file under version control — `git
  diff`/`git checkout` on that one file, plus deleting the corresponding files under
  `public/images/products/<supplier>/`, fully reverses an import. Not automated because the
  manual path is already simple and low-risk (nothing else references these files until the
  manifest points at them).

## Rate/scale note

Running this against the full ~18,618-image catalogue in one pass would be slow (every file is
individually read, validated, hashed, and re-encoded) but is not expected to fail — there's no
batching limit in the current implementation. Worth adding a progress log line per N files if a
real full-catalogue run is ever attempted, purely for operator visibility, not a functional gap.
