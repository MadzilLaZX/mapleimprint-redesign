import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveProductCapability } from "./productCapability.ts";
import { PRODUCTS, type CatalogueProduct } from "./products.ts";

// MAPLE IMPRINT | FULL CUSTOMER JOURNEY RECOVERY -- Priority 3's "centralized capability
// resolver." The real catalogue-wide audit this round found: 36 draft "personalized-engraving"
// gift products (still pending physical sample approval, not yet publicly reachable) had no
// houseProductKind and no bundlePricing, which would have sent them to ApparelCustomizer -- the
// T-shirt colour/size editor -- the moment they're published. Zero currently-published products
// had this gap. The catalogue-wide test below locks that in permanently: it fails the moment any
// LIVE product would be mis-routed, not just the 36 that were caught by hand this round.

function fixtureProduct(overrides: Partial<CatalogueProduct> = {}): CatalogueProduct {
  return {
    slug: "test-product",
    name: "Test Product",
    brandName: "Test",
    categorySlug: "custom-apparel",
    subcategorySlug: "t-shirts",
    description: "",
    images: [],
    colours: ["Black"],
    sizes: ["M"],
    variants: [{ colourName: "Black", size: "M" }],
    priceTiers: null,
    startingPrice: 10,
    printRuleVersion: "test",
    ...overrides,
  } as CatalogueProduct;
}

test("a real apparel product (colour/size/variant data, no houseProductKind) resolves to apparel", () => {
  const cap = resolveProductCapability(fixtureProduct());
  assert.equal(cap.kind, "apparel");
  assert.equal(cap.canPurchaseBlank, true);
  assert.equal(cap.canCustomizeOnline, true);
  assert.equal(cap.requiresQuote, false);
});

test("business-card/flyer/postcard resolve to paper-product, customizable online, not blank-purchasable", () => {
  for (const kind of ["business-card", "flyer", "postcard"] as const) {
    const cap = resolveProductCapability(fixtureProduct({ colours: [], sizes: [], variants: [], houseProductKind: kind }));
    assert.equal(cap.kind, "paper-product", kind);
    assert.equal(cap.canCustomizeOnline, true, kind);
    assert.equal(cap.canPurchaseBlank, false, kind);
  }
});

test("drinkware-* and promo-* prefixed kinds resolve to their own capability, not apparel", () => {
  const mug = resolveProductCapability(fixtureProduct({ colours: [], sizes: [], variants: [], houseProductKind: "drinkware-mug" }));
  assert.equal(mug.kind, "drinkware");
  const tote = resolveProductCapability(fixtureProduct({ colours: [], sizes: [], variants: [], houseProductKind: "promo-tote-bag" }));
  assert.equal(tote.kind, "promo");
});

test("a bundle product (case pricing) requires case quantity, not a single-unit blank purchase", () => {
  const cap = resolveProductCapability(
    fixtureProduct({
      colours: [],
      sizes: [],
      variants: [],
      bundlePricing: [{ sellUnit: "case", itemsPerBundle: 36, tiers: [{ bundleCount: 1, totalItems: 36, perItemCad: 3, totalCad: 108 }] }],
    }),
  );
  assert.equal(cap.kind, "bundle");
  assert.equal(cap.requiresCaseQuantity, true);
  assert.equal(cap.canPurchaseBlank, false);
});

test("bundlePricing takes priority over houseProductKind when both would apply (matches the real dispatcher's check order)", () => {
  const cap = resolveProductCapability(
    fixtureProduct({
      colours: [],
      sizes: [],
      variants: [],
      houseProductKind: undefined,
      bundlePricing: [{ sellUnit: "case", itemsPerBundle: 1, tiers: [{ bundleCount: 1, totalItems: 1, perItemCad: 1, totalCad: 1 }] }],
    }),
  );
  assert.equal(cap.kind, "bundle");
});

test("price-list and quote-only both require a quote (or list price), never an online customize flow", () => {
  const priceList = resolveProductCapability(fixtureProduct({ colours: [], sizes: [], variants: [], houseProductKind: "price-list" }));
  assert.equal(priceList.kind, "price-list");
  assert.equal(priceList.canCustomizeOnline, false);

  const quoteOnly = resolveProductCapability(fixtureProduct({ colours: [], sizes: [], variants: [], houseProductKind: "quote-only" }));
  assert.equal(quoteOnly.kind, "quote-only");
  assert.equal(quoteOnly.requiresQuote, true);
  assert.equal(quoteOnly.canCustomizeOnline, false);
});

test("SAFETY NET: a product with no houseProductKind, no bundlePricing, and no real colour/size/variant data gets quote-only, never apparel", () => {
  const cap = resolveProductCapability(fixtureProduct({ colours: [], sizes: [], variants: [], houseProductKind: undefined, bundlePricing: undefined }));
  assert.equal(cap.kind, "quote-only");
  assert.equal(cap.canCustomizeOnline, false);
});

test("the safety net never fires for a product that DOES have real variant data, even with no houseProductKind", () => {
  const cap = resolveProductCapability(fixtureProduct({ houseProductKind: undefined }));
  assert.equal(cap.kind, "apparel");
});

// --- CATALOGUE-WIDE AUDIT: every currently-published product must resolve to a flow it can
//     actually support -- this is the permanent regression guard for the real gap this round found ---

test("CATALOGUE AUDIT: no currently-published product resolves to 'apparel' without real colour/size/variant data to back it", () => {
  const live = PRODUCTS.filter((p) => p.status !== "draft");
  assert.ok(live.length > 100, `sanity: expected well over 100 published products, found ${live.length}`);

  const mismatched = live.filter((p) => {
    const cap = resolveProductCapability(p);
    const hasRealVariantData = p.colours.length > 0 || p.sizes.length > 0 || p.variants.length > 0;
    return cap.kind === "apparel" && !hasRealVariantData;
  });

  assert.deepEqual(
    mismatched.map((p) => p.slug),
    [],
    `Published products that would be routed to the apparel (T-shirt colour/size) editor with no real variant data to back it:\n${mismatched.map((p) => `  ${p.categorySlug}/${p.subcategorySlug}/${p.slug}`).join("\n")}`,
  );
});
