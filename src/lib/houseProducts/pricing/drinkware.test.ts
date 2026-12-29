// Round 5C Phase 6 pricing-integrity audit: drinkware.ts had ZERO test coverage. quoteDrinkware()
// is display-only (drinkware always routes to Request a Quote, never charged directly from this
// estimate -- see priceCartItem.test.ts's "drinkware is always rejected to Request a Quote"), but
// a misleading estimate still misleads the customer and whoever prepares the quote. Found and
// fixed a genuine "bigger order, cheaper total" bug here -- see quoteDrinkware()'s own header
// comment. These tests lock the fix in.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DRINKWARE_VARIANTS, quoteDrinkware, type DrinkwareKind } from "./drinkware";
import { isQuoteError } from "./types";

function allVariants(): { kind: DrinkwareKind; variantKey: string; minQty: number }[] {
  const out: { kind: DrinkwareKind; variantKey: string; minQty: number }[] = [];
  for (const [kind, variants] of Object.entries(DRINKWARE_VARIANTS)) {
    for (const v of variants) out.push({ kind: kind as DrinkwareKind, variantKey: v.key, minQty: v.minQty });
  }
  return out;
}

test("sanity: the real catalogue has a substantial number of drinkware variants to audit", () => {
  assert.ok(allVariants().length >= 10, `expected at least 10 drinkware variants, found ${allVariants().length}`);
});

test("REGRESSION: the 20oz water bottle's total at 250 units is never less than its total around the old peak (~233 units)", () => {
  const atPeak = quoteDrinkware({ kind: "water-bottle", variantKey: "20oz", quantity: 233 });
  const atBulk = quoteDrinkware({ kind: "water-bottle", variantKey: "20oz", quantity: 250 });
  if (isQuoteError(atPeak) || isQuoteError(atBulk)) throw new Error("expected valid quotes");
  assert.ok(atBulk.totalCents >= atPeak.totalCents, `250-unit total ($${atBulk.totalCents / 100}) must not be less than 233-unit total ($${atPeak.totalCents / 100})`);
});

test("every real drinkware variant's total is positive and never decreases as quantity rises, from minQty through 1000 units", () => {
  for (const { kind, variantKey, minQty } of allVariants()) {
    let previousTotal = -Infinity;
    for (let qty = minQty; qty <= 1000; qty += Math.max(1, Math.floor((1000 - minQty) / 150))) {
      const result = quoteDrinkware({ kind, variantKey, quantity: qty });
      assert.ok(!isQuoteError(result), `${kind}/${variantKey} at qty ${qty}: expected a valid quote`);
      if (isQuoteError(result)) continue;
      assert.ok(result.totalCents > 0, `${kind}/${variantKey} at qty ${qty}: total must be positive`);
      assert.ok(
        result.totalCents >= previousTotal,
        `${kind}/${variantKey} at qty ${qty}: total dropped from ${previousTotal} to ${result.totalCents} cents`,
      );
      previousTotal = result.totalCents;
    }
  }
});

test("every real drinkware variant rejects a quantity below its own minimum order", () => {
  for (const { kind, variantKey, minQty } of allVariants()) {
    if (minQty <= 1) continue;
    const result = quoteDrinkware({ kind, variantKey, quantity: minQty - 1 });
    assert.ok(isQuoteError(result), `${kind}/${variantKey}: quantity ${minQty - 1} (below minimum ${minQty}) should be rejected`);
  }
});

test("quoteDrinkware rejects an unknown product/variant combination", () => {
  const result = quoteDrinkware({ kind: "mug", variantKey: "not-a-real-variant", quantity: 100 });
  assert.ok(isQuoteError(result));
});
