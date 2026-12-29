// Round 5C Phase 6 pricing-integrity audit: margin.ts had ZERO test coverage despite
// applyHouseMargin() being the one function every house-product pricing module (banners, stickers,
// labels, posters, signs, promo, packaging, postcards, flyers, businessCards) calls to compute the
// final charged/displayed price. Found and fixed a genuine bug here -- see applyHouseMargin's own
// header comment -- where a HIGHER cost could produce a LOWER charged price at every one of the
// four bracket boundaries ($7, $15, $25, $35). These tests lock the fix in.
import { test } from "node:test";
import assert from "node:assert/strict";
import { applyHouseMargin, markupRateFor } from "./margin";

test("markupRateFor: matches every documented bracket boundary exactly", () => {
  assert.equal(markupRateFor(6.99), 0.3);
  assert.equal(markupRateFor(7), 0.25);
  assert.equal(markupRateFor(14.99), 0.25);
  assert.equal(markupRateFor(15), 0.2);
  assert.equal(markupRateFor(24.99), 0.2);
  assert.equal(markupRateFor(25), 0.15);
  assert.equal(markupRateFor(34.99), 0.15);
  assert.equal(markupRateFor(35), 0.1);
  assert.equal(markupRateFor(1000), 0.1);
});

test("REGRESSION: applyHouseMargin is never lower for a higher basePrice at any of the 4 real bracket boundaries", () => {
  const boundaries = [
    [6.99, 7.0],
    [14.99, 15.0],
    [24.99, 25.0],
    [34.99, 35.0],
  ];
  for (const [justBelow, atBoundary] of boundaries) {
    const below = applyHouseMargin(justBelow);
    const at = applyHouseMargin(atBoundary);
    assert.ok(at >= below, `applyHouseMargin(${atBoundary})=${at} must be >= applyHouseMargin(${justBelow})=${below}`);
  }
});

test("applyHouseMargin never decreases across a fine-grained cent-by-cent sweep from $0.00 to $200.00", () => {
  let previous = -Infinity;
  for (let cents = 0; cents <= 20000; cents++) {
    const basePrice = cents / 100;
    const result = applyHouseMargin(basePrice);
    assert.ok(result >= previous - 1e-9, `applyHouseMargin(${basePrice}) = ${result} dropped below the previous cent's ${previous}`);
    previous = result;
  }
});

test("applyHouseMargin never produces a negative or zero price for a positive basePrice", () => {
  for (const basePrice of [0.01, 1, 6.99, 7, 14.99, 15, 24.99, 25, 34.99, 35, 100, 5000]) {
    assert.ok(applyHouseMargin(basePrice) > 0, `applyHouseMargin(${basePrice}) must be positive`);
  }
});

test("applyHouseMargin of $0 is $0 -- never fabricates a charge for a genuinely free base price", () => {
  assert.equal(applyHouseMargin(0), 0);
});

test("the floor fix only ever raises the narrow post-boundary notch, never changes prices well inside a bracket", () => {
  // Comfortably inside the 20% bracket (15 <= x < 25), nowhere near a boundary -- the naive and
  // floored results must agree exactly, proving the fix doesn't touch ordinary in-bracket pricing.
  assert.equal(applyHouseMargin(20), 24); // 20 * 1.2, well clear of both the 15 and 25 boundaries
});
