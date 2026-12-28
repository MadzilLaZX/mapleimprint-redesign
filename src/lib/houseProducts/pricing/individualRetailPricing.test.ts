import { test } from "node:test";
import assert from "node:assert/strict";
import {
  convertBundleEntryToIndividualUnits,
  individualPriceCadFromTotal,
  roundUpToX9Cents,
} from "./individualRetailPricing.ts";
import { bundleUnitPrice, bundleTotalPrice } from "./bundles.ts";
import type { SupplierBundlePricing } from "@/lib/products.ts";

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

// Every worked example the Round 4 directive itself gives, verbatim.
const DIRECTIVE_EXAMPLES: [number, number][] = [
  [2.145, 2.19],
  [4.23, 4.29],
  [5.85, 5.89],
  [7.67, 7.69],
  [10.95, 10.99],
  [15.56, 15.59],
  [18.54, 18.59],
];

test("individualPriceCadFromTotal matches every directive-stated rounding example", () => {
  for (const [totalCad, expected] of DIRECTIVE_EXAMPLES) {
    assert.equal(individualPriceCadFromTotal(totalCad, 1), expected);
  }
});

test("an amount already ending in 9 is left unchanged", () => {
  assert.equal(individualPriceCadFromTotal(4.29, 1), 4.29);
});

test("an amount a fraction of a cent above an X9 value rounds up to the next one", () => {
  assert.equal(individualPriceCadFromTotal(4.291, 1), 4.39);
});

test("the 6 reference products' real tier-1 case/pack totals divided by their real item counts", () => {
  assert.equal(individualPriceCadFromTotal(77.22, 36), 2.19); // 11oz mug, case of 36
  assert.equal(individualPriceCadFromTotal(77.8, 5), 15.59); // 20oz tumbler, pack of 5
  assert.equal(individualPriceCadFromTotal(185.4, 10), 18.59); // canvas tote bag, pack of 10
  assert.equal(individualPriceCadFromTotal(54.75, 5), 10.99); // passport holder, pack of 5
  assert.equal(individualPriceCadFromTotal(25.38, 6), 4.29); // ceramic pot coaster, pack of 6
  assert.equal(individualPriceCadFromTotal(38.35, 5), 7.69); // bamboo cutting board, pack of 5
});

test("roundUpToX9Cents rejects a non-positive or non-finite total", () => {
  assert.throws(() => roundUpToX9Cents(0, 1));
  assert.throws(() => roundUpToX9Cents(-5, 1));
  assert.throws(() => roundUpToX9Cents(NaN, 1));
});

test("roundUpToX9Cents rejects a non-positive or non-integer item count", () => {
  assert.throws(() => roundUpToX9Cents(1_000_000, 0));
  assert.throws(() => roundUpToX9Cents(1_000_000, 2.5));
});

test("sellUnit:unit entries pass through unchanged (identity, no re-derivation)", () => {
  const entry: SupplierBundlePricing = {
    sellUnit: "unit",
    itemsPerBundle: 1,
    tiers: [{ bundleCount: 1, totalItems: 1, perItemCad: 9.99, totalCad: 9.99 }],
  };
  assert.equal(convertBundleEntryToIndividualUnits(entry), entry);
});

test("11oz mug, case of 36, two real tiers: converts with tier 1 starting at qty 1", () => {
  const entry: SupplierBundlePricing = {
    sellUnit: "case",
    itemsPerBundle: 36,
    tiers: [
      { bundleCount: 1, totalItems: 36, perItemCad: null, totalCad: 77.22 },
      { bundleCount: 60, totalItems: 2160, perItemCad: 1.82, totalCad: 3931.2 },
    ],
  };
  const converted = convertBundleEntryToIndividualUnits(entry);
  assert.equal(converted.sellUnit, "unit");
  assert.equal(converted.itemsPerBundle, 1);
  assert.deepEqual(converted.tiers, [
    { bundleCount: 1, totalItems: 1, perItemCad: 2.19, totalCad: 2.19 },
    { bundleCount: 2160, totalItems: 2160, perItemCad: 1.89, totalCad: 4082.4 },
  ]);

  // The directive's own reference checks: one mug $2.19, two mugs $4.38.
  assert.equal(bundleUnitPrice(converted, 1), 2.19);
  assert.equal(bundleUnitPrice(converted, 2), 2.19);
  assert.equal(round2(bundleUnitPrice(converted, 2)! * 2), 4.38);
  // bundleUnitPrice() alone is still a raw per-tier lookup (display only, see its own comment) --
  // it still jumps from $2.19 to $1.89 right at 2,160 the same as before.
  assert.equal(bundleUnitPrice(converted, 2159), 2.19);
  assert.equal(bundleUnitPrice(converted, 2160), 1.89);
});

test("Round 5 Phase 3 regression: the 11oz mug's real total never drops when ordering more (the ChatGPT-reported $645.81 cliff)", () => {
  const entry: SupplierBundlePricing = {
    sellUnit: "case",
    itemsPerBundle: 36,
    tiers: [
      { bundleCount: 1, totalItems: 36, perItemCad: null, totalCad: 77.22 },
      { bundleCount: 60, totalItems: 2160, perItemCad: 1.82, totalCad: 3931.2 },
    ],
  };
  const converted = convertBundleEntryToIndividualUnits(entry);

  // bundleUnitPrice() x bundles alone reproduces the exact reported bug -- documented here, not
  // fixed here, since bundleUnitPrice is display-only and must never be multiplied back out.
  assert.equal(round2(bundleUnitPrice(converted, 2159)! * 2159), 4728.21);
  assert.equal(round2(bundleUnitPrice(converted, 2160)! * 2160), 4082.4);

  // bundleTotalPrice() is the real fix: the actual amount charged/displayed must never decrease.
  assert.equal(bundleTotalPrice(converted, 2159), 4728.21);
  assert.equal(bundleTotalPrice(converted, 2160), 4728.21); // held at the floor, not $4,082.40
  assert.equal(bundleTotalPrice(converted, 2501), 4728.21); // still held, just below the crossover
  assert.equal(bundleTotalPrice(converted, 2502), 4728.78); // natural rate has now caught up
  assert.equal(bundleTotalPrice(converted, 10000), 18900); // far beyond the gap: plain $1.89/unit

  let previousTotal = -Infinity;
  for (let bundles = 1; bundles <= 10000; bundles++) {
    const total = bundleTotalPrice(converted, bundles)!;
    assert.ok(total >= previousTotal, `total at ${bundles} ($${total}) is less than at a smaller quantity ($${previousTotal})`);
    previousTotal = total;
  }
});

test("20oz tumbler, pack of 5, four real tiers: converts to the directive's own 1-9/10-24/25-74/75+ ladder", () => {
  const entry: SupplierBundlePricing = {
    sellUnit: "pack",
    itemsPerBundle: 5,
    tiers: [
      { bundleCount: 1, totalItems: 5, perItemCad: 15.56, totalCad: 77.8 },
      { bundleCount: 2, totalItems: 10, perItemCad: 14.94, totalCad: 149.4 },
      { bundleCount: 5, totalItems: 25, perItemCad: 13.69, totalCad: 342.25 },
      { bundleCount: 15, totalItems: 75, perItemCad: 13.06, totalCad: 979.5 },
    ],
  };
  const converted = convertBundleEntryToIndividualUnits(entry);
  assert.deepEqual(converted.tiers.map((t) => t.bundleCount), [1, 10, 25, 75]);
  assert.deepEqual(converted.tiers.map((t) => t.perItemCad), [15.59, 14.99, 13.69, 13.09]);

  assert.equal(bundleUnitPrice(converted, 1), 15.59);
  assert.equal(bundleUnitPrice(converted, 9), 15.59);
  assert.equal(bundleUnitPrice(converted, 10), 14.99);
  assert.equal(bundleUnitPrice(converted, 24), 14.99);
  assert.equal(bundleUnitPrice(converted, 25), 13.69);
  assert.equal(bundleUnitPrice(converted, 74), 13.69);
  assert.equal(bundleUnitPrice(converted, 75), 13.09);
});

test("a single-tier pack (tote bag / passport holder / cutting board shape) converts to one qty-1 tier", () => {
  const entry: SupplierBundlePricing = {
    sellUnit: "pack",
    itemsPerBundle: 10,
    tiers: [{ bundleCount: 1, totalItems: 10, perItemCad: null, totalCad: 185.4 }],
  };
  const converted = convertBundleEntryToIndividualUnits(entry);
  assert.deepEqual(converted.tiers, [{ bundleCount: 1, totalItems: 1, perItemCad: 18.59, totalCad: 18.59 }]);
  assert.equal(bundleUnitPrice(converted, 1), 18.59);
});

test("ceramic pot coaster, pack of 6, four real tiers: every tier rounds correctly", () => {
  const entry: SupplierBundlePricing = {
    sellUnit: "pack",
    itemsPerBundle: 6,
    tiers: [
      { bundleCount: 1, totalItems: 6, perItemCad: 4.23, totalCad: 25.38 },
      { bundleCount: 4, totalItems: 24, perItemCad: 4.1, totalCad: 98.4 },
      { bundleCount: 16, totalItems: 96, perItemCad: 3.97, totalCad: 381.12 },
      { bundleCount: 32, totalItems: 192, perItemCad: 3.71, totalCad: 712.32 },
    ],
  };
  const converted = convertBundleEntryToIndividualUnits(entry);
  assert.deepEqual(converted.tiers.map((t) => t.bundleCount), [1, 24, 96, 192]);
  assert.deepEqual(converted.tiers.map((t) => t.perItemCad), [4.29, 4.19, 3.99, 3.79]);
});

test("preserves appliesTo for option-specific bundle entries", () => {
  const entry: SupplierBundlePricing = {
    sellUnit: "case",
    itemsPerBundle: 36,
    appliesTo: "15oz",
    tiers: [{ bundleCount: 1, totalItems: 36, perItemCad: 4.94, totalCad: 177.84 }],
  };
  assert.equal(convertBundleEntryToIndividualUnits(entry).appliesTo, "15oz");
});
