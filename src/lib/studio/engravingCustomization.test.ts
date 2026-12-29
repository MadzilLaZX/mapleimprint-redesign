import { test } from "node:test";
import assert from "node:assert/strict";
import { isEngravingProduct, engravingConfigFor, calculateEngravingTotalCents, isUnverifiedEngravingDimensionProduct } from "./engravingCustomization.ts";
import { ENGRAVING_CATALOGUE_DRAFT } from "../houseProducts/engravingCatalogDraft.ts";
import { PRODUCTS } from "@/lib/products.ts";

test("isEngravingProduct: true for categorySlug 'personalized-engraving'", () => {
  assert.equal(isEngravingProduct({ categorySlug: "personalized-engraving" }), true);
});

test("isEngravingProduct: false for every other category, including the catalogue's own outlier ('gifts-promo')", () => {
  assert.equal(isEngravingProduct({ categorySlug: "gifts-promo" }), false);
  assert.equal(isEngravingProduct({ categorySlug: "wall-arts" }), false);
  assert.equal(isEngravingProduct({ categorySlug: "drinkware" }), false);
});

test("engravingConfigFor: returns a single 'engraving-face' location, requiresQuote true (routes through Request a Quote, per docs/ROUND-5C-REQUIREMENTS.md's 'personalized engraving quotation'), for a real engraving category", () => {
  assert.deepEqual(engravingConfigFor({ categorySlug: "personalized-engraving" }), {
    locations: ["engraving-face"],
    requiresQuote: true,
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

// Round 5B Section 05: these 18 live products reuse the generic apparel-sized "front"/"back"
// print area as an arbitrary design canvas -- there is no verified per-product engraving-zone
// dimension on file for any of them, matching round4b-acceptance-requirements.md's own finding.
test("isUnverifiedEngravingDimensionProduct: true for the engraving- slug prefix, matching BundleConfigurator's own isLaserEngravingGift convention", () => {
  assert.equal(isUnverifiedEngravingDimensionProduct("engraving-passport-holder"), true);
  assert.equal(isUnverifiedEngravingDimensionProduct("engraving-bamboo-cutting-board"), true);
});

test("isUnverifiedEngravingDimensionProduct: false for a real catalogue product with its own confirmed print-area geometry (ordinary apparel)", () => {
  assert.equal(isUnverifiedEngravingDimensionProduct("allpro-men-s-pro-lock-performance-t-shirt"), false);
});

test("REAL CATALOGUE AUDIT: every live product whose slug starts with 'engraving-' is flagged by isUnverifiedEngravingDimensionProduct -- the 18 products this fix is actually about", () => {
  const liveEngravingProducts = PRODUCTS.filter((p) => p.slug.startsWith("engraving-") && p.status !== "draft");
  assert.ok(liveEngravingProducts.length > 0, "sanity-check: the real catalogue must have at least one live engraving- product for this test to mean anything");
  for (const product of liveEngravingProducts) {
    assert.ok(isUnverifiedEngravingDimensionProduct(product.slug), `${product.slug}: expected to be flagged as an unverified-dimension product`);
  }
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
