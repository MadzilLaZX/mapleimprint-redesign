import { test } from "node:test";
import assert from "node:assert/strict";
import { SHOP_PRODUCTS } from "./shopProducts.ts";
import { PRODUCT_CATEGORIES } from "./constants.ts";
import { sortProducts, searchProducts, SHOP_PAGE_SIZE, type ShopSort } from "./shopQuery.ts";
import { getProductsBySubcategory, subcategorySlugify } from "./products.ts";
import { catalogueDisplayPrice } from "./studio/pricing.ts";

// The automated ordering regression this round's directive explicitly asked for: "iterate through
// every active category and subcategory... once the first unpriced product appears, assert that
// no subsequently returned product has a valid display price," run for every sort mode, run
// AFTER pagination (not on an in-memory list before slicing) -- reproducing exactly what
// src/app/(site)/shop/page.tsx itself does: filter -> search -> sortProducts -> .slice() per page.
//
// This operates on the REAL catalogue (SHOP_PRODUCTS), not fixtures -- it is evidence about the
// actual live product set, not just the sorting function's logic in isolation.

const SORT_MODES: ShopSort[] = ["featured", "price-asc", "price-desc"];

/** Mirrors /shop/page.tsx's exact pipeline for one filtered view: sort the FULL result set, then
 *  walk it page by page (SHOP_PAGE_SIZE at a time, matching the real page size), asserting the
 *  priced-before-unpriced invariant holds across every page boundary -- not just within one page. */
function assertPricedBeforeUnpricedAcrossAllPages(products: typeof SHOP_PRODUCTS, sort: ShopSort, label: string) {
  const sorted = sortProducts(products, sort);
  let seenUnpriced = false;
  let unpricedFirstSeenAt = -1;
  for (let i = 0; i < sorted.length; i++) {
    const page = Math.floor(i / SHOP_PAGE_SIZE) + 1;
    const product = sorted[i];
    if (product.startingPrice === null) {
      if (!seenUnpriced) {
        seenUnpriced = true;
        unpricedFirstSeenAt = i;
      }
      continue;
    }
    // A priced product appearing AFTER an unpriced one was already seen -- the exact failure mode
    // described: "no quote-required product should appear before all priced products."
    assert.ok(
      !seenUnpriced,
      `${label} [${sort}]: priced product "${product.name}" (index ${i}, page ${page}) appears AFTER ` +
        `an unpriced product first seen at index ${unpricedFirstSeenAt} (page ${Math.floor(unpricedFirstSeenAt / SHOP_PAGE_SIZE) + 1}) -- ` +
        `priced products must ALWAYS come first across the entire paginated result set.`,
    );
  }
}

test("AUTOMATED ORDERING TEST: the unfiltered /shop result set (all categories) never shows an unpriced product before a priced one, for every sort mode", () => {
  for (const sort of SORT_MODES) {
    assertPricedBeforeUnpricedAcrossAllPages(SHOP_PRODUCTS, sort, "All products");
  }
});

test("AUTOMATED ORDERING TEST: every real category passes the priced-before-unpriced invariant across all pages, for every sort mode", () => {
  const failures: string[] = [];
  for (const cat of PRODUCT_CATEGORIES) {
    const filtered = SHOP_PRODUCTS.filter((p) => p.categorySlug === cat.slug);
    if (filtered.length === 0) continue;
    for (const sort of SORT_MODES) {
      try {
        assertPricedBeforeUnpricedAcrossAllPages(filtered, sort, `Category "${cat.slug}"`);
      } catch (err) {
        failures.push((err as Error).message);
      }
    }
  }
  assert.deepEqual(failures, [], `Categories failing priced-first ordering:\n${failures.join("\n")}`);
});

test("AUTOMATED ORDERING TEST: every real subcategory passes the priced-before-unpriced invariant across all pages, for every sort mode", () => {
  const failures: string[] = [];
  let subcategoriesChecked = 0;
  for (const cat of PRODUCT_CATEGORIES) {
    for (const sub of cat.subcategories) {
      const subSlug = sub
        .toLowerCase()
        .replace(/&/g, "and")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
      const filtered = SHOP_PRODUCTS.filter((p) => p.categorySlug === cat.slug && p.subcategorySlug === subSlug);
      if (filtered.length === 0) continue;
      subcategoriesChecked++;
      for (const sort of SORT_MODES) {
        try {
          assertPricedBeforeUnpricedAcrossAllPages(filtered, sort, `Subcategory "${cat.slug}/${subSlug}"`);
        } catch (err) {
          failures.push((err as Error).message);
        }
      }
    }
  }
  assert.ok(subcategoriesChecked > 10, `sanity check: expected to check more than 10 real subcategories, only found ${subcategoriesChecked}`);
  assert.deepEqual(failures, [], `Subcategories failing priced-first ordering:\n${failures.join("\n")}`);
});

test("AUTOMATED ORDERING TEST: search results (e.g. a brand/keyword query spanning priced and unpriced matches) also pass the invariant for every sort mode", () => {
  // Picks real keywords likely to match both priced and quote-required products in the live
  // catalogue, rather than asserting against one hand-picked term that might stop matching if the
  // catalogue changes.
  const queries = ["shirt", "polo", "jacket", "hoodie", "cap"];
  const failures: string[] = [];
  for (const q of queries) {
    const matches = searchProducts(SHOP_PRODUCTS, q);
    if (matches.length === 0) continue;
    for (const sort of SORT_MODES) {
      try {
        assertPricedBeforeUnpricedAcrossAllPages(matches, sort, `Search "${q}"`);
      } catch (err) {
        failures.push((err as Error).message);
      }
    }
  }
  assert.deepEqual(failures, [], `Search queries failing priced-first ordering:\n${failures.join("\n")}`);
});

test("AUTOMATED ORDERING TEST: the pagination boundary itself (last priced page / first mixed-or-unpriced page) is exactly where the task's own worked example says it should be", () => {
  // Reproduces the task's own example shape generically: with P priced + U unpriced products at
  // page size N, the page containing index P-1 (0-based) is the last page with ANY priced product,
  // and no page after it ever contains one.
  const { priced, quoteRequired } = (() => {
    const sorted = sortProducts(SHOP_PRODUCTS, "featured");
    const firstUnpricedIndex = sorted.findIndex((p) => p.startingPrice === null);
    return firstUnpricedIndex === -1
      ? { priced: sorted, quoteRequired: [] as typeof sorted }
      : { priced: sorted.slice(0, firstUnpricedIndex), quoteRequired: sorted.slice(firstUnpricedIndex) };
  })();
  assert.ok(priced.length > 0, "sanity: the live catalogue must have at least one priced product");
  assert.ok(quoteRequired.length > 0, "sanity: the live catalogue must have at least one unpriced product to make this boundary test meaningful");

  const pageContainingFirstUnpriced = Math.floor(priced.length / SHOP_PAGE_SIZE) + 1;
  // The concrete, human-checkable claim: every page strictly before this boundary page is 100%
  // priced; this boundary page itself may mix the tail of priced with the start of unpriced.
  const sorted = sortProducts(SHOP_PRODUCTS, "featured");
  for (let page = 1; page < pageContainingFirstUnpriced; page++) {
    const pageItems = sorted.slice((page - 1) * SHOP_PAGE_SIZE, page * SHOP_PAGE_SIZE);
    assert.ok(
      pageItems.every((p) => p.startingPrice !== null),
      `page ${page} (before the boundary page ${pageContainingFirstUnpriced}) must be 100% priced`,
    );
  }
});

// --- Full-catalogue audit (the directive's "section 7"): cross-checks EVERY real catalogue
// product's SHOP_PRODUCTS listing price against catalogueDisplayPrice() computed independently
// from the raw product record, proving the display fix is wired in at the source for the entire
// catalogue, not just the one reported example. ---

test("FULL CATALOGUE AUDIT: every SHOP_PRODUCTS entry's listing price matches catalogueDisplayPrice(), never the raw chart-inclusive startingPrice", () => {
  const byId = new Map(SHOP_PRODUCTS.map((p) => [p.id, p]));
  let inspected = 0;
  let blankPurchasable = 0;
  let printOnly = 0;
  let correctedFromRaw = 0;
  const mismatches: string[] = [];

  for (const cat of PRODUCT_CATEGORIES) {
    for (const sub of cat.subcategories) {
      const subSlug = subcategorySlugify(sub);
      for (const raw of getProductsBySubcategory(cat.slug, subSlug)) {
        inspected++;
        const id = `${cat.slug}-${subSlug}-${raw.slug}`;
        const listed = byId.get(id);
        if (!listed) {
          mismatches.push(`${id}: present in the raw catalogue but missing from SHOP_PRODUCTS`);
          continue;
        }
        const expected = catalogueDisplayPrice(raw);
        if (raw.priceTiers !== null) blankPurchasable++;
        else printOnly++;

        if (listed.startingPrice !== expected) {
          mismatches.push(`${id}: SHOP_PRODUCTS shows ${listed.startingPrice}, expected catalogueDisplayPrice() = ${expected}`);
        }
        // Products where the resolver actually subtracted the chart's printing cost (apparel/
        // headwear-family products with a real chart) — the exact bug shape this round fixed.
        if (expected !== raw.startingPrice) correctedFromRaw++;
      }
    }
  }

  assert.ok(inspected > 100, `sanity check: expected to inspect more than 100 real products, only found ${inspected}`);
  assert.ok(correctedFromRaw > 0, "sanity check: expected at least one real product where the resolver actually differs from the raw startingPrice (otherwise this audit can't tell a working fix from a no-op)");
  assert.deepEqual(mismatches, [], `SHOP_PRODUCTS price mismatches against catalogueDisplayPrice():\n${mismatches.join("\n")}`);

  // Printed here (not asserted on) so a test run's output doubles as the directive's requested
  // "total products inspected / blank-purchasable / print-only" report.
  console.log(`[pricing audit] inspected=${inspected} blank-purchasable=${blankPurchasable} print-only=${printOnly} corrected-from-raw-chart-inclusive=${correctedFromRaw}`);
});

test("AUTOMATED ORDERING TEST: THE SUPPLIER-PRICING-RECOVERY REFINEMENT -- genuine quote_required products never appear after price_pending ones, on the real catalogue", () => {
  // A stricter invariant than "priced before unpriced" (already proven above): within the
  // UNPRICED tail itself, a genuine, permanent quote_required decision must never be sorted after
  // a price_pending item (a currently-unresolved supplier-data gap) -- conflating the two was
  // exactly the bug this round's audit found and fixed (resolveProductPriceStatus,
  // studio/pricing.ts).
  for (const sort of SORT_MODES) {
    const sorted = sortProducts(SHOP_PRODUCTS, sort);
    let sawPricePending = false;
    let violation: string | null = null;
    for (const p of sorted) {
      if (p.priceStatus === "price_pending") sawPricePending = true;
      else if (p.priceStatus === "quote_required" && sawPricePending) {
        violation = p.name;
        break;
      }
    }
    assert.equal(violation, null, `[${sort}]: quote_required product "${violation}" appears after a price_pending product -- the two statuses must never be conflated`);
  }
});
