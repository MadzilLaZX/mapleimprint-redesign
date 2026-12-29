// Round 5C Phase 6 pricing-integrity audit: promo.ts had ZERO test coverage despite quotePromo()
// being the real server-side checkout charge for every live promo product (priceCartItem.ts's
// "promo" branch). Found and fixed a genuine "bigger order, cheaper total" bug here -- see
// quotePromo()'s own header comment for the two real-data shapes that caused it. These tests lock
// the fix in and audit every real PROMO_VARIANTS entry against Round 5C's pricing-integrity
// checklist (negative prices, zero-price purchasable items, quantity minimums, orders becoming
// cheaper when quantities increase).
import { test } from "node:test";
import assert from "node:assert/strict";
import { PROMO_VARIANTS, quotePromo, type PromoKind } from "./promo";
import { isQuoteError } from "./types";

function allVariants(): { kind: PromoKind; variantKey: string; minQty: number }[] {
  const out: { kind: PromoKind; variantKey: string; minQty: number }[] = [];
  for (const [kind, variants] of Object.entries(PROMO_VARIANTS)) {
    for (const v of variants) out.push({ kind: kind as PromoKind, variantKey: v.key, minQty: v.minQty });
  }
  return out;
}

test("sanity: the real catalogue has a substantial number of promo variants to audit", () => {
  assert.ok(allVariants().length >= 10, `expected at least 10 promo variants, found ${allVariants().length}`);
});

test("REGRESSION: the Metal Engraved Ballpoint Pen's total at 250 units is never less than its total at the 50-unit minimum", () => {
  const atMin = quotePromo({ kind: "pen", variantKey: "metal-engraved", quantity: 50 });
  const atBulk = quotePromo({ kind: "pen", variantKey: "metal-engraved", quantity: 250 });
  if (isQuoteError(atMin) || isQuoteError(atBulk)) throw new Error("expected valid quotes");
  assert.ok(atBulk.totalCents >= atMin.totalCents, `250-unit total ($${atBulk.totalCents / 100}) must not be less than 50-unit total ($${atMin.totalCents / 100})`);
});

test("REGRESSION: the foldable phone stand's total at 250 units is never less than its total around the old peak (~198 units)", () => {
  const atPeak = quotePromo({ kind: "phone-stand", variantKey: "foldable", quantity: 198 });
  const atBulk = quotePromo({ kind: "phone-stand", variantKey: "foldable", quantity: 250 });
  if (isQuoteError(atPeak) || isQuoteError(atBulk)) throw new Error("expected valid quotes");
  assert.ok(atBulk.totalCents >= atPeak.totalCents, `250-unit total ($${atBulk.totalCents / 100}) must not be less than 198-unit total ($${atPeak.totalCents / 100})`);
});

test("every real promo variant's total is positive and never decreases as quantity rises, from minQty through 1000 units", () => {
  for (const { kind, variantKey, minQty } of allVariants()) {
    let previousTotal = -Infinity;
    for (let qty = minQty; qty <= 1000; qty++) {
      const result = quotePromo({ kind, variantKey, quantity: qty });
      assert.ok(!isQuoteError(result), `${kind}/${variantKey} at qty ${qty}: expected a valid quote, got ${isQuoteError(result) ? result.error : ""}`);
      if (isQuoteError(result)) continue;
      assert.ok(result.totalCents > 0, `${kind}/${variantKey} at qty ${qty}: total must be positive, was ${result.totalCents} cents`);
      assert.ok(
        result.totalCents >= previousTotal,
        `${kind}/${variantKey} at qty ${qty}: total dropped from ${previousTotal} to ${result.totalCents} cents -- ordering more must never cost less in total`,
      );
      previousTotal = result.totalCents;
    }
  }
});

test("every real promo variant rejects a quantity below its own minimum order", () => {
  for (const { kind, variantKey, minQty } of allVariants()) {
    if (minQty <= 1) continue;
    const result = quotePromo({ kind, variantKey, quantity: minQty - 1 });
    assert.ok(isQuoteError(result), `${kind}/${variantKey}: quantity ${minQty - 1} (below minimum ${minQty}) should be rejected`);
  }
});

test("quotePromo rejects an unknown product/variant combination", () => {
  const result = quotePromo({ kind: "pen", variantKey: "not-a-real-variant", quantity: 100 });
  assert.ok(isQuoteError(result));
});
