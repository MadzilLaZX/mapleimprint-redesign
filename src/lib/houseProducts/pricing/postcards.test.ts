// Round 5C Phase 6 pricing-integrity audit: postcards.ts had ZERO dedicated test coverage despite
// quotePostcard() being the real server-side checkout charge for every live postcard product
// (priceCartItem.ts's "postcard" branch). Postcards only offer a fixed quantity ladder (no
// interpolation), so the monotonicity check walks that real ladder in order.
import { test } from "node:test";
import assert from "node:assert/strict";
import { POSTCARD_STOCKS, POSTCARD_QUANTITIES, quotePostcard } from "./postcards";
import { isQuoteError } from "./types";

test("sanity: the real catalogue has real stocks and quantities to audit", () => {
  assert.ok(POSTCARD_STOCKS.length >= 2 && POSTCARD_QUANTITIES.length >= 5);
});

test("every real (stock, sides) combination's total is positive and never decreases across the real quantity ladder", () => {
  for (const stock of POSTCARD_STOCKS) {
    for (const sides of ["single", "double"] as const) {
      let previousTotal = -Infinity;
      for (const qty of POSTCARD_QUANTITIES) {
        const result = quotePostcard({ stock: stock.value, sides, quantity: qty });
        assert.ok(!isQuoteError(result), `${stock.value}/${sides} at qty ${qty}: expected a valid quote`);
        if (isQuoteError(result)) continue;
        assert.ok(result.totalCents > 0, `${stock.value}/${sides} at qty ${qty}: total must be positive`);
        assert.ok(result.totalCents >= previousTotal, `${stock.value}/${sides} at qty ${qty}: total dropped from ${previousTotal} to ${result.totalCents} cents`);
        previousTotal = result.totalCents;
      }
    }
  }
});

test("double-sided is never cheaper than single-sided at the same stock and quantity", () => {
  for (const stock of POSTCARD_STOCKS) {
    for (const qty of POSTCARD_QUANTITIES) {
      const single = quotePostcard({ stock: stock.value, sides: "single", quantity: qty });
      const double = quotePostcard({ stock: stock.value, sides: "double", quantity: qty });
      if (isQuoteError(single) || isQuoteError(double)) continue;
      assert.ok(double.totalCents >= single.totalCents, `${stock.value} at qty ${qty}: double-sided ($${double.totalCents / 100}) must not be cheaper than single-sided ($${single.totalCents / 100})`);
    }
  }
});

test("quotePostcard rejects a quantity not on the real offered ladder", () => {
  const result = quotePostcard({ stock: "standard", sides: "single", quantity: 75 });
  assert.ok(isQuoteError(result));
});
