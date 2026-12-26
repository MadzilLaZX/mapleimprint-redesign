import { test } from "node:test";
import assert from "node:assert/strict";
import { familyFor, decorationProfileFor } from "./productDecorationProfile.ts";
import { ENGRAVING_CATALOGUE_DRAFT } from "../houseProducts/engravingCatalogDraft.ts";

test("personalized-engraving maps to the generic 'accessory' family, not the 'tee' default fallback", () => {
  // Before this fix, this categorySlug had no explicit branch in familyFor() and silently fell
  // through to "tee" -- the same misrouting bug class already fixed once for stickers. Locking
  // this in directly so a future refactor of familyFor() can't quietly reintroduce it.
  assert.equal(familyFor("personalized-engraving", "sublimation-gifts"), "accessory");
});

test("decorationProfileFor a personalized-engraving product offers exactly one STANDARD location (front) -- the same honest generic treatment as other photo-less gift products", () => {
  const profile = decorationProfileFor("personalized-engraving", "sublimation-gifts", false);
  const standard = profile.locations.filter((l) => l.status === "STANDARD");
  assert.deepEqual(standard.map((l) => l.id), ["front"]);
});

// Round 4 Phase 12: categorySlug "personalized-engraving"/subcategorySlug "kitchen-gifts" (etc.)
// is NOT exclusive to the 28 draft laser-engraving products -- jotoGiftsCatalog.ts's real, LIVE
// sublimation gift products share that exact same category/subcategory space. These tests lock in
// that the two are disambiguated by productSlug, never by category/subcategory alone.

test("a real draft engraving product slug maps to the 'engraving' family, even though its category/subcategory is shared with live Joto products", () => {
  const sample = ENGRAVING_CATALOGUE_DRAFT.find((p) => p.categorySlug === "personalized-engraving");
  assert.ok(sample, "expected at least one draft engraving product on categorySlug personalized-engraving");
  assert.equal(familyFor(sample!.categorySlug, sample!.subcategorySlug, sample!.slug), "engraving");
});

test("a real LIVE Joto sublimation product on the exact same category/subcategory is NOT hijacked into the 'engraving' family just because productSlug is passed", () => {
  // sublimation-pot-coaster-bottle-shaped-pack-6: categorySlug "personalized-engraving",
  // subcategorySlug "kitchen-gifts" -- the same category/subcategory a real draft engraving
  // product (M1-xxx) also uses, but it's a different, live, bundlePricing-based product.
  assert.equal(
    familyFor("personalized-engraving", "kitchen-gifts", "sublimation-pot-coaster-bottle-shaped-pack-6"),
    "accessory",
  );
});

test("every real draft engraving product slug maps to 'engraving', regardless of which categorySlug/subcategorySlug it happens to carry", () => {
  for (const product of ENGRAVING_CATALOGUE_DRAFT) {
    assert.equal(
      familyFor(product.categorySlug, product.subcategorySlug, product.slug),
      "engraving",
      `${product.slug}: expected family "engraving"`,
    );
  }
});

test("decorationProfileFor a draft engraving product offers exactly one REVIEW_REQUIRED location ('engraving-face'), never STANDARD (no confirmed physical zone exists yet)", () => {
  const sample = ENGRAVING_CATALOGUE_DRAFT[0];
  const profile = decorationProfileFor(sample.categorySlug, sample.subcategorySlug, false, sample.slug);
  assert.equal(profile.family, "engraving");
  assert.deepEqual(profile.locations.map((l) => l.id), ["engraving-face"]);
  assert.equal(profile.locations[0].status, "REVIEW_REQUIRED");
  assert.equal(profile.locations.filter((l) => l.status === "STANDARD").length, 0);
});

test("jackets-outerwear maps to its own 'jacket' family, not 'hoodie'", () => {
  // Before this fix, jackets shared "hoodie" and incorrectly inherited "Hood" and "Pocket" as
  // decoration locations -- most jackets have neither.
  assert.equal(familyFor("custom-apparel", "jackets-outerwear"), "jacket");
});

test("the jacket family offers front/back/chest/sleeve/neck locations but never Hood or Pocket", () => {
  const profile = decorationProfileFor("custom-apparel", "jackets-outerwear", true);
  const ids = profile.locations.map((l) => l.id);
  assert.ok(!ids.includes("hood"), "jackets must not offer a Hood decoration location");
  assert.ok(!ids.includes("pocket"), "jackets must not offer a Pocket decoration location");
  // Still gets the same real STANDARD locations hoodies/tees have -- this is a narrower location
  // LIST, not a downgrade in print-area quality.
  const standard = profile.locations.filter((l) => l.status === "STANDARD");
  assert.deepEqual(standard.map((l) => l.id), ["front", "back", "left-chest"]);
});

test("hoodies-sweatshirts still maps to 'hoodie' and keeps Hood/Pocket -- the split didn't remove them from the garment that actually has both", () => {
  assert.equal(familyFor("custom-apparel", "hoodies-sweatshirts"), "hoodie");
  const ids = decorationProfileFor("custom-apparel", "hoodies-sweatshirts", true).locations.map((l) => l.id);
  assert.ok(ids.includes("hood"));
  assert.ok(ids.includes("pocket"));
});
