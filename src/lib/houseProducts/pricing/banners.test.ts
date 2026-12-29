// Round 5C Phase 6 pricing-integrity audit: banners.ts had ZERO test coverage. quoteBanner() is
// display-only today (vinyl-banners is a "price-list" house product, always routed to Request a
// Quote -- see docs/ROUND-5B-SECTION-05-CATALOGUE-EXCEPTION-REPORT.md), but found and fixed a
// genuine internal-consistency bug: lineItems never applied the quantity discount or multiplied
// by quantity, so they summed to more than totalCents for any quantity > 1. These tests lock the
// fix in and audit the real size/material grid against the checklist.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BANNER_SIZES, BANNER_MATERIALS, quoteBanner, type BannerMaterial } from "./banners";
import { isQuoteError } from "./types";

function sumLineItems(lineItems: { cents: number }[]): number {
  return lineItems.reduce((sum, li) => sum + li.cents, 0);
}

test("sanity: the real catalogue has a substantial number of (size, material) combinations to audit", () => {
  let count = 0;
  for (const size of BANNER_SIZES) for (const m of BANNER_MATERIALS) if (quoteBanner({ sizeKey: size.key, material: m.value, quantity: 1 }) && !isQuoteError(quoteBanner({ sizeKey: size.key, material: m.value, quantity: 1 }))) count++;
  assert.ok(count >= 20, `expected at least 20 valid combinations, found ${count}`);
});

test("REGRESSION: lineItems now sum to the same total the customer is actually charged, at quantity > 1", () => {
  for (const qty of [1, 5, 25, 100]) {
    const result = quoteBanner({ sizeKey: "4x8", material: "indoor-13oz", quantity: qty, grommets: true, reinforcedEdges: true });
    if (isQuoteError(result)) throw new Error("expected a valid quote");
    const summed = sumLineItems(result.lineItems);
    // Allow a few cents of per-line rounding drift (each line item rounds to the cent
    // independently, same as the catalogue-wide pattern established elsewhere), but the lineItems
    // breakdown must track the real total, not diverge by dollars the way the pre-fix version did.
    assert.ok(Math.abs(summed - result.totalCents) <= qty, `qty ${qty}: lineItems sum to ${summed} cents but totalCents is ${result.totalCents} cents`);
  }
});

test("every real (size, material) combination's total is positive and never decreases as quantity rises, from 1 through 200 units", () => {
  for (const size of BANNER_SIZES) {
    for (const material of BANNER_MATERIALS) {
      const first = quoteBanner({ sizeKey: size.key, material: material.value, quantity: 1 });
      if (isQuoteError(first)) continue; // this material isn't offered at this size
      let previousTotal = -Infinity;
      for (let qty = 1; qty <= 200; qty += 7) {
        const result = quoteBanner({ sizeKey: size.key, material: material.value, quantity: qty });
        assert.ok(!isQuoteError(result), `${size.key}/${material.value} at qty ${qty}: expected a valid quote`);
        if (isQuoteError(result)) continue;
        assert.ok(result.totalCents > 0, `${size.key}/${material.value} at qty ${qty}: total must be positive`);
        assert.ok(
          result.totalCents >= previousTotal,
          `${size.key}/${material.value} at qty ${qty}: total dropped from ${previousTotal} to ${result.totalCents} cents`,
        );
        previousTotal = result.totalCents;
      }
    }
  }
});

test("quoteBanner rejects an unavailable add-on for the given material", () => {
  const result = quoteBanner({ sizeKey: "4x8", material: "pvc-free-indoor" as BannerMaterial, quantity: 1, grommets: true });
  assert.ok(isQuoteError(result));
});

test("quoteBanner rejects an invalid quantity or unknown size", () => {
  assert.ok(isQuoteError(quoteBanner({ sizeKey: "4x8", material: "indoor-13oz", quantity: 0 })));
  assert.ok(isQuoteError(quoteBanner({ sizeKey: "99x99", material: "indoor-13oz", quantity: 1 })));
});
