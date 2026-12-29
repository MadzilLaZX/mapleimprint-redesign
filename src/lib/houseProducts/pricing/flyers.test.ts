// Round 5C Phase 6 pricing-integrity audit: flyers.ts had ZERO dedicated test coverage despite
// quoteFlyer() being the real server-side checkout charge for every live flyer product
// (priceCartItem.ts's "flyer" branch). The hardcoded FLYER_PRICES table is audited directly for
// the checklist's concerns (negative/zero prices, orders becoming cheaper at higher quantity,
// double-sided undercutting single-sided) since there's no formula to re-derive it from.
import { test } from "node:test";
import assert from "node:assert/strict";
import { FLYER_STOCKS, FLYER_QUANTITIES, FLYER_PRICES, quoteFlyer } from "./flyers";
import { isQuoteError } from "./types";

test("sanity: the real catalogue has a substantial number of stocks and quantities to audit", () => {
  assert.ok(FLYER_STOCKS.length >= 5 && FLYER_QUANTITIES.length >= 5);
});

test("FULL TABLE AUDIT: every real stock's single and double price rows are positive and strictly increasing across the real quantity ladder", () => {
  for (const stock of FLYER_STOCKS) {
    for (const sides of ["single", "double"] as const) {
      const row = FLYER_PRICES[stock.value][sides];
      assert.equal(row.length, FLYER_QUANTITIES.length, `${stock.value}/${sides}: row length must match FLYER_QUANTITIES`);
      let previous = 0;
      for (let i = 0; i < row.length; i++) {
        assert.ok(row[i] > 0, `${stock.value}/${sides} at qty ${FLYER_QUANTITIES[i]}: price must be positive`);
        assert.ok(row[i] > previous, `${stock.value}/${sides} at qty ${FLYER_QUANTITIES[i]}: price ${row[i]} must exceed the previous quantity's ${previous}`);
        previous = row[i];
      }
    }
  }
});

test("FULL TABLE AUDIT: double-sided is never cheaper than single-sided at the same stock and quantity", () => {
  for (const stock of FLYER_STOCKS) {
    const row = FLYER_PRICES[stock.value];
    for (let i = 0; i < FLYER_QUANTITIES.length; i++) {
      assert.ok(row.double[i] >= row.single[i], `${stock.value} at qty ${FLYER_QUANTITIES[i]}: double ($${row.double[i]}) must not be cheaper than single ($${row.single[i]})`);
    }
  }
});

test("quoteFlyer: every real (stock, sides, quantity) combination charges a positive, margin-applied total and never decreases across the real ladder", () => {
  for (const stock of FLYER_STOCKS) {
    for (const sides of ["single", "double"] as const) {
      let previousTotal = -Infinity;
      for (const qty of FLYER_QUANTITIES) {
        const result = quoteFlyer({ stock: stock.value, sides, quantity: qty });
        assert.ok(!isQuoteError(result), `${stock.value}/${sides} at qty ${qty}: expected a valid quote`);
        if (isQuoteError(result)) continue;
        assert.ok(result.totalCents > 0, `${stock.value}/${sides} at qty ${qty}: total must be positive`);
        assert.ok(result.totalCents >= previousTotal, `${stock.value}/${sides} at qty ${qty}: total dropped from ${previousTotal} to ${result.totalCents} cents`);
        previousTotal = result.totalCents;
      }
    }
  }
});

test("quoteFlyer rejects a quantity not on the real offered ladder", () => {
  const result = quoteFlyer({ stock: "glossy-standard", sides: "single", quantity: 75 });
  assert.ok(isQuoteError(result));
});
