// Round 5C Phase 6 pricing-integrity audit: posters.ts had ZERO dedicated test coverage despite
// quotePoster() being the real server-side checkout charge for every live poster product
// (priceCartItem.ts's "poster" branch).
import { test } from "node:test";
import assert from "node:assert/strict";
import { POSTER_SIZES, quotePoster } from "./posters";
import { isQuoteError } from "./types";

test("sanity: the real catalogue has a substantial number of sizes to audit", () => {
  assert.ok(POSTER_SIZES.length >= 5, `expected at least 5 sizes, found ${POSTER_SIZES.length}`);
});

test("every real size's total is positive and never decreases as quantity rises, from 1 through 500 units", () => {
  for (const size of POSTER_SIZES) {
    let previousTotal = -Infinity;
    for (let qty = 1; qty <= 500; qty += 5) {
      const result = quotePoster({ sizeKey: size.key, quantity: qty });
      assert.ok(!isQuoteError(result), `${size.key} at qty ${qty}: expected a valid quote`);
      if (isQuoteError(result)) continue;
      assert.ok(result.totalCents > 0, `${size.key} at qty ${qty}: total must be positive`);
      assert.ok(result.totalCents >= previousTotal, `${size.key} at qty ${qty}: total dropped from ${previousTotal} to ${result.totalCents} cents`);
      previousTotal = result.totalCents;
    }
  }
});

test("quotePoster rejects an invalid quantity", () => {
  assert.ok(isQuoteError(quotePoster({ sizeKey: POSTER_SIZES[0].key, quantity: 0 })));
  assert.ok(isQuoteError(quotePoster({ sizeKey: POSTER_SIZES[0].key, quantity: -1 })));
  assert.ok(isQuoteError(quotePoster({ sizeKey: POSTER_SIZES[0].key, quantity: 1.5 })));
});

test("quotePoster rejects an unknown size", () => {
  assert.ok(isQuoteError(quotePoster({ sizeKey: "99x99", quantity: 10 })));
});
