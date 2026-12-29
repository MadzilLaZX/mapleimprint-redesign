// Round 5C Phase 6 pricing-integrity audit: signs.ts had ZERO dedicated test coverage despite
// quoteSign() being the real server-side checkout charge for every live yard-sign/rigid-sign/
// window-cling product (priceCartItem.ts's "sign" branch).
import { test } from "node:test";
import assert from "node:assert/strict";
import { SIGN_SIZES, SIGN_MATERIALS, quoteSign, type SignKind } from "./signs";
import { isQuoteError } from "./types";

function allCombos(): { kind: SignKind; sizeKey: string; material: string }[] {
  const out: { kind: SignKind; sizeKey: string; material: string }[] = [];
  for (const kind of Object.keys(SIGN_SIZES) as SignKind[]) {
    for (const size of SIGN_SIZES[kind]) {
      for (const material of SIGN_MATERIALS[kind]) {
        out.push({ kind, sizeKey: size.key, material: material.value });
      }
    }
  }
  return out;
}

test("sanity: the real catalogue has a substantial number of (kind, size, material) combinations to audit", () => {
  assert.ok(allCombos().length >= 10, `expected at least 10 combinations, found ${allCombos().length}`);
});

test("every real (kind, size, material) combination's total is positive and never decreases as quantity rises, from 1 through 200 units", () => {
  for (const { kind, sizeKey, material } of allCombos()) {
    let previousTotal = -Infinity;
    for (let qty = 1; qty <= 200; qty += 3) {
      const result = quoteSign({ kind, sizeKey, material: material as never, quantity: qty });
      assert.ok(!isQuoteError(result), `${kind}/${sizeKey}/${material} at qty ${qty}: expected a valid quote, got ${isQuoteError(result) ? result.error : ""}`);
      if (isQuoteError(result)) continue;
      assert.ok(result.totalCents > 0, `${kind}/${sizeKey}/${material} at qty ${qty}: total must be positive`);
      assert.ok(
        result.totalCents >= previousTotal,
        `${kind}/${sizeKey}/${material} at qty ${qty}: total dropped from ${previousTotal} to ${result.totalCents} cents`,
      );
      previousTotal = result.totalCents;
    }
  }
});

test("quoteSign rejects an invalid quantity", () => {
  const result = quoteSign({ kind: "yard", sizeKey: "18x24", material: "coroplast", quantity: 0 });
  assert.ok(isQuoteError(result));
});

test("quoteSign rejects a material not offered for the given sign kind", () => {
  const result = quoteSign({ kind: "yard", sizeKey: "18x24", material: "foam-board" as never, quantity: 1 });
  assert.ok(isQuoteError(result));
});

test("quoteSign rejects an unknown size", () => {
  const result = quoteSign({ kind: "yard", sizeKey: "99x99", material: "coroplast", quantity: 1 });
  assert.ok(isQuoteError(result));
});
