// Round 5C Phase 6 pricing-integrity audit: businessCards.ts had ZERO dedicated test coverage
// despite quoteBusinessCard() being the real server-side checkout charge for every live business
// card product (priceCartItem.ts's "card" branch, and the CUSTOM house-product recompute path in
// priceCartItem.test.ts). The hardcoded price tables are audited directly for the checklist's
// concerns since there's no formula to re-derive them from.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CARD_STOCKS,
  CARD_SINGLE_SIDED,
  CARD_DOUBLE_SIDED,
  CARD_ROUNDED_CORNERS,
  availableQuantities,
  doubleSidedAvailable,
  roundedCornersAvailable,
  quoteBusinessCard,
} from "./businessCards";
import { isQuoteError } from "./types";

test("sanity: the real catalogue has a substantial number of stocks to audit", () => {
  assert.ok(CARD_STOCKS.length >= 10, `expected at least 10 stocks, found ${CARD_STOCKS.length}`);
});

function assertIncreasing(label: string, quantities: number[], prices: (number | undefined)[]) {
  let previous = 0;
  for (let i = 0; i < quantities.length; i++) {
    const price = prices[i];
    if (price === undefined) continue;
    assert.ok(price > 0, `${label} at qty ${quantities[i]}: price must be positive`);
    assert.ok(price > previous, `${label} at qty ${quantities[i]}: price ${price} must exceed the previous sampled quantity's ${previous}`);
    previous = price;
  }
}

test("FULL TABLE AUDIT: every real stock's single-sided prices are positive and strictly increasing across its own real quantity ladder", () => {
  for (const stock of CARD_STOCKS) {
    const quantities = availableQuantities(stock.value);
    assertIncreasing(`${stock.value}/single`, quantities, quantities.map((q) => CARD_SINGLE_SIDED[stock.value][q]));
  }
});

test("FULL TABLE AUDIT: every real stock with double-sided data is positive and strictly increasing, and never cheaper than single-sided at the same quantity", () => {
  for (const stock of CARD_STOCKS) {
    if (!doubleSidedAvailable(stock.value)) continue;
    const doubleRow = CARD_DOUBLE_SIDED[stock.value]!;
    const quantities = Object.keys(doubleRow).map(Number).sort((a, b) => a - b);
    assertIncreasing(`${stock.value}/double`, quantities, quantities.map((q) => doubleRow[q]));
    for (const q of quantities) {
      const single = CARD_SINGLE_SIDED[stock.value][q];
      const double = doubleRow[q];
      if (single === undefined || double === undefined) continue;
      assert.ok(double >= single, `${stock.value} at qty ${q}: double ($${double}) must not be cheaper than single ($${single})`);
    }
  }
});

test("FULL TABLE AUDIT: every real stock with rounded-corners data is positive and strictly increasing", () => {
  for (const stock of CARD_STOCKS) {
    if (!roundedCornersAvailable(stock.value)) continue;
    const row = CARD_ROUNDED_CORNERS[stock.value]!;
    const quantities = Object.keys(row).map(Number).sort((a, b) => a - b);
    assertIncreasing(`${stock.value}/rounded-corners`, quantities, quantities.map((q) => row[q]));
  }
});

test("quoteBusinessCard: every real stock's single-sided quote charges a positive, margin-applied total and never decreases across its real ladder", () => {
  for (const stock of CARD_STOCKS) {
    let previousTotal = -Infinity;
    for (const qty of availableQuantities(stock.value)) {
      const result = quoteBusinessCard({ stock: stock.value, sides: "single", quantity: qty });
      assert.ok(!isQuoteError(result), `${stock.value} at qty ${qty}: expected a valid quote`);
      if (isQuoteError(result)) continue;
      assert.ok(result.totalCents > 0, `${stock.value} at qty ${qty}: total must be positive`);
      assert.ok(result.totalCents >= previousTotal, `${stock.value} at qty ${qty}: total dropped from ${previousTotal} to ${result.totalCents} cents`);
      previousTotal = result.totalCents;
    }
  }
});

test("quoteBusinessCard rejects rounded corners combined with double-sided", () => {
  const result = quoteBusinessCard({ stock: "matte", quantity: 100, sides: "double", roundedCorners: true });
  assert.ok(isQuoteError(result));
});

test("quoteBusinessCard rejects a quantity not on the real offered ladder", () => {
  const result = quoteBusinessCard({ stock: "matte", quantity: 75, sides: "single" });
  assert.ok(isQuoteError(result));
});
