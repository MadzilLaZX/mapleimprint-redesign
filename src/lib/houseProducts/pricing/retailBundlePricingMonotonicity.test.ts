// Round 4 Phase 8: verifies, against the REAL live catalogue (not a hand-picked fixture), that
// individual-retail bundle pricing never unintentionally penalizes a larger order. Exercises
// every bundlePricing entry in PRODUCTS directly, not just the 2 products spot-checked in
// individualRetailPricing.test.ts, so a future catalogue edit that introduces a bad tier ladder
// (even on a product nobody thought to hand-write a test for) gets caught here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { PRODUCTS } from "@/lib/products.ts";
import { bundleUnitPrice, bundleTotalPrice, retailBundleEntryFor } from "./bundles.ts";

function allBundleEntries() {
  const entries: { productSlug: string; productName: string; option: string | null }[] = [];
  for (const product of PRODUCTS) {
    if (!product.bundlePricing || product.bundlePricing.length === 0) continue;
    for (const entry of product.bundlePricing) {
      entries.push({ productSlug: product.slug, productName: product.name, option: entry.appliesTo ?? null });
    }
  }
  return entries;
}

test("sanity: the real catalogue has a substantial number of bundlePricing entries to check", () => {
  const entries = allBundleEntries();
  assert.ok(entries.length >= 30, `expected at least 30 bundlePricing entries, found ${entries.length}`);
});

test("every real bundlePricing entry's converted tier ladder is monotonically non-increasing in unit price as quantity rises", () => {
  const entries = allBundleEntries();
  for (const { productSlug, productName, option } of entries) {
    const product = PRODUCTS.find((p) => p.slug === productSlug)!;
    const retailEntry = retailBundleEntryFor(product, option);
    if (!retailEntry) continue;

    const tiers = [...retailEntry.tiers].sort((a, b) => a.bundleCount - b.bundleCount);
    let previousPrice = Infinity;
    for (const tier of tiers) {
      const priceAtThisThreshold = bundleUnitPrice(retailEntry, tier.bundleCount);
      assert.notEqual(
        priceAtThisThreshold,
        null,
        `${productName}${option ? ` (${option})` : ""}: price at tier threshold ${tier.bundleCount} must not be null`,
      );
      assert.ok(
        priceAtThisThreshold! <= previousPrice,
        `${productName}${option ? ` (${option})` : ""}: unit price increased from $${previousPrice} to ` +
          `$${priceAtThisThreshold} when quantity rose to ${tier.bundleCount} -- a bigger order must never cost more per unit`,
      );
      previousPrice = priceAtThisThreshold!;
    }
  }
});

test("every real bundlePricing entry: price one unit below a tier boundary is never cheaper than price AT the boundary", () => {
  // The inverse failure mode -- a customer ordering exactly at a discount threshold must never
  // pay MORE than someone ordering 1 fewer, which would make the tier a trap, not a discount.
  const entries = allBundleEntries();
  for (const { productSlug, productName, option } of entries) {
    const product = PRODUCTS.find((p) => p.slug === productSlug)!;
    const retailEntry = retailBundleEntryFor(product, option);
    if (!retailEntry) continue;

    for (const tier of retailEntry.tiers) {
      if (tier.bundleCount <= 1) continue; // no "one below" to compare against the first tier
      const below = bundleUnitPrice(retailEntry, tier.bundleCount - 1);
      const at = bundleUnitPrice(retailEntry, tier.bundleCount);
      assert.ok(
        below !== null && at !== null && at <= below,
        `${productName}${option ? ` (${option})` : ""}: ordering ${tier.bundleCount} costs $${at}/unit but ` +
          `ordering ${tier.bundleCount - 1} costs $${below}/unit -- crossing the threshold must never cost more`,
      );
    }
  }
});

test("every real bundlePricing entry: total price for a larger quantity is never less than for a smaller one", () => {
  // Phase 8's explicit ask: "identify unintended total-price drops." A lower per-unit rate at a
  // higher tier is fine (that's the discount); a lower GRAND TOTAL for buying more is not.
  const entries = allBundleEntries();
  const sampleQuantities = [1, 2, 3, 5, 10, 25, 50, 100, 250, 1000];
  for (const { productSlug, productName, option } of entries) {
    const product = PRODUCTS.find((p) => p.slug === productSlug)!;
    const retailEntry = retailBundleEntryFor(product, option);
    if (!retailEntry) continue;

    let previousTotal = -Infinity;
    for (const qty of sampleQuantities) {
      const unitPrice = bundleUnitPrice(retailEntry, qty);
      if (unitPrice === null) continue;
      const total = Math.round(unitPrice * qty * 100) / 100;
      assert.ok(
        total >= previousTotal,
        `${productName}${option ? ` (${option})` : ""}: total at qty ${qty} ($${total}) is less than at a ` +
          `smaller quantity ($${previousTotal}) -- ordering more must never cost less in total`,
      );
      previousTotal = total;
    }
  }
});

test("Round 5 Phase 3: every real bundlePricing entry's bundleTotalPrice() is exhaustively monotonic, not just at 10 sampled quantities", () => {
  // The four tests above only ever sampled quantities up to 1,000 -- which is exactly why the
  // real 11oz mug cliff at 2,160 units (bundleUnitPrice(converted,2159)*2159 = $4,728.21 vs.
  // bundleUnitPrice(converted,2160)*2160 = $4,082.40) went undetected until an owner caught it on
  // the live Preview. This scans every integer quantity up to 3x the entry's largest real tier
  // threshold (capped at 10,000 per entry to keep this fast) against bundleTotalPrice() -- the
  // actual fix -- so any future catalogue edit that reopens this class of bug anywhere fails here.
  const entries = allBundleEntries();
  for (const { productSlug, productName, option } of entries) {
    const product = PRODUCTS.find((p) => p.slug === productSlug)!;
    const retailEntry = retailBundleEntryFor(product, option);
    if (!retailEntry) continue;

    const maxThreshold = Math.max(...retailEntry.tiers.map((t) => t.bundleCount));
    const scanUpTo = Math.min(10_000, Math.max(maxThreshold * 3, 2));

    let previousTotal = -Infinity;
    for (let bundles = 1; bundles <= scanUpTo; bundles++) {
      const total = bundleTotalPrice(retailEntry, bundles);
      if (total === null) continue;
      assert.ok(
        total >= previousTotal,
        `${productName}${option ? ` (${option})` : ""}: bundleTotalPrice at qty ${bundles} ($${total}) is less than ` +
          `at a smaller quantity ($${previousTotal}) -- ordering more must never cost less in total`,
      );
      previousTotal = total;
    }
  }
});

test("every converted (sellUnit:unit) entry's first tier threshold is exactly 1 -- no case/pack minimum survives the conversion", () => {
  const entries = allBundleEntries();
  for (const { productSlug, productName, option } of entries) {
    const product = PRODUCTS.find((p) => p.slug === productSlug)!;
    if (product.bundleSoldAsWholeBundleOnly) continue; // Group D: deliberately still a whole pack
    const retailEntry = retailBundleEntryFor(product, option)!;
    assert.equal(
      retailEntry.sellUnit,
      "unit",
      `${productName}${option ? ` (${option})` : ""}: expected conversion to sellUnit "unit"`,
    );
    assert.equal(
      retailEntry.tiers[0]?.bundleCount,
      1,
      `${productName}${option ? ` (${option})` : ""}: the lowest tier must start at quantity 1, not a case/pack minimum`,
    );
  }
});

test("Group D products (bundleSoldAsWholeBundleOnly) are genuinely excluded from conversion", () => {
  const groupD = PRODUCTS.filter((p) => p.bundleSoldAsWholeBundleOnly);
  assert.ok(groupD.length >= 1, "expected at least one Group D product in the real catalogue");
  for (const product of groupD) {
    for (const entry of product.bundlePricing ?? []) {
      const retailEntry = retailBundleEntryFor(product, entry.appliesTo ?? null);
      assert.notEqual(retailEntry?.sellUnit, "unit", `${product.name}: Group D product must not be converted`);
    }
  }
});
