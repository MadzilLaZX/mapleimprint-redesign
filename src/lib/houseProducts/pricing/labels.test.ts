// Round 5C Phase 6 pricing-integrity audit: labels.ts had ZERO dedicated test coverage despite
// quoteLabel() being the real server-side checkout charge for every live roll-label product
// (priceCartItem.ts's "label" branch).
import { test } from "node:test";
import assert from "node:assert/strict";
import { LABEL_SIZES, LABEL_MATERIALS, LABEL_FORMATS, quoteLabel } from "./labels";
import { isQuoteError } from "./types";

test("sanity: the real catalogue has a substantial number of sizes to audit", () => {
  assert.ok(LABEL_SIZES.length >= 5, `expected at least 5 sizes, found ${LABEL_SIZES.length}`);
});

test("every real (size, material, format) combination's total is positive and never decreases as quantity rises, from 50 through 2000 units", () => {
  for (const size of LABEL_SIZES) {
    for (const material of LABEL_MATERIALS) {
      for (const format of LABEL_FORMATS) {
        let previousTotal = -Infinity;
        for (let qty = 50; qty <= 2000; qty += 17) {
          const result = quoteLabel({ sizeKey: size.key, material: material.value, format: format.value, quantity: qty });
          assert.ok(!isQuoteError(result), `${size.key}/${material.value}/${format.value} at qty ${qty}: expected a valid quote`);
          if (isQuoteError(result)) continue;
          assert.ok(result.totalCents > 0, `${size.key}/${material.value}/${format.value} at qty ${qty}: total must be positive`);
          assert.ok(
            result.totalCents >= previousTotal,
            `${size.key}/${material.value}/${format.value} at qty ${qty}: total dropped from ${previousTotal} to ${result.totalCents} cents`,
          );
          previousTotal = result.totalCents;
        }
      }
    }
  }
});

test("quoteLabel rejects a quantity below the real minimum order of 50", () => {
  const result = quoteLabel({ sizeKey: "1x1", material: "white-paper", format: "multi-column-roll", quantity: 49 });
  assert.ok(isQuoteError(result));
});

test("quoteLabel rejects an unknown size", () => {
  const result = quoteLabel({ sizeKey: "99x99", material: "white-paper", format: "multi-column-roll", quantity: 100 });
  assert.ok(isQuoteError(result));
});
