import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeCartItem } from "./mergeCartItem.ts";
import type { CartItem } from "./CartProvider";

// MAPLE IMPRINT | FULL CUSTOMER JOURNEY RECOVERY -- Priority 5's cart-synchronization audit.
// CartProvider.tsx itself can't be exercised by this project's `node --test` runner (.tsx is
// rejected), but the actual add/merge decision is pure data logic, extracted to mergeCartItem()
// specifically so it has real regression coverage. No cart-header-sync bug was reproduced live
// (verified in a real browser: the header badge already updates immediately on every add this
// round tried, including rapid repeated clicks) -- these tests instead lock in the specific
// invariants the directive asked to verify, so a future change can't silently break them.

function blankItem(overrides: Partial<Omit<CartItem, "quantity">> = {}): Omit<CartItem, "quantity"> {
  return {
    id: "custom-apparel-t-shirts-allpro-black-blank",
    name: "AllPro Tee",
    image: "",
    categorySlug: "custom-apparel",
    categoryName: "Custom Apparel",
    colourName: "Black",
    customizationType: "BLANK",
    ...overrides,
  };
}

test("a brand-new item (no matching id) is appended, never merged into an unrelated line", () => {
  const result = mergeCartItem([], blankItem(), 2);
  assert.equal(result.length, 1);
  assert.equal(result[0].quantity, 2);
});

test("re-adding the SAME id increments quantity rather than creating a duplicate line", () => {
  const first = mergeCartItem([], blankItem(), 2);
  const second = mergeCartItem(first, blankItem(), 3);
  assert.equal(second.length, 1);
  assert.equal(second[0].quantity, 5);
});

test("CASE QUANTITIES REMAIN ACCURATE: sizeBreakdown sums per-size on merge, not just the total", () => {
  const first = mergeCartItem([], blankItem({ sizeBreakdown: [{ size: "M", qty: 2 }] }), 2);
  const second = mergeCartItem(first, blankItem({ sizeBreakdown: [{ size: "M", qty: 1 }] }), 1);
  assert.equal(second[0].quantity, 3);
  assert.deepEqual(second[0].sizeBreakdown, [{ size: "M", qty: 3 }]);
});

test("a NEW size in a repeat add is appended to the breakdown, not dropped", () => {
  const first = mergeCartItem([], blankItem({ sizeBreakdown: [{ size: "M", qty: 2 }] }), 2);
  const second = mergeCartItem(first, blankItem({ sizeBreakdown: [{ size: "L", qty: 1 }] }), 1);
  assert.equal(second[0].quantity, 3);
  assert.deepEqual(second[0].sizeBreakdown, [
    { size: "M", qty: 2 },
    { size: "L", qty: 1 },
  ]);
});

test("CUSTOMIZED AND BLANK PRODUCTS REMAIN DISTINCT: identical product/colour, different customizationType ids, never merge", () => {
  const blank = mergeCartItem([], blankItem({ id: "tee-black-blank" }), 1);
  const result = mergeCartItem(
    blank,
    blankItem({ id: "studio-design-123", customizationType: "CUSTOM", designProjectId: "design-123" }),
    1,
  );
  assert.equal(result.length, 2);
  assert.ok(result.some((i) => i.customizationType === "BLANK"));
  assert.ok(result.some((i) => i.customizationType === "CUSTOM"));
});

test("DIFFERENT DESIGNS OF THE SAME GARMENT REMAIN DISTINCT: two different Studio projects for the same product/colour never merge", () => {
  const design1 = mergeCartItem(
    [],
    blankItem({ id: "studio-design-1", customizationType: "CUSTOM", designProjectId: "design-1" }),
    1,
  );
  const result = mergeCartItem(
    design1,
    blankItem({ id: "studio-design-2", customizationType: "CUSTOM", designProjectId: "design-2" }),
    1,
  );
  assert.equal(result.length, 2);
  assert.equal(result[0].designProjectId, "design-1");
  assert.equal(result[1].designProjectId, "design-2");
});

test("merging never mutates the previous array's objects -- every call returns fresh references", () => {
  const first = mergeCartItem([], blankItem({ sizeBreakdown: [{ size: "M", qty: 2 }] }), 2);
  const originalLine = first[0];
  const second = mergeCartItem(first, blankItem({ sizeBreakdown: [{ size: "M", qty: 1 }] }), 1);
  assert.notEqual(second[0], originalLine, "the merged line must be a new object");
  assert.deepEqual(originalLine.sizeBreakdown, [{ size: "M", qty: 2 }], "the original line passed in must be unchanged");
});

test("other lines in the cart are left completely untouched when a different id is merged", () => {
  const unrelated = blankItem({ id: "other-product", name: "Other Product" });
  const withUnrelated = mergeCartItem([], unrelated, 1);
  const result = mergeCartItem(withUnrelated, blankItem({ id: "tee-black-blank" }), 1);
  const stillThere = result.find((i) => i.id === "other-product");
  assert.equal(stillThere?.quantity, 1);
  assert.equal(stillThere?.name, "Other Product");
});

test("a quantity-only add (no sizeBreakdown on either side) just sums quantity", () => {
  const first = mergeCartItem([], blankItem(), 3);
  const second = mergeCartItem(first, blankItem(), 2);
  assert.equal(second[0].quantity, 5);
  assert.equal(second[0].sizeBreakdown, undefined);
});

// Round 5 Phase 1/5: a real CI run caught CartView's "Revise" flow leaving BOTH the old and new
// line in the cart -- traced to StudioClient calling removeItem() then addItem() as two separate
// setItems() calls, which (for a reason never fully pinned down -- no exception, no duplicate
// network call, just the final cart state) sometimes composed as if the removal never happened.
// Fixed by replacing both calls with CartProvider's new replaceItem(), implemented as exactly this
// one-call composition -- these tests lock that composition in, independent of the React/DOM
// layer neither this runner nor replaceItem() itself can exercise directly.
test("REPLACE SEMANTICS: removing the old id and merging the new item in one filter+merge call leaves exactly one line, never both", () => {
  const original = mergeCartItem([], blankItem({ id: "studio-e2e-test-project", customizationType: "CUSTOM" }), 24);
  const afterRevise = mergeCartItem(
    original.filter((i) => i.id !== "studio-e2e-test-project"),
    blankItem({ id: "studio-e2e-test-project-revised", customizationType: "CUSTOM" }),
    25,
  );
  assert.equal(afterRevise.length, 1);
  assert.equal(afterRevise[0].id, "studio-e2e-test-project-revised");
  assert.equal(afterRevise[0].quantity, 25);
});

test("REPLACE SEMANTICS: other lines in the cart survive a replace untouched", () => {
  const unrelated = blankItem({ id: "other-product", name: "Other Product" });
  const original = mergeCartItem(
    mergeCartItem([], unrelated, 1),
    blankItem({ id: "studio-old", customizationType: "CUSTOM" }),
    1,
  );
  const afterRevise = mergeCartItem(
    original.filter((i) => i.id !== "studio-old"),
    blankItem({ id: "studio-new", customizationType: "CUSTOM" }),
    1,
  );
  assert.equal(afterRevise.length, 2);
  assert.ok(afterRevise.some((i) => i.id === "other-product"));
  assert.ok(afterRevise.some((i) => i.id === "studio-new"));
  assert.ok(!afterRevise.some((i) => i.id === "studio-old"));
});
