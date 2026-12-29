import { test } from "node:test";
import assert from "node:assert/strict";
import { blankUnitPrice, calculateCustomizePrice, calculateMugDecorationPrice, catalogueDisplayPrice, resolveProductPriceStatus, chartForFamily, floorPrintingSubtotal } from "./pricing.ts";
import { PRODUCTS, type CatalogueProduct } from "@/lib/products.ts";
import { SHOP_PRODUCTS } from "@/lib/shopProducts.ts";

// No test file existed for this module at all before this round, despite it being the pricing
// engine behind the product-detail page, "Buy It Blank", Studio's live total, and
// priceCartItem.ts's authoritative checkout recompute -- found while fixing a real storefront bug
// (catalogueDisplayPrice, below). These lock in the EXISTING, already-approved margin/rounding/
// printing-chart behavior (blankUnitPrice, calculateCustomizePrice, calculateMugDecorationPrice)
// so this round's changes can prove they never touched it, plus full coverage of the new function.

function tee(overrides: Partial<CatalogueProduct> = {}): CatalogueProduct {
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

function houseProduct(overrides: Partial<CatalogueProduct> = {}): CatalogueProduct {
  return {
    slug: "test-house-item",
    name: "Test House Item",
    brandName: "Maple Imprint",
    categorySlug: "gifts-promo",
    subcategorySlug: "bags",
    description: "",
    images: [],
    colours: [],
    sizes: [],
    variants: [],
    priceTiers: null,
    startingPrice: 2.82,
    printRuleVersion: "house-v1",
    houseProductKind: "promo-tote-bag",
    ...overrides,
  } as CatalogueProduct;
}

// --- blankUnitPrice: existing behavior, locked in unchanged ---

test("blankUnitPrice: subtracts the apparel chart's first-location cost (qty-1 tier, $20) from startingPrice", () => {
  const product = tee({ startingPrice: 31.33, priceTiers: [{ minQty: 1, maxQty: null, pricePerUnit: 31.33 }] });
  assert.equal(blankUnitPrice(product), 11.33);
});

test("blankUnitPrice: headwear family uses the headwear chart's first-location cost ($12), not the apparel chart's ($20)", () => {
  const cap: CatalogueProduct = { ...tee(), subcategorySlug: "caps", startingPrice: 24.5 };
  assert.equal(blankUnitPrice(cap), 12.5);
});

test("blankUnitPrice: returns null when priceTiers is null, even if startingPrice is set", () => {
  const product = tee({ priceTiers: null, startingPrice: 20 });
  assert.equal(blankUnitPrice(product), null);
});

test("blankUnitPrice: returns null when startingPrice is null", () => {
  const product = tee({ startingPrice: null });
  assert.equal(blankUnitPrice(product), null);
});

test("blankUnitPrice: a mug (no apparel-shaped chart) returns startingPrice unchanged, even with real priceTiers", () => {
  const mug: CatalogueProduct = { ...tee(), subcategorySlug: "mugs", categorySlug: "drinkware", startingPrice: 9.99, priceTiers: [{ minQty: 1, maxQty: null, pricePerUnit: 9.99 }] };
  assert.equal(blankUnitPrice(mug), 9.99);
});

// Round 5 Phase 3: a `houseProductKind: "price-list"` product's `priceTiers` is its OWN quantity-
// discount ladder (e.g. $0.39/unit for loyalty cards), never catalogue-engine's apparel-chart
// output -- subtracting the chart's $20 first-location cost from a $0.39 price-list starting price
// produced a genuinely negative "blank" price before this guard, which calculateCustomizePrice()
// then used to compute a negative checkout total at higher quantities (see priceCartItem.test.ts's
// "real price-list house product" security test for the full confirmed exploit chain).
test("blankUnitPrice: a price-list house product returns null, never subtracts the apparel chart from its own price-list starting price", () => {
  const loyaltyCards = tee({
    categorySlug: "business-printing",
    subcategorySlug: "stationery",
    houseProductKind: "price-list",
    startingPrice: 0.39,
    priceTiers: [{ minQty: 100, maxQty: 199, pricePerUnit: 0.39, orderTotal: 39 }],
  });
  assert.equal(blankUnitPrice(loyaltyCards), null);
  assert.equal(calculateCustomizePrice(loyaltyCards, 100, 1), null, "must never reach the apparel chart at all, at any quantity");
});

// --- calculateCustomizePrice: existing behavior, locked in unchanged ---

test("calculateCustomizePrice: one print location at qty 1 reproduces the task's own worked example ($11.33 blank + $20 = $31.33)", () => {
  const product = tee({ startingPrice: 31.33, priceTiers: [{ minQty: 1, maxQty: null, pricePerUnit: 31.33 }] });
  const result = calculateCustomizePrice(product, 1, 1);
  assert.equal(result?.blankUnitPrice, 11.33);
  assert.equal(result?.printingSubtotal, 20);
  assert.equal(result?.designFee, 0, "no automatic design fee for a standard self-service order -- the double-charge bug this file's header documents fixing");
  assert.equal(result?.total, 31.33);
});

test("calculateCustomizePrice: two print locations adds exactly one additional-location charge, not a second first-location charge", () => {
  const product = tee({ startingPrice: 31.33, priceTiers: [{ minQty: 1, maxQty: null, pricePerUnit: 31.33 }] });
  const result = calculateCustomizePrice(product, 1, 2);
  // $11.33 blank + $20 first + $5 additional = $36.33, matching the task's own Front+Back example.
  assert.equal(result?.total, 36.33);
});

test("calculateCustomizePrice: quantity tier changes the chart rate used -- qty 3 uses the 3-10 tier ($18 first, $4.50 additional), not the qty 1-2 tier", () => {
  const product = tee({ startingPrice: 31.33, priceTiers: [{ minQty: 1, maxQty: null, pricePerUnit: 31.33 }] });
  const result = calculateCustomizePrice(product, 3, 1);
  assert.equal(result?.quantityTierLabel, "3-10");
  assert.equal(result?.chartFirstLocationCost, 18);
  // blank($11.33) + first($18) = $29.33/unit; the task's own Test D worked example.
  assert.equal(result?.blankUnitPrice, 11.33);
  const perUnit = Math.round((result!.total / 3) * 100) / 100;
  assert.equal(perUnit, 29.33);
});

test("calculateCustomizePrice: returns null for a family with no apparel-shaped chart (e.g. mugs)", () => {
  const mug: CatalogueProduct = { ...tee(), subcategorySlug: "mugs", categorySlug: "drinkware" };
  assert.equal(calculateCustomizePrice(mug, 1, 1), null);
});

// Round 5 Phase 3 follow-up: found via the new exhaustive catalogue-wide scan below, NOT by hand --
// same discovery method as the real bundle-pricing (11oz mug) bug this round already fixed. A
// low-blank-price product crossing the 10->11 quantity-tier boundary (apparel chart: $18/unit
// first-location cost drops to $15) previously had its TOTAL decrease, because the chart's own
// rate drop ($3/unit) outweighs what 1 extra unit's own blank+printing cost adds back, at any
// blank price under $15. Confirmed against the REAL live catalogue entry before being fixed.
test("calculateCustomizePrice: REGRESSION -- ordering 11 units must never cost less in total than ordering 10, even though the per-unit chart rate drops at that boundary", () => {
  const product = tee({ startingPrice: 33.99, priceTiers: [{ minQty: 1, maxQty: null, pricePerUnit: 33.99 }] });
  assert.equal(calculateCustomizePrice(product, 1, 1)?.blankUnitPrice, 13.99, "sanity-check this fixture matches the real product's blank price");
  const at10 = calculateCustomizePrice(product, 10, 1);
  const at11 = calculateCustomizePrice(product, 11, 1);
  assert.ok(at10 && at11);
  assert.ok(
    at11!.total >= at10!.total,
    `11 units ($${at11!.total}) must cost at least as much in total as 10 units ($${at10!.total}) -- before this fix it was $318.89 vs $319.90`,
  );
});

// Round 5B Section 09: the owner's own directive asked to re-examine the monotonic floor's
// commercial side effects, not just its monotonicity -- the floor is CORRECT (it must never let
// the total decrease), but it necessarily means the first few quantities inside a new tier pay an
// effective per-unit printing rate well above that tier's own nominal, displayed rate. Pinning
// down the real magnitude with concrete numbers (not hand-waving "a few dollars") so this is a
// documented, disclosed tradeoff rather than a silent one.
test("floorPrintingSubtotal: DISCLOSED COMMERCIAL SIDE EFFECT -- the first unit of the apparel chart's 71-99 tier pays $201 more printing cost than its own nominal $9/unit rate implies ($840 floored vs $639 naive)", () => {
  const chart = chartForFamily("custom-apparel", "t-shirts")!;
  assert.ok(chart);
  const naive71 = 9.0 * 71; // this tier's own nominal first-location rate x quantity
  assert.equal(naive71, 639);
  const floored71 = floorPrintingSubtotal(chart, 71, 1);
  assert.equal(floored71, 840, "floor must come from the 36-70 tier's own rate ($12) at its own max quantity (70): 12 * 70 = 840");
  assert.equal(floored71 - naive71, 201, "a $201 gap between the tier's displayed nominal rate and what this quantity actually pays -- far more than \"a few dollars\"");
  // Effective per-unit rate a customer ordering exactly 71 units actually pays for printing,
  // despite the tier label reading "$9.00" per unit:
  assert.equal(Math.round((floored71 / 71) * 100) / 100, 11.83);
});

test("floorPrintingSubtotal: the 11oz-mug-equivalent apparel boundary (qty 11, tier drops $18 -> $15) has a smaller but still real $15 gap, and the plateau is exactly 2 units wide (11 and 12 both floor to $180)", () => {
  const chart = chartForFamily("custom-apparel", "t-shirts")!;
  const at11 = floorPrintingSubtotal(chart, 11, 1);
  const at12 = floorPrintingSubtotal(chart, 12, 1);
  const at13 = floorPrintingSubtotal(chart, 13, 1);
  assert.equal(at11, 180, "floored by the 3-10 tier's own rate ($18) at its own max quantity (10): 18 * 10 = 180");
  assert.equal(at11 - 15 * 11, 15, "the displayed $15/unit rate implies $165, but the real floored charge is $180 -- a $15 gap");
  assert.equal(at12, 180, "qty 12's naive value (15*12=180) already equals the floor -- the plateau ends here, not at 11");
  assert.ok(at13 > at12, "qty 13 must genuinely exceed the plateau, confirming it's a transient boundary effect, not a permanent flat rate");
});

test("floorPrintingSubtotal: StudioClient's live display and calculateCustomizePrice()'s checkout total now use the identical function, so they can never diverge at any boundary (closes the previously disclosed display gap)", () => {
  const product = tee({ startingPrice: 33.99, priceTiers: [{ minQty: 1, maxQty: null, pricePerUnit: 33.99 }] });
  const chart = chartForFamily(product.categorySlug, product.subcategorySlug)!;
  for (const qty of [2, 3, 10, 11, 12, 35, 36, 70, 71, 99, 100, 250]) {
    const checkout = calculateCustomizePrice(product, qty, 1);
    const liveEstimate = floorPrintingSubtotal(chart, qty, 1);
    assert.ok(checkout);
    assert.equal(liveEstimate, checkout!.printingSubtotal, `qty ${qty}: live estimate and checkout's real printingSubtotal must be identical`);
  }
});

// --- calculateMugDecorationPrice: existing behavior, locked in unchanged ---

test("calculateMugDecorationPrice: blank price is startingPrice unchanged, decoration is a separate additive line, never subtracted first", () => {
  const mug: CatalogueProduct = { ...tee(), subcategorySlug: "mugs", startingPrice: 9.99, priceTiers: [{ minQty: 1, maxQty: null, pricePerUnit: 9.99 }] };
  const result = calculateMugDecorationPrice(mug, 1, "one_side");
  assert.equal(result?.blankUnitPrice, 9.99);
  assert.equal(result?.decorationCostPerUnit, 10.0);
  assert.equal(result?.total, 19.99);
});

// --- catalogueDisplayPrice: the fix this round found and made ---

test("catalogueDisplayPrice: THE BUG THIS ROUND FOUND AND FIXED -- an apparel product's Shop display price is the BLANK price, not the chart-inclusive startingPrice", () => {
  // The task's own worked example: $11.33 blank + $20 first-print = $31.33 stored startingPrice.
  const product = tee({ startingPrice: 31.33, priceTiers: [{ minQty: 1, maxQty: null, pricePerUnit: 31.33 }] });
  assert.equal(catalogueDisplayPrice(product), 11.33, 'the Shop must show "From $11.33", not "From $31.33"');
});

test("catalogueDisplayPrice: a house product with no apparel priceTiers (business cards, stickers, mugs, tote bags) shows its startingPrice completely unchanged", () => {
  const businessCards = houseProduct({ houseProductKind: "business-card", startingPrice: 12.5 });
  assert.equal(catalogueDisplayPrice(businessCards), 12.5);
});

test("catalogueDisplayPrice: ROUND 4 BUG -- a bundlePricing (case/pack) product must show its NEW individual retail price, not the stale case/pack startingPrice", () => {
  // Real shape: the 11oz mug, case of 36 at $77.22 -- catalogueDisplayPrice() used to fall through
  // to the raw startingPrice ($77.22) for every bundlePricing product, since it has no
  // houseProductKind and priceTiers is null, same as a flat-priced house product. Every catalogue
  // listing surface (homepage featured, shop, category pages, search, structured data) calls this
  // function, so this bug would have shown "$77.22" everywhere except the product page itself,
  // which prices correctly through retailBundleEntryFor() directly.
  const mug = houseProduct({
    houseProductKind: undefined,
    startingPrice: 77.22,
    priceTiers: null,
    bundlePricing: [
      {
        sellUnit: "case",
        itemsPerBundle: 36,
        tiers: [
          { bundleCount: 1, totalItems: 36, perItemCad: null, totalCad: 77.22 },
          { bundleCount: 60, totalItems: 2160, perItemCad: 1.82, totalCad: 3931.2 },
        ],
      },
    ],
  });
  assert.equal(catalogueDisplayPrice(mug), 2.19, 'must show "From $2.19", never "From $77.22"');
});

test("catalogueDisplayPrice: a bundlePricing product excluded from conversion (bundleSoldAsWholeBundleOnly) keeps showing its real whole-pack price", () => {
  const starterPack = houseProduct({
    houseProductKind: undefined,
    startingPrice: 116.99,
    priceTiers: null,
    bundleSoldAsWholeBundleOnly: true,
    bundlePricing: [
      { sellUnit: "pack", itemsPerBundle: 36, tiers: [{ bundleCount: 1, totalItems: 36, perItemCad: null, totalCad: 116.99 }] },
    ],
  });
  assert.equal(catalogueDisplayPrice(starterPack), 116.99);
});

test("catalogueDisplayPrice: a bundlePricing product with per-option variants (e.g. 11oz/15oz) shows the FIRST option's individual price, matching the product page's own default selection", () => {
  const blackMug = houseProduct({
    houseProductKind: undefined,
    startingPrice: 124.2,
    priceTiers: null,
    productOptions: [{ name: "Size", values: ["11oz", "15oz"] }],
    bundlePricing: [
      {
        sellUnit: "case",
        itemsPerBundle: 36,
        appliesTo: "11oz",
        tiers: [{ bundleCount: 1, totalItems: 36, perItemCad: 3.45, totalCad: 124.2 }],
      },
      {
        sellUnit: "case",
        itemsPerBundle: 36,
        appliesTo: "15oz",
        tiers: [{ bundleCount: 1, totalItems: 36, perItemCad: 4.94, totalCad: 177.84 }],
      },
    ],
  });
  assert.equal(catalogueDisplayPrice(blackMug), 3.49); // $124.20 / 36 = $3.45 -> rounds up to $3.49
});

test("catalogueDisplayPrice: THE SECOND BUG THIS FIX HAD TO AVOID -- a cheap 'accessory'-family house product (tote bag) must never go negative", () => {
  // familyFor() maps gifts-promo to "accessory", and chartFor() gives "accessory" the APPAREL
  // chart for Studio print-AREA purposes -- a naive "always subtract chart[0].firstLocationCost"
  // fix would compute $2.82 - $20 = -$17.18 for this real product shape. Gating on
  // `priceTiers === null` (this product's real, correct state -- house products never have real
  // apparel priceTiers) avoids ever reaching that subtraction.
  const toteBag = houseProduct({ houseProductKind: "promo-tote-bag", startingPrice: 2.82, priceTiers: null });
  const result = catalogueDisplayPrice(toteBag);
  assert.equal(result, 2.82);
  assert.ok(result! > 0, "must never go negative");
});

test("catalogueDisplayPrice: null startingPrice stays null (genuinely unpriced, never coerced to $0 or fabricated)", () => {
  const product = tee({ startingPrice: null });
  assert.equal(catalogueDisplayPrice(product), null);
});

test("catalogueDisplayPrice: headwear (caps) also gets the correct chart subtracted, not the apparel one", () => {
  const cap: CatalogueProduct = { ...tee(), subcategorySlug: "caps", startingPrice: 24.5, priceTiers: [{ minQty: 1, maxQty: null, pricePerUnit: 24.5 }] };
  assert.equal(catalogueDisplayPrice(cap), 12.5);
});

test("catalogueDisplayPrice: never consumed by checkout -- priceCartItem.ts's BLANK branch still calls blankUnitPrice() directly, unaffected by this function's existence", () => {
  // This is a structural assertion, not a behavioral one: confirms the two functions are
  // independent exports and this file's fix did not alter blankUnitPrice's own signature/behavior
  // (covered by the tests above) -- the real guarantee checkout is unaffected comes from
  // priceCartItem.ts's source never importing catalogueDisplayPrice at all.
  const product = tee({ startingPrice: 31.33, priceTiers: [{ minQty: 1, maxQty: null, pricePerUnit: 31.33 }] });
  assert.equal(blankUnitPrice(product), 11.33);
  assert.equal(catalogueDisplayPrice(product), blankUnitPrice(product));
});

test("catalogueDisplayPrice: THE REGRESSION FOUND DURING THE SUPPLIER-PRICING-RECOVERY AUDIT -- a 'price-list' house product's OWN quantity-discount priceTiers must never be mistaken for an apparel chart", () => {
  // Real shape: business-printing/stationery items (letterhead, rack cards, business envelopes, ...)
  // are houseProductKind: "price-list" with a real, non-null priceTiers array of their OWN -- a
  // completely different structure (quantity-discount tiers for a flat print product) from
  // catalogue-engine's apparel chart output, despite sharing the same field name. "stationery"
  // isn't in familyFor()'s explicit mapping list, so it defaults to the "tee" family, which
  // chartFor() gives the apparel chart to -- the first version of this fix subtracted the apparel
  // chart's $20 first-location cost from a $0.39 starting price and displayed "From -$19.61" for
  // 28 real products before this test existed.
  const letterhead: CatalogueProduct = {
    ...tee(),
    categorySlug: "business-printing",
    subcategorySlug: "stationery",
    houseProductKind: "price-list",
    startingPrice: 0.39,
    priceTiers: [
      { minQty: 100, maxQty: 199, pricePerUnit: 0.39, orderTotal: 39 },
      { minQty: 200, maxQty: 499, pricePerUnit: 0.32, orderTotal: 64 },
      { minQty: 500, maxQty: null, pricePerUnit: 0.266, orderTotal: 133 },
    ],
  };
  const result = catalogueDisplayPrice(letterhead);
  assert.equal(result, 0.39, 'must show the real $0.39 starting price, never "From -$19.61"');
  assert.ok(result! > 0, "must never go negative");
});

test("catalogueDisplayPrice: a house product's own priceTiers is ignored for EVERY houseProductKind, not just price-list", () => {
  for (const kind of ["business-card", "sticker", "drinkware-mug", "promo-pen", "banner", "label", "poster"] as const) {
    const product: CatalogueProduct = {
      ...tee(),
      houseProductKind: kind,
      startingPrice: 1.5,
      priceTiers: [{ minQty: 1, maxQty: null, pricePerUnit: 1.5 }],
    };
    assert.equal(catalogueDisplayPrice(product), 1.5, `houseProductKind "${kind}" must never go through chart subtraction`);
  }
});

test("catalogueDisplayPrice: a genuine supplier apparel product (no houseProductKind) is unaffected by the houseProductKind fix -- still gets the chart subtraction", () => {
  const product = tee({ startingPrice: 31.33, priceTiers: [{ minQty: 1, maxQty: null, pricePerUnit: 31.33 }] });
  assert.equal(product.houseProductKind, undefined);
  assert.equal(catalogueDisplayPrice(product), 11.33);
});

test("catalogueDisplayPrice: DATABASE-WIDE INVARIANT -- no real catalogue product's display price is ever negative or zero when a price is shown at all", async () => {
  const { PRODUCTS } = await import("@/lib/products.ts");
  const offenders: { slug: string; price: number }[] = [];
  for (const p of PRODUCTS) {
    const price = catalogueDisplayPrice(p);
    if (price !== null && price <= 0) offenders.push({ slug: p.slug, price });
  }
  assert.deepEqual(offenders, [], `found ${offenders.length} product(s) with a non-positive display price`);
});

// --- resolveProductPriceStatus: the supplier-pricing-recovery audit's new classification ---

test("resolveProductPriceStatus: a priced product is always 'priced'", () => {
  const product = tee({ startingPrice: 31.33, priceTiers: [{ minQty: 1, maxQty: null, pricePerUnit: 31.33 }] });
  assert.equal(resolveProductPriceStatus(product), "priced");
});

test("resolveProductPriceStatus: houseProductKind 'quote-only' is a genuine, permanent quote_required decision", () => {
  const product = houseProduct({ houseProductKind: "quote-only", startingPrice: null, priceTiers: null });
  assert.equal(resolveProductPriceStatus(product), "quote_required");
});

test("resolveProductPriceStatus: houseProductKind 'price-list' is a genuine, permanent quote_required decision", () => {
  const product = houseProduct({ houseProductKind: "price-list", startingPrice: null, priceTiers: null });
  assert.equal(resolveProductPriceStatus(product), "quote_required");
});

test("resolveProductPriceStatus: bags/aprons/accessories under hats-accessories are quote_required by permanent architecture decision, never price_pending", () => {
  // Mirrors catalogue-engine's own route-map.mjs comment verbatim: these productTypes have no
  // client-provided print-cost chart at all -- not a sync gap that resolves on its own.
  for (const subcategorySlug of ["bags", "aprons", "accessories"]) {
    const product: CatalogueProduct = {
      ...tee(),
      categorySlug: "hats-accessories",
      subcategorySlug,
      startingPrice: null,
      priceTiers: null,
      houseProductKind: undefined,
    };
    assert.equal(resolveProductPriceStatus(product), "quote_required", `hats-accessories/${subcategorySlug} must be quote_required, not price_pending`);
  }
});

test("resolveProductPriceStatus: a genuine supplier product in a chart-eligible subcategory with no current price is price_pending, not quote_required", () => {
  // A real t-shirt/polo/hoodie/jacket/cap with no currently-resolvable cost (e.g. no currently-
  // orderable supplier offer as of the last sync) -- a genuine, currently-unresolved data gap that
  // may resolve on its own, not a permanent business decision.
  const product = tee({ startingPrice: null, priceTiers: null, houseProductKind: undefined });
  assert.equal(resolveProductPriceStatus(product), "price_pending");
});

test("resolveProductPriceStatus: caps/beanies (chart-eligible headwear) with no current price are price_pending, NOT the same hats-accessories category exemption as bags/aprons", () => {
  for (const subcategorySlug of ["caps", "beanies-toques"]) {
    const product: CatalogueProduct = {
      ...tee(),
      categorySlug: "hats-accessories",
      subcategorySlug,
      startingPrice: null,
      priceTiers: null,
      houseProductKind: undefined,
    };
    assert.equal(resolveProductPriceStatus(product), "price_pending", `hats-accessories/${subcategorySlug} is chart-eligible, must be price_pending`);
  }
});

// --- Regression case against the REAL, CURRENT catalogue data (not a fixture) -- the exact
// product from the reported bug screenshot: ALLPRO Men's Pro-Lock Performance T-Shirt was showing
// the chart-inclusive customized total on every discovery surface (Shop, homepage, subcategory
// grid) instead of the real blank price. The $ figures below track whatever this product's live
// supplier price currently is (last confirmed 2026-12-19: raw startingPrice $33.99, blank $13.99
// after the $20 first-location apparel-chart subtraction) -- a genuine supplier re-sync moving
// this number is expected over time and NOT a reason to treat this test as broken; update both
// figures deliberately when that happens (see the SHOP_PRODUCTS.find() assertion below, which
// fails loudly if the product disappears rather than skipping the check).

test("REGRESSION: ALLPRO Men's Pro-Lock Performance T-Shirt shows its real blank price on every discovery surface, not the customized chart-inclusive total", () => {
  const id = "custom-apparel-t-shirts-allpro-men-s-pro-lock-performance-t-shirt";
  const product = SHOP_PRODUCTS.find((p) => p.id === id);
  assert.ok(product, `expected to find "${id}" in the live catalogue (SHOP_PRODUCTS) -- if this product was renamed or removed, update this regression test's id, don't delete the test`);
  assert.equal(
    product!.startingPrice,
    13.99,
    `Shop/homepage must display the real blank price ($13.99 as of the last supplier sync), not the chart-inclusive customized total`,
  );
});

// --- Round 5 Phase 3 follow-up: catalogue-wide exhaustive check for calculateCustomizePrice(),
// the same exhaustive-scan treatment Phase 3 already gave bundleTotalPrice() after the real
// 11oz-mug cliff bug. The apparel/headwear chart's own tier-boundary rate drops are much smaller
// (max $3/unit) than bundle pricing's, so a plausible reversal was always less likely here -- but
// "less likely" is exactly the kind of claim that should be proven empirically, not just reasoned
// about by hand, per this round's other finding (every real price-list house product was quietly
// producing a NEGATIVE total through this exact function before being guarded out of it entirely,
// see blankUnitPrice()'s own fix above). This scans every genuinely chart-eligible real product --
// never a house product, see that fix -- at every integer quantity up to 300 (3x the chart's
// highest fixed tier boundary) and every print-location count from 1 to 5.

function chartEligibleProducts(): CatalogueProduct[] {
  return PRODUCTS.filter((p) => p.status !== "draft" && blankUnitPrice(p) !== null && calculateCustomizePrice(p, 1, 1) !== null);
}

test("sanity: the real catalogue has a substantial number of apparel/headwear chart-eligible products to check", () => {
  const products = chartEligibleProducts();
  assert.ok(products.length >= 50, `expected at least 50 chart-eligible products, found ${products.length}`);
});

test("every real chart-eligible product's calculateCustomizePrice() total is positive and never decreases as quantity rises, at every location count 1-5", () => {
  const products = chartEligibleProducts();
  for (const product of products) {
    for (let locations = 1; locations <= 5; locations++) {
      let previousTotal = -Infinity;
      for (let qty = 1; qty <= 300; qty++) {
        const result = calculateCustomizePrice(product, qty, locations);
        assert.ok(result, `${product.name}: calculateCustomizePrice must not go null at qty ${qty}, locations ${locations}`);
        assert.ok(
          result!.total > 0,
          `${product.name} at qty ${qty}, locations ${locations}: total must always be positive, was $${result!.total}`,
        );
        assert.ok(
          result!.total >= previousTotal,
          `${product.name} at qty ${qty}, locations ${locations}: total dropped from $${previousTotal} to $${result!.total} -- ` +
            `ordering more must never cost less in total`,
        );
        previousTotal = result!.total;
      }
    }
  }
});

// Never a house product -- the specific, confirmed bug class this round found and fixed
// (blankUnitPrice()'s own "price-list" guard, and priceCartItem.ts's matching checkout rejection).
test("no house product (any houseProductKind) is ever chart-eligible -- the apparel/headwear chart only ever applies to a genuine supplier product", () => {
  const products = chartEligibleProducts();
  for (const product of products) {
    assert.equal(product.houseProductKind, undefined, `${product.name} (${product.houseProductKind}) must never reach the apparel/headwear chart`);
  }
});
