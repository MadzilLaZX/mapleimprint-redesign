import { test } from "node:test";
import assert from "node:assert/strict";
import { priceCartItem, lineShippingWeightLb, type CheckoutCartItemInput } from "./priceCartItem.ts";
import type { DesignProjectRecord } from "@/lib/studio/types";
import type { InventoryCheckInput, InventoryCheckResult, InventoryProvider } from "./inventoryProvider.ts";
import { getProduct } from "@/lib/products.ts";
import { calculateCustomizePrice } from "@/lib/studio/pricing.ts";
import { quoteSticker } from "@/lib/houseProducts/pricing/stickers.ts";
import { quoteBusinessCard } from "@/lib/houseProducts/pricing/businessCards.ts";
import { isQuoteError } from "@/lib/houseProducts/pricing/types.ts";

// This is the ONE function both /api/checkout/quote and /api/checkout/pay call to compute what a
// customer is actually charged -- it never reads a price off the client-sent CheckoutCartItemInput
// (that type doesn't even have a price field), only off a server-side DesignProject lookup (CUSTOM)
// or the real static catalogue (BLANK). These tests exist specifically to prove that recomputation
// is correct and can't be steered by anything the browser sends, since this file previously had no
// test coverage at all despite being the authoritative "never trust the client" pricing boundary.

// Minimal fake Supabase client covering exactly the one call shape priceCartItem's CUSTOM branch
// uses: .from("DesignProject").select(...).eq("id", id).maybeSingle() -- same inline-fake pattern
// as freeze.test.ts/generateQuoteReference.test.ts (no shared Supabase-mocking helper exists yet).
function fakeSupabase(projectsById: Record<string, unknown>) {
  return {
    from(table: string) {
      if (table !== "DesignProject") throw new Error(`fakeSupabase: unexpected table "${table}"`);
      return {
        select: (_cols: string) => ({
          eq: (_col: string, id: string) => ({
            maybeSingle: async () => ({ data: projectsById[id] ?? null, error: null }),
          }),
        }),
      };
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
}

function fakeSupabaseError() {
  return {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: null, error: { message: "connection reset" } }),
        }),
      }),
    }),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
}

function customItem(overrides: Partial<CheckoutCartItemInput> = {}): CheckoutCartItemInput {
  return {
    id: "cart-item-1",
    name: "Custom item",
    categorySlug: "custom-apparel",
    categoryName: "Custom Apparel",
    quantity: 24,
    customizationType: "CUSTOM",
    designProjectId: "design-1",
    ...overrides,
  };
}

function frozenApparelSnapshot(overrides: Partial<DesignProjectRecord> = {}): DesignProjectRecord {
  return {
    id: "design-1",
    productSlug: "allpro-men-s-pro-lock-performance-t-shirt",
    categorySlug: "custom-apparel",
    subcategorySlug: "t-shirts",
    productName: "Men's Pro-Lock Performance T-Shirt",
    brandName: "AllPro",
    colourName: "Carolina Blue",
    sizeBreakdown: [{ size: "M", qty: 24 }],
    totalQuantity: 24,
    productTemplateVersion: "test",
    pricingSnapshot: {
      unitBasePrice: 10,
      designFee: 0,
      chartFirstLocationCost: 4,
      chartAdditionalLocationCost: 2,
      quantity: 24,
      total: (10 + 4) * 24,
      printRuleVersion: "test",
    },
    mockupImages: {},
    status: "reviewed",
    revision: 1,
    sides: [{ id: "side-1", sideType: "front", printAreaWidth: 12, printAreaHeight: 16, objects: [{ id: "obj-1" } as never] }],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

// --- CUSTOM branch: never trusts anything the client sent, only the server-side DesignProject ---

test("CUSTOM: rejects when designProjectId is missing from the cart item", async () => {
  const result = await priceCartItem(customItem({ designProjectId: undefined }), fakeSupabase({}));
  assert.equal(result.ok, false);
});

test("CUSTOM: rejects when the design can't be found (deleted, or belongs to a different session)", async () => {
  const result = await priceCartItem(customItem(), fakeSupabase({}));
  assert.equal(result.ok, false);
  if (!result.ok) assert.match(result.reason, /could not be found/i);
});

test("CUSTOM: a database error on the design lookup is a clean rejection, not a throw", async () => {
  const result = await priceCartItem(customItem(), fakeSupabaseError());
  assert.equal(result.ok, false);
});

test("CUSTOM: rejects an unfrozen design -- a draft can't be checked out, only a finalized one", async () => {
  const unfrozen = { frozenAt: null, designSnapshot: null, frozenRevision: 0 };
  const result = await priceCartItem(customItem(), fakeSupabase({ "design-1": unfrozen }));
  assert.equal(result.ok, false);
  if (!result.ok) assert.match(result.reason, /hasn't been finalized/i);
});

test("CUSTOM: SECURITY -- rejects a stale designFrozenRevision (design changed since it was added to the cart)", async () => {
  const frozen = {
    frozenAt: new Date().toISOString(),
    frozenRevision: 2,
    designSnapshot: frozenApparelSnapshot(),
  };
  // Cart item was added when the design was at revision 1; the design has since been edited and
  // re-frozen at revision 2 -- the stale cart entry must not silently check out at a price that no
  // longer matches what was actually designed/approved.
  const result = await priceCartItem(customItem({ designFrozenRevision: 1 }), fakeSupabase({ "design-1": frozen }));
  assert.equal(result.ok, false);
  if (!result.ok) assert.match(result.reason, /changed since it was added/i);
});

test("CUSTOM: drinkware is always rejected to Request a Quote, even with valid frozen pricing", async () => {
  const frozen = {
    frozenAt: new Date().toISOString(),
    frozenRevision: 1,
    designSnapshot: frozenApparelSnapshot({ categorySlug: "drinkware", subcategorySlug: "tumblers" }),
  };
  const result = await priceCartItem(customItem({ designFrozenRevision: 1 }), fakeSupabase({ "design-1": frozen }));
  assert.equal(result.ok, false);
  if (!result.ok) assert.match(result.reason, /priced by quote/i);
});

// SECURITY (found Round 4 Phase 3/15 investigating canvas prints' checkout path): canvas prints
// have no quoteX() recompute and never match calculateCustomizePrice() (apparel/headwear only), so
// without a dedicated guard a CUSTOM canvas-print line would fall through to the final
// trust-the-client fallback and charge whatever a tampered pricingSnapshot claims -- even though
// Studio's own finish flow never offers a cart path for canvas prints at all (requiresQuote).
// Deliberately uses a fabricated LOW pricingSnapshot to prove the guard fires before any fallback
// pricing is even considered, not merely that canvas prints happen to lack stored pricing.
test("CUSTOM / SECURITY: canvas prints are rejected to Request a Quote even with a fabricated, suspiciously-low pricingSnapshot", async () => {
  const frozen = {
    frozenAt: new Date().toISOString(),
    frozenRevision: 1,
    designSnapshot: frozenApparelSnapshot({
      categorySlug: "wall-arts",
      subcategorySlug: "canvas-prints",
      productSlug: "custom-canvas-prints",
      pricingSnapshot: {
        unitBasePrice: 0.01,
        designFee: 0,
        chartFirstLocationCost: 0,
        chartAdditionalLocationCost: 0,
        quantity: 1,
        total: 0.01,
        printRuleVersion: "fabricated",
      },
    }),
  };
  const result = await priceCartItem(customItem({ designFrozenRevision: 1 }), fakeSupabase({ "design-1": frozen }));
  assert.equal(result.ok, false);
  if (!result.ok) assert.match(result.reason, /priced by quote/i);
});

// SECURITY (Round 5C): engraving routing flipped to quote-only this round (docs/
// ROUND-5C-REQUIREMENTS.md's "personalized engraving quotation"). This also surfaced a REAL,
// pre-existing bug: this branch used to key on `houseProductKind === "engraving"`, but none of the
// 18 currently-LIVE engraving-slug products (jotoGiftsCatalog.ts) set that field -- only the 28
// still-draft ones do -- so for the live catalogue this branch was unreachable dead code, and a
// CUSTOM engraving checkout fell through to the final browser-supplied-pricingSnapshot fallback,
// letting a tampered low price (RLS lets a session PATCH its own DesignProject) through uncaught.
// Uses the REAL live "engraving-leather-passport-holder-pack-5" product (not status: "draft",
// unlike the test below) specifically so this proves the live catalogue path, not a synthetic one.
test("CUSTOM / SECURITY: a real LIVE engraving product is rejected to Request a Quote even with a fabricated, suspiciously-low pricingSnapshot (not charged via the client-controlled fallback)", async () => {
  const frozen = {
    frozenAt: new Date().toISOString(),
    frozenRevision: 1,
    designSnapshot: frozenApparelSnapshot({
      categorySlug: "personalized-engraving",
      subcategorySlug: "business-gifts",
      productSlug: "engraving-leather-passport-holder-pack-5",
      colourName: "Blue",
      sizeBreakdown: [{ size: "Personalized", qty: 5 }],
      totalQuantity: 5,
      pricingSnapshot: {
        unitBasePrice: 0.01,
        designFee: 0,
        chartFirstLocationCost: 0,
        chartAdditionalLocationCost: 0,
        quantity: 5,
        total: 0.05,
        printRuleVersion: "fabricated",
      },
    }),
  };
  const result = await priceCartItem(customItem({ designFrozenRevision: 1 }), fakeSupabase({ "design-1": frozen }));
  assert.equal(result.ok, false);
  if (!result.ok) assert.match(result.reason, /priced by quote/i);
});

// SECURITY (Round 5 Phase 3): price-list house products (printCatalogue.ts -- loyalty cards,
// letterhead, rack cards, ...) are ordered entirely by quote (PriceListConfigurator.tsx's own
// "Request this order" button never adds a cart item at all) -- the real UI never offers a
// Customize/Studio entry point for one either, but POST /api/studio itself never enforced that.
// Without this guard, a CUSTOM line for one of these would fall through to the generic dispatch:
// calculateCustomizePrice() (via blankUnitPrice()) would subtract the APPAREL_CHART's $20
// first-location cost from this product's real $0.39 price-list starting price, producing a
// NEGATIVE total once quantity crosses into a higher chart tier -- confirmed for real against the
// live catalogue at -$1,261.00 for 100 units before this fix. Uses the REAL loyalty-cards product
// (not a synthetic fixture) specifically so this proves the live catalogue entry, not just a
// hand-picked number that happens to be safe.
test("CUSTOM / SECURITY: a real price-list house product (loyalty cards) is rejected to Request a Quote, never priced through the apparel chart", async () => {
  const realProduct = getProduct("business-printing", "stationery", "loyalty-cards");
  assert.ok(realProduct, "loyalty-cards must exist in the real catalogue for this test to be meaningful");
  assert.equal(realProduct!.houseProductKind, "price-list");

  const frozen = {
    frozenAt: new Date().toISOString(),
    frozenRevision: 1,
    designSnapshot: frozenApparelSnapshot({
      categorySlug: "business-printing",
      subcategorySlug: "stationery",
      productSlug: "loyalty-cards",
      totalQuantity: 100,
      sizeBreakdown: [{ size: "One size", qty: 100 }],
    }),
  };
  const result = await priceCartItem(customItem({ designFrozenRevision: 1, quantity: 100 }), fakeSupabase({ "design-1": frozen }));
  assert.equal(result.ok, false);
  if (!result.ok) assert.match(result.reason, /priced by quote/i);
});

// SECURITY (regression for the gap found investigating stale branch commit 5e815e3): RLS lets a
// session PATCH its own DesignProject row, including pricingSnapshot, directly -- so this fixture's
// unitBasePrice=10/chartFirstLocationCost=4/chartAdditionalLocationCost=2 must be read as "whatever
// a browser could have tampered pricingSnapshot to claim," not a trustworthy input. The real
// allpro-men-s-pro-lock-performance-t-shirt product is apparel (chart-priced), so priceCartItem must
// now ignore these fabricated numbers entirely and charge calculateCustomizePrice()'s own real
// catalogue-derived total instead -- computed independently here, not copied from priceCartItem.ts,
// so this test would actually fail if that recompute regressed back to trusting the snapshot.
const ALLPRO_TEE = getProduct("custom-apparel", "t-shirts", "allpro-men-s-pro-lock-performance-t-shirt")!;

test("CUSTOM / SECURITY: a fabricated pricingSnapshot is ignored for an apparel design -- the real catalogue price is charged regardless of what the snapshot claims", async () => {
  const frozen = {
    frozenAt: new Date().toISOString(),
    frozenRevision: 1,
    designSnapshot: frozenApparelSnapshot(),
  };
  const expected = calculateCustomizePrice(ALLPRO_TEE, 24, 1);
  assert.ok(expected, "expected the real allpro tee to be chart-priced");
  const result = await priceCartItem(customItem({ designFrozenRevision: 1 }), fakeSupabase({ "design-1": frozen }));
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.line.lineTotalCents, Math.round(expected!.total * 100));
    // The fixture's fake $336.00 ((10 + 4) * 24) must NOT be what gets charged -- proves this
    // isn't accidentally passing because the real price happens to match the fabricated one.
    assert.notEqual(result.line.lineTotalCents, 33600);
    assert.equal(result.line.quantity, 24);
    assert.equal(result.line.customizationType, "CUSTOM");
    assert.equal(result.line.designFrozenRevision, 1);
  }
});

test("CUSTOM / SECURITY: printing cost still scales correctly with multiple designed locations, using the real chart tier -- not the fabricated snapshot", async () => {
  const twoSidedSnapshot = frozenApparelSnapshot({
    sides: [
      { id: "s1", sideType: "front", printAreaWidth: 12, printAreaHeight: 16, objects: [{ id: "o1" } as never] },
      { id: "s2", sideType: "back", printAreaWidth: 12, printAreaHeight: 16, objects: [{ id: "o2" } as never] },
      // An empty side (no objects) must not count as a printed location.
      { id: "s3", sideType: "left-sleeve", printAreaWidth: 4, printAreaHeight: 4, objects: [] },
    ],
  });
  const expected = calculateCustomizePrice(ALLPRO_TEE, 24, 2);
  assert.ok(expected);
  const frozen = { frozenAt: new Date().toISOString(), frozenRevision: 1, designSnapshot: twoSidedSnapshot };
  const result = await priceCartItem(customItem({ designFrozenRevision: 1 }), fakeSupabase({ "design-1": frozen }));
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.line.lineTotalCents, Math.round(expected!.total * 100));
});

test("CUSTOM / SECURITY: a design frozen against a product since unpublished back to draft is rejected, same rule the BLANK branch already enforces", async () => {
  const frozen = {
    frozenAt: new Date().toISOString(),
    frozenRevision: 1,
    designSnapshot: frozenApparelSnapshot({
      categorySlug: "gifts-promo",
      subcategorySlug: "keychains",
      productSlug: "personalized-wooden-keychain", // a real, currently-draft product
    }),
  };
  const result = await priceCartItem(customItem({ designFrozenRevision: 1 }), fakeSupabase({ "design-1": frozen }));
  assert.equal(result.ok, false);
  if (!result.ok) assert.match(result.reason, /isn't available yet/i);
});

test("CUSTOM / LEGACY FALLBACK: a design frozen before houseProductQuoteInput existed (business cards, no stored input) still uses its stored pricingSnapshot, unchanged -- a documented, not silently-covered, gap", async () => {
  const businessCardSnapshot = frozenApparelSnapshot({
    categorySlug: "business-printing",
    subcategorySlug: "business-cards",
    productSlug: "business-cards",
    // Deliberately no pricingSnapshot.houseProductQuoteInput -- simulates a design created before
    // that field existed; recomputeHouseProductTotalCents() must return null for it, not guess.
  });
  assert.equal(
    calculateCustomizePrice(getProduct("business-printing", "business-cards", "business-cards")!, 24, 1),
    null,
    "business cards must not be chart-priced -- otherwise this isn't exercising the fallback path at all",
  );
  const frozen = { frozenAt: new Date().toISOString(), frozenRevision: 1, designSnapshot: businessCardSnapshot };
  const result = await priceCartItem(customItem({ designFrozenRevision: 1 }), fakeSupabase({ "design-1": frozen }));
  assert.equal(result.ok, true);
  // Same formula as before this fix: (unitBasePrice=10 + chartFirstLocationCost=4) * 24, straight
  // from the fixture's own pricingSnapshot -- unchanged, since no houseProductQuoteInput exists.
  if (result.ok) assert.equal(result.line.lineTotalCents, (10 + 4) * 24 * 100);
});

// --- CUSTOM branch: house-product kinds (stickers, labels, posters, signs, promo, packaging,
//     business cards/postcards/flyers) -- authoritative recompute via each kind's own quoteX() ---

test("CUSTOM / HOUSE PRODUCT (sticker): a fabricated pricingSnapshot is ignored -- the real quoteSticker() formula is charged instead", async () => {
  const stickerProduct = getProduct("stickers-labels", "die-cut", "die-cut-stickers")!;
  assert.ok(stickerProduct, "expected a real die-cut-stickers product in the catalogue");
  const houseInput = { shape: "square", sizeKey: "2x2", material: "white-plastic", quantity: 200 };
  const expected = quoteSticker(houseInput as never);
  assert.ok(!isQuoteError(expected), "expected this shape/size/material/quantity combo to be a real, priced sticker option");

  const snapshot = frozenApparelSnapshot({
    categorySlug: "stickers-labels",
    subcategorySlug: "die-cut",
    productSlug: "die-cut-stickers",
    totalQuantity: 200,
    pricingSnapshot: {
      // Fabricated numbers -- $0.01 total -- that must NOT be what gets charged.
      unitBasePrice: 0.01,
      designFee: 0,
      chartFirstLocationCost: 0,
      chartAdditionalLocationCost: 0,
      quantity: 200,
      total: 0.01,
      printRuleVersion: "test",
      houseProductQuoteInput: houseInput,
    },
  });
  const frozen = { frozenAt: new Date().toISOString(), frozenRevision: 1, designSnapshot: snapshot };
  const result = await priceCartItem(customItem({ designFrozenRevision: 1 }), fakeSupabase({ "design-1": frozen }));
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.line.lineTotalCents, (expected as { totalCents: number }).totalCents);
    assert.notEqual(result.line.lineTotalCents, 1, "the fabricated $0.01 must not be what's charged");
  }
});

test("CUSTOM / HOUSE PRODUCT (business card): once houseProductQuoteInput is present, the stored total is ignored in favour of the real quoteBusinessCard() recompute", async () => {
  const houseInput = { stock: "matte", quantity: 250, sides: "single" };
  const expected = quoteBusinessCard(houseInput as never);
  assert.ok(!isQuoteError(expected), "expected matte/250/single-sided to be a real, priced business-card option");

  const snapshot = frozenApparelSnapshot({
    categorySlug: "business-printing",
    subcategorySlug: "business-cards",
    productSlug: "business-cards",
    totalQuantity: 250,
    pricingSnapshot: {
      unitBasePrice: 10, // the old fixture's fake numbers -- must be ignored now that input is stored
      designFee: 0,
      chartFirstLocationCost: 4,
      chartAdditionalLocationCost: 2,
      quantity: 250,
      total: (10 + 4) * 250,
      printRuleVersion: "test",
      houseProductQuoteInput: houseInput,
    },
  });
  const frozen = { frozenAt: new Date().toISOString(), frozenRevision: 1, designSnapshot: snapshot };
  const result = await priceCartItem(customItem({ designFrozenRevision: 1 }), fakeSupabase({ "design-1": frozen }));
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.line.lineTotalCents, (expected as { totalCents: number }).totalCents);
    assert.notEqual(result.line.lineTotalCents, (10 + 4) * 250 * 100, "the fixture's old fake-snapshot total must not be what's charged");
  }
});

test("CUSTOM / HOUSE PRODUCT, DEFENSIVE: a malformed/tampered houseProductQuoteInput (invalid stock key) fails safely -- falls back to the stored snapshot rather than throwing", async () => {
  // Regression for a real bug found while wiring this up: quoteBusinessCard()'s single-sided
  // branch indexed CARD_SINGLE_SIDED[stock] without optional chaining, so an unrecognized stock
  // key threw instead of returning a clean QuoteError. Fixed in businessCards.ts; this proves
  // priceCartItem's dispatcher never lets that (or any other) throw escape to the caller either.
  const snapshot = frozenApparelSnapshot({
    categorySlug: "business-printing",
    subcategorySlug: "business-cards",
    productSlug: "business-cards",
    totalQuantity: 250,
    pricingSnapshot: {
      unitBasePrice: 10,
      designFee: 0,
      chartFirstLocationCost: 4,
      chartAdditionalLocationCost: 2,
      quantity: 250,
      total: (10 + 4) * 250,
      printRuleVersion: "test",
      houseProductQuoteInput: { stock: "not-a-real-stock", quantity: 250, sides: "single" },
    },
  });
  const frozen = { frozenAt: new Date().toISOString(), frozenRevision: 1, designSnapshot: snapshot };
  const result = await priceCartItem(customItem({ designFrozenRevision: 1 }), fakeSupabase({ "design-1": frozen }));
  assert.equal(result.ok, true, "a bad stock key must fail safely (fallback), never throw/crash the whole request");
  if (result.ok) assert.equal(result.line.lineTotalCents, (10 + 4) * 250 * 100);
});

// --- Engraving (Round 4 Phase 12): real houseProductKind, but every catalogue entry is still
// status: "draft" pending the owner's physical-sample approval, so it must be rejected the same
// way CUSTOM / MISSING UNDERLYING PRODUCT is -- never silently priced. ---

test("CUSTOM / ENGRAVING: a real engraving product is rejected as unavailable (still draft, pending owner sample approval) -- never silently priced", async () => {
  const snapshot = frozenApparelSnapshot({
    categorySlug: "personalized-engraving",
    subcategorySlug: "home-gifts",
    productSlug: "monogram-marble-and-wood-coaster-set",
    colourName: "",
    sizeBreakdown: [],
    totalQuantity: 2,
    pricingSnapshot: {
      // A deliberately fraudulent low figure -- if this ever leaked into the charged total, it
      // would prove the "never trust client input" rule broken for engraving specifically.
      unitBasePrice: 0.01,
      designFee: 0,
      chartFirstLocationCost: 0,
      chartAdditionalLocationCost: 0,
      quantity: 2,
      total: 0.02,
      printRuleVersion: "test",
    },
  });
  const frozen = { frozenAt: new Date().toISOString(), frozenRevision: 1, designSnapshot: snapshot };
  const result = await priceCartItem(customItem({ designFrozenRevision: 1 }), fakeSupabase({ "design-1": frozen }));
  assert.equal(result.ok, false, "a draft engraving product must never check out, whatever price the client posts");
  if (!result.ok) assert.match(result.reason, /isn't available yet/i);
});

// --- BLANK branch: priced from the real static catalogue, never from client-sent fields ---

test("BLANK: rejects a product that doesn't exist in the catalogue", async () => {
  const result = await priceCartItem(
    {
      id: "x",
      name: "fake",
      categorySlug: "custom-apparel",
      categoryName: "Custom Apparel",
      quantity: 1,
      customizationType: "BLANK",
      productSlug: "this-product-does-not-exist",
      subcategorySlug: "t-shirts",
    },
    fakeSupabase({}),
  );
  assert.equal(result.ok, false);
});

test("BLANK: rejects an invalid (zero/negative/non-integer) quantity", async () => {
  for (const quantity of [0, -5, 1.5]) {
    const result = await priceCartItem(
      {
        id: "x",
        name: "AllPro tee",
        categorySlug: "custom-apparel",
        categoryName: "Custom Apparel",
        quantity,
        customizationType: "BLANK",
        productSlug: "allpro-men-s-pro-lock-performance-t-shirt",
        subcategorySlug: "t-shirts",
      },
      fakeSupabase({}),
    );
    assert.equal(result.ok, false, `quantity ${quantity} should be rejected`);
  }
});

test("BLANK: a real priced catalogue product resolves to a real positive price, computed server-side", async () => {
  const result = await priceCartItem(
    {
      id: "x",
      name: "AllPro tee",
      categorySlug: "custom-apparel",
      categoryName: "Custom Apparel",
      quantity: 10,
      customizationType: "BLANK",
      productSlug: "allpro-men-s-pro-lock-performance-t-shirt",
      subcategorySlug: "t-shirts",
      colourName: "Black",
      sizeBreakdown: [{ size: "M", qty: 10 }],
    },
    fakeSupabase({}),
  );
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.ok(result.line.unitPriceCents > 0);
    assert.equal(result.line.lineTotalCents, result.line.unitPriceCents * 10);
    assert.equal(result.line.customizationType, "BLANK");
  }
});

test("BLANK: a price-list (quote-only) house product is rejected, not silently priced at $0", async () => {
  const result = await priceCartItem(
    {
      id: "x",
      name: "Business cards",
      categorySlug: "business-printing",
      categoryName: "Business Printing",
      quantity: 100,
      customizationType: "BLANK",
      productSlug: "standard-business-cards",
      subcategorySlug: "business-cards",
    },
    fakeSupabase({}),
  );
  assert.equal(result.ok, false);
  if (!result.ok) assert.match(result.reason, /custom quote/i);
});

test("neither CUSTOM nor BLANK (e.g. MAPLE_DESIGNER, or the field omitted) is rejected to quote, never priced", async () => {
  const result = await priceCartItem(
    {
      id: "x",
      name: "Something",
      categorySlug: "custom-apparel",
      categoryName: "Custom Apparel",
      quantity: 1,
      customizationType: "MAPLE_DESIGNER",
    },
    fakeSupabase({}),
  );
  assert.equal(result.ok, false);
});

// --- MAPLE IMPRINT | INVENTORY SAFETY BEFORE LAUNCH -- integration coverage for the new
//     catalogue-variant check wired into both branches above. Unit coverage of the check's own
//     logic lives in inventoryProvider.test.ts; these tests prove it's actually reached from
//     priceCartItem() itself, in the right place (after existing rejections, before a price is
//     ever returned), for both BLANK and CUSTOM. ---

test("BLANK / UNAVAILABLE VARIANT: a colour that was never a real catalogue colour for this product is rejected, not silently priced", async () => {
  const result = await priceCartItem(
    {
      id: "x",
      name: "AllPro tee",
      categorySlug: "custom-apparel",
      categoryName: "Custom Apparel",
      quantity: 1,
      customizationType: "BLANK",
      productSlug: "allpro-men-s-pro-lock-performance-t-shirt",
      subcategorySlug: "t-shirts",
      colourName: "Not A Real Colour",
      sizeBreakdown: [{ size: "M", qty: 1 }],
    },
    fakeSupabase({}),
  );
  assert.equal(result.ok, false);
  if (!result.ok) assert.match(result.reason, /isn't currently available/i);
});

test("BLANK / UNAVAILABLE VARIANT: a size that was never real for this product is rejected", async () => {
  const result = await priceCartItem(
    {
      id: "x",
      name: "AllPro tee",
      categorySlug: "custom-apparel",
      categoryName: "Custom Apparel",
      quantity: 1,
      customizationType: "BLANK",
      productSlug: "allpro-men-s-pro-lock-performance-t-shirt",
      subcategorySlug: "t-shirts",
      colourName: "Black",
      sizeBreakdown: [{ size: "10XL", qty: 1 }],
    },
    fakeSupabase({}),
  );
  assert.equal(result.ok, false);
  if (!result.ok) assert.match(result.reason, /isn't a real size/i);
});

test("BLANK / MISSING INVENTORY: a colour/size variant product with no colour or size sent at all is rejected, never defaulted to a price", async () => {
  const result = await priceCartItem(
    {
      id: "x",
      name: "AllPro tee",
      categorySlug: "custom-apparel",
      categoryName: "Custom Apparel",
      quantity: 1,
      customizationType: "BLANK",
      productSlug: "allpro-men-s-pro-lock-performance-t-shirt",
      subcategorySlug: "t-shirts",
    },
    fakeSupabase({}),
  );
  assert.equal(result.ok, false);
});

test("BLANK / INSUFFICIENT QUANTITY (proxy): a cart line whose quantity doesn't match its own sizeBreakdown sum is rejected", async () => {
  const result = await priceCartItem(
    {
      id: "x",
      name: "AllPro tee",
      categorySlug: "custom-apparel",
      categoryName: "Custom Apparel",
      quantity: 10,
      customizationType: "BLANK",
      productSlug: "allpro-men-s-pro-lock-performance-t-shirt",
      subcategorySlug: "t-shirts",
      colourName: "Black",
      sizeBreakdown: [{ size: "M", qty: 3 }], // claims qty 10 but only 3 are accounted for
    },
    fakeSupabase({}),
  );
  assert.equal(result.ok, false);
  if (!result.ok) assert.match(result.reason, /doesn't match its size breakdown/i);
});

test("HOUSE-MADE PRODUCTS end-to-end: a real house product still rejects to quote for the PRE-EXISTING reason, never a new inventory-shaped rejection", async () => {
  const result = await priceCartItem(
    {
      id: "x",
      name: "Business cards",
      categorySlug: "business-printing",
      categoryName: "Business Printing",
      quantity: 100,
      customizationType: "BLANK",
      productSlug: "business-cards",
      subcategorySlug: "business-cards",
      // Deliberately garbage -- a house product has no real colour/size variants to validate
      // against, so this must never surface as an availability rejection either.
      colourName: "Garbage",
      sizeBreakdown: [{ size: "Garbage", qty: 1 }],
    },
    fakeSupabase({}),
  );
  assert.equal(result.ok, false);
  if (!result.ok) assert.match(result.reason, /custom quote/i);
});

test("BUNDLE PRODUCTS end-to-end: a real supplier-bundle product is priced at its individual-retail rate (Round 4), not its old case price, and is otherwise unaffected by the inventory check", async () => {
  const result = await priceCartItem(
    {
      id: "x",
      name: "Sublimation mug",
      categorySlug: "drinkware",
      categoryName: "Drinkware",
      quantity: 1, // 1 individual mug, not 1 case -- Round 4 converted this product to per-unit retail pricing
      customizationType: "BLANK",
      productSlug: "sublimation-mug-11oz-white-case-36",
      subcategorySlug: "mugs",
    },
    fakeSupabase({}),
  );
  assert.equal(result.ok, true);
  // $77.22/case of 36, rounded up to the smallest 9-ending cent: $2.19/mug (see
  // individualRetailPricing.test.ts for the full worked derivation).
  if (result.ok) assert.equal(result.line.lineTotalCents, 219);
});

test("BUNDLE PRODUCTS, two individual units: quantity 2 is two mugs at the per-unit rate, not a second case", async () => {
  const result = await priceCartItem(
    {
      id: "x",
      name: "Sublimation mug",
      categorySlug: "drinkware",
      categoryName: "Drinkware",
      quantity: 2,
      customizationType: "BLANK",
      productSlug: "sublimation-mug-11oz-white-case-36",
      subcategorySlug: "mugs",
    },
    fakeSupabase({}),
  );
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.line.lineTotalCents, 438); // 2 x $2.19
});

test("SUPPLIER SERVICE FAILURE: an inventory check that throws fails CLOSED -- the item is rejected, never silently treated as available", async () => {
  class ThrowingInventoryProvider implements InventoryProvider {
    async checkAvailability(_input: InventoryCheckInput): Promise<InventoryCheckResult> {
      throw new Error("simulated supplier/connectivity failure");
    }
  }
  const result = await priceCartItem(
    {
      id: "x",
      name: "AllPro tee",
      categorySlug: "custom-apparel",
      categoryName: "Custom Apparel",
      quantity: 10,
      customizationType: "BLANK",
      productSlug: "allpro-men-s-pro-lock-performance-t-shirt",
      subcategorySlug: "t-shirts",
      colourName: "Black",
      sizeBreakdown: [{ size: "M", qty: 10 }],
    },
    fakeSupabase({}),
    new ThrowingInventoryProvider(),
  );
  assert.equal(result.ok, false, "a thrown/failed availability check must never be treated as a pass");
  if (!result.ok) assert.match(result.reason, /couldn't confirm/i);
});

test("CUSTOM / UNAVAILABLE VARIANT: a frozen design snapshot carrying a colour/size that was never real for the underlying product is rejected", async () => {
  const frozen = {
    frozenAt: new Date().toISOString(),
    frozenRevision: 1,
    designSnapshot: frozenApparelSnapshot({ colourName: "Not A Real Colour" }),
  };
  const result = await priceCartItem(customItem({ designFrozenRevision: 1 }), fakeSupabase({ "design-1": frozen }));
  assert.equal(result.ok, false);
  if (!result.ok) assert.match(result.reason, /isn't currently available/i);
});

test("CUSTOM / MISSING UNDERLYING PRODUCT: a design frozen against a product since removed from the catalogue can no longer check out", async () => {
  const frozen = {
    frozenAt: new Date().toISOString(),
    frozenRevision: 1,
    designSnapshot: frozenApparelSnapshot({ productSlug: "this-product-no-longer-exists" }),
  };
  const result = await priceCartItem(customItem({ designFrozenRevision: 1 }), fakeSupabase({ "design-1": frozen }));
  assert.equal(result.ok, false);
  if (!result.ok) assert.match(result.reason, /no longer available/i);
});

test("CUSTOM / SUPPLIER SERVICE FAILURE: an inventory check that throws also fails closed for a CUSTOM-decorated item", async () => {
  class ThrowingInventoryProvider implements InventoryProvider {
    async checkAvailability(_input: InventoryCheckInput): Promise<InventoryCheckResult> {
      throw new Error("simulated supplier/connectivity failure");
    }
  }
  const frozen = { frozenAt: new Date().toISOString(), frozenRevision: 1, designSnapshot: frozenApparelSnapshot() };
  const result = await priceCartItem(
    customItem({ designFrozenRevision: 1 }),
    fakeSupabase({ "design-1": frozen }),
    new ThrowingInventoryProvider(),
  );
  assert.equal(result.ok, false);
  if (!result.ok) assert.match(result.reason, /couldn't confirm/i);
});

// --- lineShippingWeightLb: pure helper, shared by every branch above ---

test("lineShippingWeightLb: returns the product's real weight when known", () => {
  assert.equal(lineShippingWeightLb({ shippingWeightLb: 0.4 }), 0.4);
});

test("lineShippingWeightLb: returns null (never a guess) when unknown or product missing", () => {
  assert.equal(lineShippingWeightLb({ shippingWeightLb: null }), null);
  assert.equal(lineShippingWeightLb(null), null);
  assert.equal(lineShippingWeightLb(undefined), null);
});
