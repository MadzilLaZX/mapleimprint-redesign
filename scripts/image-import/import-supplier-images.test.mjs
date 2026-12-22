import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm, access, mkdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { runImport } from "./lib/runImport.mjs";
import { buildSourceIndex } from "./lib/sourceIndex.mjs";

async function fileExists(p) {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

async function cleanup(dir) {
  await rm(dir, { recursive: true, force: true });
}

async function syntheticJpeg(color) {
  return sharp({ create: { width: 120, height: 150, channels: 3, background: color } })
    .jpeg()
    .toBuffer();
}

// Picks two REAL filename stems (and their real sourceUrl) straight out of today's catalogue --
// not fabricated -- so this test proves the matcher works against the actual data shape it will
// see in production, not an idealized stand-in.
function pickTwoRealStems() {
  const index = buildSourceIndex();
  const stems = [...index.keys()];
  assert.ok(stems.length >= 2, "expected the real catalogue to have at least two known-unreliable-host images to test against");
  return [stems[0], stems[1]];
}

test("runImport: matches a synthetic file against a real catalogue sourceUrl by filename stem, converts to webp, and proposes a manifest entry", async () => {
  const [stemA] = pickTwoRealStems();
  const sourceDir = await mkdtemp(path.join(tmpdir(), "img-import-src-"));
  const outDir = await mkdtemp(path.join(tmpdir(), "img-import-out-"));
  try {
    await writeFile(path.join(sourceDir, `${stemA}.jpg`), await syntheticJpeg({ r: 10, g: 20, b: 30 }));

    const { report, newManifestEntries } = await runImport({ sourceDir, supplier: "test-supplier", outDir, existingManifest: {} });

    assert.equal(report.unmatched.length, 0);
    assert.equal(report.invalid.length, 0);
    assert.equal(report.matched.length, 1);
    assert.equal(report.matched[0].hostedPath, `/images/products/test-supplier/${stemA}.webp`);

    const [sourceUrl, hostedPath] = Object.entries(newManifestEntries)[0];
    assert.equal(hostedPath, `/images/products/test-supplier/${stemA}.webp`);
    assert.ok(sourceUrl.startsWith("http"), "sourceUrl should be the real original supplier URL");

    const written = path.join(outDir, "test-supplier", `${stemA}.webp`);
    assert.ok(await fileExists(written), "expected the converted webp file to actually be written to disk");
    // Read into a buffer before handing it to sharp -- sharp(path) keeps a lingering handle open
    // on the file on Windows (confirmed directly: it caused a real, reproducible EBUSY on delete
    // during this test's own cleanup, sometimes resolving in milliseconds and sometimes taking
    // 60+ seconds under this machine's antivirus scanning, which looked like a hang). sharp(buffer)
    // has no file handle to hold at all, which is the actual fix -- not a retry/timeout workaround.
    const meta = await sharp(await readFile(written)).metadata();
    assert.equal(meta.format, "webp");
  } finally {
    await cleanup(sourceDir);
    await cleanup(outDir);
  }
});

test("runImport: a file with no matching catalogue entry is reported unmatched, never guessed", async () => {
  const sourceDir = await mkdtemp(path.join(tmpdir(), "img-import-src-"));
  const outDir = await mkdtemp(path.join(tmpdir(), "img-import-out-"));
  try {
    await writeFile(path.join(sourceDir, "totally-unknown-sku-999999.jpg"), await syntheticJpeg({ r: 1, g: 1, b: 1 }));
    const { report } = await runImport({ sourceDir, supplier: "test-supplier", outDir, existingManifest: {} });
    assert.equal(report.matched.length, 0);
    assert.deepEqual(report.unmatched, ["totally-unknown-sku-999999.jpg"]);
  } finally {
    await cleanup(sourceDir);
    await cleanup(outDir);
  }
});

test("runImport: a corrupt/non-image file (e.g. an HTML error page saved as .jpg) is rejected as invalid, not imported", async () => {
  const [stemA] = pickTwoRealStems();
  const sourceDir = await mkdtemp(path.join(tmpdir(), "img-import-src-"));
  const outDir = await mkdtemp(path.join(tmpdir(), "img-import-out-"));
  try {
    await writeFile(path.join(sourceDir, `${stemA}.jpg`), Buffer.from("<html><body>404 Not Found</body></html>"));
    const { report, newManifestEntries } = await runImport({ sourceDir, supplier: "test-supplier", outDir, existingManifest: {} });
    assert.equal(report.matched.length, 0);
    assert.equal(report.invalid.length, 1);
    assert.equal(Object.keys(newManifestEntries).length, 0);
  } finally {
    await cleanup(sourceDir);
    await cleanup(outDir);
  }
});

test("runImport: two matched files with byte-identical content are deduplicated to one hosted file", async () => {
  const [stemA, stemB] = pickTwoRealStems();
  const sourceDir = await mkdtemp(path.join(tmpdir(), "img-import-src-"));
  const outDir = await mkdtemp(path.join(tmpdir(), "img-import-out-"));
  try {
    const sharedBytes = await syntheticJpeg({ r: 50, g: 60, b: 70 });
    await writeFile(path.join(sourceDir, `${stemA}.jpg`), sharedBytes);
    await writeFile(path.join(sourceDir, `${stemB}.jpg`), sharedBytes);

    const { report } = await runImport({ sourceDir, supplier: "test-supplier", outDir, existingManifest: {} });
    assert.equal(report.matched.length, 2, "both still get their own manifest entry -- dedup affects storage, not correctness of either mapping");
    assert.equal(report.duplicates.length, 1);
  } finally {
    await cleanup(sourceDir);
    await cleanup(outDir);
  }
});

test("runImport: a sourceUrl already present in the manifest (with its file still on disk) is left untouched unless force is set", async () => {
  const [stemA] = pickTwoRealStems();
  const index = buildSourceIndex();
  const sourceUrl = index.get(stemA)[0].sourceUrl;
  const sourceDir = await mkdtemp(path.join(tmpdir(), "img-import-src-"));
  const outDir = await mkdtemp(path.join(tmpdir(), "img-import-out-"));
  const publicDir = await mkdtemp(path.join(tmpdir(), "img-import-public-"));
  try {
    const hostedRelativePath = `/images/products/test-supplier/${stemA}.webp`;
    // Simulate "already imported": the manifest claims this sourceUrl resolves to a real file, and
    // that file genuinely exists at the path runImport checks -- an isolated fake public/ dir, not
    // the real repo's public/ folder.
    const fakeHostedAbsolutePath = path.join(publicDir, hostedRelativePath);
    await mkdir(path.dirname(fakeHostedAbsolutePath), { recursive: true });
    await writeFile(fakeHostedAbsolutePath, await syntheticJpeg({ r: 0, g: 0, b: 0 }));

    await writeFile(path.join(sourceDir, `${stemA}.jpg`), await syntheticJpeg({ r: 99, g: 99, b: 99 }));
    const { report, newManifestEntries } = await runImport({
      sourceDir,
      supplier: "test-supplier",
      outDir,
      publicDir,
      existingManifest: { [sourceUrl]: hostedRelativePath },
    });
    assert.equal(report.matched.length, 0);
    assert.equal(report.skippedExisting.length, 1);
    assert.equal(Object.keys(newManifestEntries).length, 0);

    const { report: forcedReport } = await runImport({
      sourceDir,
      supplier: "test-supplier",
      outDir,
      publicDir,
      existingManifest: { [sourceUrl]: hostedRelativePath },
      force: true,
    });
    assert.equal(forcedReport.matched.length, 1, "with --force, an already-imported sourceUrl is replaced");
  } finally {
    await cleanup(sourceDir);
    await cleanup(outDir);
    await cleanup(publicDir);
  }
});

test("runImport: --dry-run never writes files or proposes losing track of what it would have done", async () => {
  const [stemA] = pickTwoRealStems();
  const sourceDir = await mkdtemp(path.join(tmpdir(), "img-import-src-"));
  const outDir = await mkdtemp(path.join(tmpdir(), "img-import-out-"));
  try {
    await writeFile(path.join(sourceDir, `${stemA}.jpg`), await syntheticJpeg({ r: 5, g: 5, b: 5 }));
    const { report, newManifestEntries } = await runImport({ sourceDir, supplier: "test-supplier", outDir, dryRun: true, existingManifest: {} });
    assert.equal(report.matched.length, 1, "dry-run still reports what WOULD match");
    assert.equal(Object.keys(newManifestEntries).length, 1);
    assert.equal(await fileExists(path.join(outDir, "test-supplier", `${stemA}.webp`)), false, "dry-run must never write a real file");
  } finally {
    await cleanup(sourceDir);
    await cleanup(outDir);
  }
});
