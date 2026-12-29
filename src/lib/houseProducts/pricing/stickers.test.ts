// Round 5C Phase 6 pricing-integrity audit: stickers.ts had ZERO dedicated test coverage despite
// quoteSticker() being the real server-side checkout charge for every live sticker product
// (priceCartItem.ts's "sticker" branch). Audits every real (shape, size, material) combination
// against the checklist: no negative/zero prices, no "bigger order costs less", quantity minimum
// enforced.
import { test } from "node:test";
import assert from "node:assert/strict";
import { STICKER_SIZES, pricedMaterialsForShape, quoteSticker, type StickerShape } from "./stickers";
import { isQuoteError } from "./types";

function allCombos(): { shape: StickerShape; sizeKey: string; material: ReturnType<typeof pricedMaterialsForShape>[number] }[] {
  const out: ReturnType<typeof allCombos> = [];
  for (const shape of Object.keys(STICKER_SIZES) as StickerShape[]) {
    for (const size of STICKER_SIZES[shape]) {
      for (const material of pricedMaterialsForShape(shape)) {
        out.push({ shape, sizeKey: size.key, material });
      }
    }
  }
  return out;
}

test("sanity: the real catalogue has a substantial number of priced (shape, size, material) combinations to audit", () => {
  assert.ok(allCombos().length >= 20, `expected at least 20 combinations, found ${allCombos().length}`);
});

test("every real (shape, size, material) combination's total is positive and never decreases as quantity rises, from 10 through 500 units", () => {
  for (const { shape, sizeKey, material } of allCombos()) {
    let previousTotal = -Infinity;
    for (let qty = 10; qty <= 500; qty += 3) {
      const result = quoteSticker({ shape, sizeKey, material, quantity: qty });
      assert.ok(!isQuoteError(result), `${shape}/${sizeKey}/${material} at qty ${qty}: expected a valid quote`);
      if (isQuoteError(result)) continue;
      assert.ok(result.totalCents > 0, `${shape}/${sizeKey}/${material} at qty ${qty}: total must be positive`);
      assert.ok(
        result.totalCents >= previousTotal,
        `${shape}/${sizeKey}/${material} at qty ${qty}: total dropped from ${previousTotal} to ${result.totalCents} cents`,
      );
      previousTotal = result.totalCents;
    }
  }
});

test("quoteSticker rejects a quantity below the real minimum order of 10", () => {
  const result = quoteSticker({ shape: "square", sizeKey: "2x2", material: "white-plastic", quantity: 9 });
  assert.ok(isQuoteError(result));
});

test("quoteSticker rejects a material not priced for the given shape", () => {
  // Square was only sampled for white-plastic (see stickers.ts's buildStickerPrices comment).
  const result = quoteSticker({ shape: "square", sizeKey: "2x2", material: "holographic", quantity: 50 });
  assert.ok(isQuoteError(result));
});

test("quoteSticker rejects an unknown size", () => {
  const result = quoteSticker({ shape: "square", sizeKey: "99x99", material: "white-plastic", quantity: 50 });
  assert.ok(isQuoteError(result));
});
