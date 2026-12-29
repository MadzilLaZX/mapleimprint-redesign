import { test } from "node:test";
import assert from "node:assert/strict";
import { effectivePrintPpi, meetsMinPrintQuality, MIN_PRINT_PPI } from "./printQuality.ts";

test("effectivePrintPpi: an uncropped 3000px-wide photo printed at 10in reads 300ppi, well above the floor", () => {
  const ppi = effectivePrintPpi(3000, 1, 10);
  assert.equal(ppi, 300);
  assert.ok(meetsMinPrintQuality(ppi));
});

test("effectivePrintPpi: null cropWidth (uncropped) behaves identically to passing no crop argument at all", () => {
  assert.equal(effectivePrintPpi(3000, 1, 10, null), effectivePrintPpi(3000, 1, 10));
});

// Round 5B Section 04-F: the real defect this file fixes. Before this fix, cropping in tight on a
// small region of a large photo was invisible to the quality check -- only the source file's full
// pixel width mattered, never what fraction of it the customer actually kept visible.
test("effectivePrintPpi: REGRESSION -- cropping a large photo down to a small visible region must reduce the effective resolution, not stay pinned to the full image's pixel count", () => {
  // A 3000px-wide photo printed at 10in, UNCROPPED, is comfortably print-ready (300ppi).
  const uncropped = effectivePrintPpi(3000, 1, 10);
  assert.ok(meetsMinPrintQuality(uncropped));

  // The SAME 3000px source, cropped down to the middle 10% of its width (cropWidth: 0.1) and
  // printed at the same 10in -- only 300 of those 3000px are actually visible/printed, which is
  // nowhere near enough for 10 real inches. Before this fix, this scenario incorrectly reported
  // "print quality looks good" because the crop fraction was never multiplied in at all.
  const croppedTight = effectivePrintPpi(3000, 1, 10, 0.1);
  assert.equal(croppedTight, 30);
  assert.ok(!meetsMinPrintQuality(croppedTight), "a 30ppi effective resolution must fail the print-quality check");
});

test("effectivePrintPpi: a moderate crop that still leaves enough visible pixels keeps passing", () => {
  // Same 3000px source, cropped to 80% width, printed at 6in -- plenty of margin above the floor.
  const ppi = effectivePrintPpi(3000, 1, 6, 0.8);
  assert.equal(ppi, 400);
  assert.ok(meetsMinPrintQuality(ppi));
});

test("effectivePrintPpi: a per-collage-slot object (small normalizedWidth within a larger print area) is evaluated against its own printed size, not the whole print area's", () => {
  // A 1200px photo placed in a collage slot that's only 25% of the print area's own 12in width
  // (i.e. printed at 3in) -- must be judged against that 3in, not the full 12in print area.
  const ppi = effectivePrintPpi(1200, 0.25, 12);
  assert.equal(ppi, 400);
  assert.ok(meetsMinPrintQuality(ppi));
});

test("effectivePrintPpi: zero printed width (degenerate object) returns 0, never divides by zero / NaN / Infinity", () => {
  const ppi = effectivePrintPpi(3000, 0, 10);
  assert.equal(ppi, 0);
  assert.ok(Number.isFinite(ppi));
});

test("meetsMinPrintQuality: the floor is exactly MIN_PRINT_PPI, inclusive", () => {
  assert.ok(meetsMinPrintQuality(MIN_PRINT_PPI));
  assert.ok(!meetsMinPrintQuality(MIN_PRINT_PPI - 0.01));
});
