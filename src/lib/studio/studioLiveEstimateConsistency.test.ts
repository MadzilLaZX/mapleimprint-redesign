import { test } from "node:test";
import assert from "node:assert/strict";
import { blankUnitPrice, calculateCustomizePrice, chartForFamily, floorPrintingSubtotal } from "./pricing.ts";
import type { CatalogueProduct } from "@/lib/products.ts";

// Round 6 Phase 7: the Final Report flagged "whether the price shown while designing a product
// always exactly matches the price charged at checkout" as not yet independently re-audited for
// apparel/headwear. StudioClient.tsx's own live `priceBreakdown` IIFE cannot be imported here --
// it's inline in a .tsx file, and this project's test runner cannot load .tsx at all (confirmed
// elsewhere in this codebase, e.g. ProductImage.tsx's own header comment) -- and deliberately NOT
// extracted into a shared function by this test, per this round's own explicit instruction not to
// modify approved live pricing logic just to make it testable. Instead, this reproduces
// StudioClient's own documented formula (blankSubtotal + designFee + printingSubtotal, via the
// exact same floorPrintingSubtotal()/chartForFamily() calls, read verbatim from its source at
// src/components/studio/StudioClient.tsx around line 1684) against calculateCustomizePrice() --
// the real, already-tested, authoritative checkout recompute (priceCartItem.ts's CUSTOM branch) --
// using only exported, already-public pricing.ts functions. Zero production files changed for
// this test to exist.

function apparelProduct(overrides: Partial<CatalogueProduct> = {}): CatalogueProduct {
  return {
    slug: "test-tee",
    name: "Test Tee",
    brandName: "TestBrand",
    categorySlug: "custom-apparel",
    subcategorySlug: "t-shirts",
    description: "",
    images: [],
    colours: ["Black"],
    sizes: ["M"],
    variants: [{ colourName: "Black", size: "M" }],
    priceTiers: [{ minQty: 1, maxQty: null, pricePerUnit: 31.33 }],
    startingPrice: 31.33,
    printRuleVersion: "v1",
    ...overrides,
  } as CatalogueProduct;
}

function headwearProduct(overrides: Partial<CatalogueProduct> = {}): CatalogueProduct {
  return apparelProduct({
    slug: "test-cap",
    name: "Test Cap",
    categorySlug: "hats-accessories",
    subcategorySlug: "caps",
    startingPrice: 24.99,
    ...overrides,
  });
}

/** Reproduces StudioClient.tsx's `priceBreakdown` formula exactly (see that file, ~line 1684):
 *  blankSubtotal = unitBasePrice * quantity; printingSubtotal = floorPrintingSubtotal(chart,
 *  quantity, locations); total = blankSubtotal + designFee + printingSubtotal. `unitBasePrice`
 *  here stands in for `snapshot.unitBasePrice` -- the FROZEN blank price captured when the design
 *  was created -- which is `blankUnitPrice(product)` AT THAT TIME. Passing a DIFFERENT
 *  `unitBasePrice` than the product's current `blankUnitPrice()` simulates a catalogue price
 *  change between design time and checkout time. */
function studioLiveEstimateTotal(
  product: CatalogueProduct,
  unitBasePrice: number,
  quantity: number,
  locations: number,
  designFee = 0,
): number | null {
  const chart = chartForFamily(product.categorySlug, product.subcategorySlug);
  if (!chart) return null;
  const blankSubtotal = Math.round(unitBasePrice * quantity * 100) / 100;
  const printingSubtotal = floorPrintingSubtotal(chart, quantity, locations);
  return Math.round((blankSubtotal + designFee + printingSubtotal) * 100) / 100;
}

for (const [label, product] of [
  ["apparel", apparelProduct()],
  ["headwear", headwearProduct()],
] as const) {
  test(`${label}: Studio's live estimate matches checkout's authoritative recompute when the catalogue price hasn't changed since design time (qty 1, 1 location)`, () => {
    const blank = blankUnitPrice(product);
    assert.notEqual(blank, null, "fixture must resolve a real blank price");
    const studioEstimate = studioLiveEstimateTotal(product, blank!, 1, 1);
    const checkoutTotal = calculateCustomizePrice(product, 1, 1)?.total;
    assert.equal(studioEstimate, checkoutTotal);
  });

  test(`${label}: still match at a higher quantity that crosses a chart tier boundary, and with 2 print locations`, () => {
    const blank = blankUnitPrice(product);
    const studioEstimate = studioLiveEstimateTotal(product, blank!, 25, 2);
    const checkoutTotal = calculateCustomizePrice(product, 25, 2)?.total;
    assert.equal(studioEstimate, checkoutTotal);
  });

  test(`${label}: DELIBERATELY diverge when the catalogue's blank price changed since the design was frozen -- this is checkout's intended, documented anti-tampering behavior, not a bug`, () => {
    const blank = blankUnitPrice(product);
    const staleFrozenPrice = blank! + 10; // simulates a price increase after the customer started designing
    const studioEstimateAtOldPrice = studioLiveEstimateTotal(product, staleFrozenPrice, 10, 1);
    const checkoutTotal = calculateCustomizePrice(product, 10, 1)?.total;
    assert.notEqual(
      studioEstimateAtOldPrice,
      checkoutTotal,
      "checkout must charge the CURRENT catalogue price, never a frozen one a customer's browser could have controlled -- if this ever starts passing, checkout has stopped recomputing from the real product and a real price-tampering gap has reopened",
    );
  });
}
