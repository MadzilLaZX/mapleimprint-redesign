import { test } from "node:test";
import assert from "node:assert/strict";
import { PRODUCTS } from "@/lib/products.ts";
import { priceUnitLabel, retailProductName, retailBundleEntryFor, bundleOption } from "./bundles.ts";

// Round 4B Phase 1 (owner-verified on the live Preview, ChatGPT browser inspection): every bundle
// product's customer-facing title and "From $X / <unit>" label must agree with each other and
// with the real individual-retail price -- never a converted individual price sitting next to a
// raw wholesale "case of 36"/"pack of 5" label or title suffix. Covers BOTH the numerical price
// path (already covered elsewhere by catalogueDisplayPrice's own audit) and the rendered
// terminology, per the directive's explicit requirement.
const BUNDLE_PRODUCTS = PRODUCTS.filter((p) => p.bundlePricing && p.bundlePricing.length > 0);

test("sanity: there are real bundle products in the catalogue to audit", () => {
  assert.ok(BUNDLE_PRODUCTS.length > 10, `expected a substantial number of bundle products, got ${BUNDLE_PRODUCTS.length}`);
});

test("FULL CATALOGUE AUDIT: every individually-sellable bundle product's retail name carries no wholesale packaging suffix", () => {
  const offenders: string[] = [];
  for (const p of BUNDLE_PRODUCTS) {
    if (p.bundleSoldAsWholeBundleOnly) continue; // genuine non-divisible pack -- must KEEP its wording, checked separately below
    const name = retailProductName(p);
    if (/\s—\s(Case|Pack)\s+of\s+\d+\s*$/i.test(name)) offenders.push(`${p.slug}: "${name}"`);
  }
  assert.deepEqual(offenders, [], `found wholesale packaging suffixes still present in retail names:\n${offenders.join("\n")}`);
});

test("FULL CATALOGUE AUDIT: a product explicitly opted out via bundleSoldAsWholeBundleOnly keeps its real packaging wording untouched", () => {
  const optedOut = BUNDLE_PRODUCTS.filter((p) => p.bundleSoldAsWholeBundleOnly);
  for (const p of optedOut) {
    assert.equal(retailProductName(p), p.name, `${p.slug}: opted-out product's name must be returned unchanged`);
  }
});

test("FULL CATALOGUE AUDIT: priceUnitLabel() always agrees with the SAME entry the price itself is computed from", () => {
  for (const p of BUNDLE_PRODUCTS) {
    const option = bundleOption(p)?.values[0] ?? null;
    const entry = retailBundleEntryFor(p, option);
    const label = priceUnitLabel(p);
    if (!entry) continue;
    if (p.bundleSoldAsWholeBundleOnly) {
      assert.match(label, /^(case|pack) of \d+$/, `${p.slug}: opted-out product must keep a real wholesale unit label, got "${label}"`);
    } else {
      // Once converted to individual retail pricing, the ONLY correct label is "unit" -- never a
      // leftover "case of N"/"pack of N" next to an already-per-item price.
      assert.equal(label, "unit", `${p.slug}: individually-sellable bundle product must show "unit", got "${label}"`);
    }
  }
});

test("retailProductName: a real converted mug strips its 'Case of 36' suffix", () => {
  const mug = PRODUCTS.find((p) => p.slug === "sublimation-mug-11oz-white-case-36");
  assert.ok(mug, "fixture product must exist in the real catalogue");
  assert.equal(retailProductName(mug!), "11oz Sublimation White Mug");
});

test("priceUnitLabel: the same real mug shows 'unit', never 'case of 36'", () => {
  const mug = PRODUCTS.find((p) => p.slug === "sublimation-mug-11oz-white-case-36");
  assert.ok(mug);
  assert.equal(priceUnitLabel(mug!), "unit");
});

test("retailProductName: a non-bundle product's name passes through completely unchanged", () => {
  const nonBundle = PRODUCTS.find((p) => !p.bundlePricing || p.bundlePricing.length === 0);
  assert.ok(nonBundle);
  assert.equal(retailProductName(nonBundle!), nonBundle!.name);
});
