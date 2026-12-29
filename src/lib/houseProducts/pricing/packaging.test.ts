// Round 5C Phase 6 pricing-integrity audit: packaging.ts had ZERO dedicated test coverage despite
// quotePackaging() being the real server-side checkout charge for every live packaging product
// (priceCartItem.ts's "packaging" branch).
import { test } from "node:test";
import assert from "node:assert/strict";
import { PRODUCT_BOX_SIZES, MAILER_BOX_SIZES, TISSUE_SIZES, TAPE_ROLL_OPTIONS, quotePackaging } from "./packaging";
import { isQuoteError } from "./types";

function sweep(input: (qty: number) => Parameters<typeof quotePackaging>[0], label: string) {
  let previousTotal = -Infinity;
  for (let qty = 1; qty <= 300; qty += 5) {
    const result = quotePackaging(input(qty));
    assert.ok(!isQuoteError(result), `${label} at qty ${qty}: expected a valid quote, got ${isQuoteError(result) ? result.error : ""}`);
    if (isQuoteError(result)) continue;
    assert.ok(result.totalCents > 0, `${label} at qty ${qty}: total must be positive`);
    assert.ok(result.totalCents >= previousTotal, `${label} at qty ${qty}: total dropped from ${previousTotal} to ${result.totalCents} cents`);
    previousTotal = result.totalCents;
  }
}

test("sanity: the real catalogue has real box/tissue/tape options to audit", () => {
  assert.ok(PRODUCT_BOX_SIZES.length >= 5 && MAILER_BOX_SIZES.length >= 5 && TISSUE_SIZES.length >= 2 && TAPE_ROLL_OPTIONS.length >= 1);
});

test("every real product-box size's total is positive and never decreases as quantity rises", () => {
  for (const size of PRODUCT_BOX_SIZES) sweep((qty) => ({ kind: "product-box", sizeKey: size.key, quantity: qty }), `product-box/${size.key}`);
});

test("every real mailer-box size's total is positive and never decreases as quantity rises", () => {
  for (const size of MAILER_BOX_SIZES) sweep((qty) => ({ kind: "mailer-box", sizeKey: size.key, quantity: qty }), `mailer-box/${size.key}`);
});

test("every real tissue-paper size/weight's total is positive and never decreases as quantity rises", () => {
  for (const size of TISSUE_SIZES) {
    for (const weight of [10, 18, 30] as const) {
      sweep((qty) => ({ kind: "tissue-paper", sizeKey: size.key, weight, quantity: qty }), `tissue-paper/${size.key}/${weight}`);
    }
  }
});

test("every real packaging-tape roll length's total is positive and never decreases as quantity rises", () => {
  for (const roll of TAPE_ROLL_OPTIONS) sweep((qty) => ({ kind: "packaging-tape", rollKey: roll.value, quantity: qty }), `packaging-tape/${roll.value}`);
});

test("quotePackaging rejects an invalid quantity", () => {
  assert.ok(isQuoteError(quotePackaging({ kind: "product-box", sizeKey: PRODUCT_BOX_SIZES[0].key, quantity: 0 })));
});

test("quotePackaging rejects a product-box/mailer-box/tissue-paper quote with no size chosen", () => {
  assert.ok(isQuoteError(quotePackaging({ kind: "product-box", quantity: 10 })));
  assert.ok(isQuoteError(quotePackaging({ kind: "mailer-box", quantity: 10 })));
  assert.ok(isQuoteError(quotePackaging({ kind: "tissue-paper", quantity: 10 })));
});

test("quotePackaging rejects an unknown size for every sized kind", () => {
  assert.ok(isQuoteError(quotePackaging({ kind: "product-box", sizeKey: "99x99x99", quantity: 10 })));
  assert.ok(isQuoteError(quotePackaging({ kind: "mailer-box", sizeKey: "99x99x99", quantity: 10 })));
  assert.ok(isQuoteError(quotePackaging({ kind: "tissue-paper", sizeKey: "99x99", quantity: 10 })));
});
