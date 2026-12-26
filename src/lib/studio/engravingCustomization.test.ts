import { test } from "node:test";
import assert from "node:assert/strict";
import { isEngravingProduct, engravingConfigFor, calculateEngravingTotalCents } from "./engravingCustomization.ts";
import { ENGRAVING_CATALOGUE_DRAFT } from "../houseProducts/engravingCatalogDraft.ts";

test("isEngravingProduct: true for categorySlug 'personalized-engraving'", () => {
  assert.equal(isEngravingProduct({ categorySlug: "personalized-engraving" }), true);
});

test("isEngravingProduct: false for every other category, including the catalogue's own outlier ('gifts-promo')", () => {
  assert.equal(isEngravingProduct({ categorySlug: "gifts-promo" }), false);
  assert.equal(isEngravingProduct({ categorySlug: "wall-arts" }), false);
  assert.equal(isEngravingProduct({ categorySlug: "drinkware" }), false);
});

test("engravingConfigFor: returns a single 'engraving-face' location, requiresQuote false, for a real engraving category", () => {
  assert.deepEqual(engravingConfigFor({ categorySlug: "personalized-engraving" }), {
    locations: ["engraving-face"],
    requiresQuote: false,
  });
});

test("engravingConfigFor: null for a non-engraving product", () => {
  assert.equal(engravingConfigFor({ categorySlug: "wall-arts" }), null);
});

test("calculateEngravingTotalCents: flat price times quantity, in cents, no other input affects it", () => {
  assert.equal(calculateEngravingTotalCents(14.95, 1), 1495);
  assert.equal(calculateEngravingTotalCents(14.95, 3), 4485);
});

test("calculateEngravingTotalCents: rounds to the nearest cent (floating point safety)", () => {
  assert.equal(calculateEngravingTotalCents(16.95, 3), 5085);
});

test("REAL CATALOGUE AUDIT: every draft engraving product has houseProductKind 'engraving' and a real positive startingPrice", () => {
  assert.ok(ENGRAVING_CATALOGUE_DRAFT.length > 0);
  for (const product of ENGRAVING_CATALOGUE_DRAFT) {
    assert.equal(product.houseProductKind, "engraving", `${product.slug}: expected houseProductKind "engraving"`);
    assert.ok(
      typeof product.startingPrice === "number" && product.startingPrice > 0,
      `${product.slug}: expected a real positive startingPrice, got ${product.startingPrice}`,
    );
    assert.equal(product.status, "draft", `${product.slug}: must stay draft pending owner physical-sample approval`);
  }
});
