import { test } from "node:test";
import assert from "node:assert/strict";
import { familyFor, decorationProfileFor, parsePrintSpecsSizeIn } from "./productDecorationProfile.ts";
import { ENGRAVING_CATALOGUE_DRAFT } from "../houseProducts/engravingCatalogDraft.ts";
import { PRODUCTS } from "../products.ts";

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

// Round 5C Phase 4: the 8 price-list subcategories (restaurant menus, stationery, marketing
// cards/handouts, invitations, wedding stationery, greeting cards, tickets, certificates) that
// previously had no explicit familyFor() branch and silently fell through to "tee".

for (const sub of [
  "restaurant-menus",
  "marketing-cards-handouts",
  "invitations",
  "wedding-stationery",
  "greeting-cards",
  "tickets",
  "certificates-awards",
]) {
  test(`business-printing/events-invitations "${sub}" maps to the generic 'sheet' family, not 'tee'`, () => {
    assert.equal(familyFor("business-printing", sub), "sheet");
  });
}

test('business-printing "stationery" maps to \'sheet\'', () => {
  assert.equal(familyFor("business-printing", "stationery"), "sheet");
});

test("CRITICAL: gifts-promo \"stationery\" (promotional pens/notebooks) is NOT hijacked into the 'sheet' family -- \"stationery\" is a real subcategorySlug under BOTH business-printing and gifts-promo, and only the business-printing one means a flat printed sheet", () => {
  assert.equal(familyFor("gifts-promo", "stationery"), "accessory");
});

test("decorationProfileFor a 'sheet' product offers exactly one STANDARD location (sheet-front) and one REVIEW_REQUIRED location (sheet-back), same precedent as card-front/card-back", () => {
  const profile = decorationProfileFor("business-printing", "stationery", false);
  assert.equal(profile.family, "sheet");
  const standard = profile.locations.filter((l) => l.status === "STANDARD");
  assert.deepEqual(standard.map((l) => l.id), ["sheet-front"]);
  const review = profile.locations.filter((l) => l.status === "REVIEW_REQUIRED");
  assert.deepEqual(review.map((l) => l.id), ["sheet-back"]);
});

test("REAL CATALOGUE AUDIT: every live price-list product in one of the 8 newly-mapped subcategories resolves to the 'sheet' family", () => {
  const targetSubs = new Set([
    "restaurant-menus",
    "stationery",
    "marketing-cards-handouts",
    "invitations",
    "wedding-stationery",
    "greeting-cards",
    "tickets",
    "certificates-awards",
  ]);
  const matches = PRODUCTS.filter(
    (p) =>
      p.status !== "draft" &&
      p.houseProductKind === "price-list" &&
      (p.categorySlug === "business-printing" || p.categorySlug === "events-invitations") &&
      targetSubs.has(p.subcategorySlug),
  );
  assert.ok(matches.length > 0, "expected at least one live price-list product in these subcategories");
  for (const p of matches) {
    assert.equal(familyFor(p.categorySlug, p.subcategorySlug), "sheet", `${p.slug} should map to 'sheet'`);
  }
});

test("parsePrintSpecsSizeIn parses the catalogue's real '{width}\" × {height}\"' format", () => {
  assert.deepEqual(parsePrintSpecsSizeIn('3.5" × 2"'), { widthIn: 3.5, heightIn: 2 });
  assert.deepEqual(parsePrintSpecsSizeIn('8.5" × 11"'), { widthIn: 8.5, heightIn: 11 });
  assert.deepEqual(parsePrintSpecsSizeIn('9.5" × 4.125"'), { widthIn: 9.5, heightIn: 4.125 });
});

test("parsePrintSpecsSizeIn returns null (never a guess) for missing or unrecognized input", () => {
  assert.equal(parsePrintSpecsSizeIn(undefined), null);
  assert.equal(parsePrintSpecsSizeIn(""), null);
  assert.equal(parsePrintSpecsSizeIn("Varies by order"), null);
  assert.equal(parsePrintSpecsSizeIn("0\" × 5\""), null);
});

test("REAL CATALOGUE AUDIT: every live price-list product whose family actually NEEDS a parsed size (card/postcard/flyer/poster/sticker/sheet) has one -- if this ever fails, the Studio entry point must fall back honestly, never guess a wrong size", () => {
  // Deliberately excluded -- these map to families with their own fixed, non-printSpecs-driven
  // size (real apparel print area / real mug wrap / customer-chosen-on-the-page banner size), so
  // they never call parsePrintSpecsSizeIn at all. Confirmed: none of these five has a
  // printSpecs.size in the catalogue (signs-banners' own size varies by the option the customer
  // picks, not a fixed catalogue spec; the two "custom-*" entries are the client's own generic
  // bulk apparel/mug service listings, not flat sheets).
  const exemptFamilies = new Set(["retractable-banners", "yard-signs", "foam-board-signs", "custom-cotton-t-shirts", "custom-ceramic-mugs"]);
  const priceListProducts = PRODUCTS.filter(
    (p) => p.status !== "draft" && p.houseProductKind === "price-list" && !exemptFamilies.has(p.slug),
  );
  assert.ok(priceListProducts.length > 0);
  for (const p of priceListProducts) {
    const parsed = parsePrintSpecsSizeIn(p.printSpecs?.size);
    assert.ok(parsed, `${p.slug} has an unparseable printSpecs.size: ${p.printSpecs?.size}`);
  }
});
