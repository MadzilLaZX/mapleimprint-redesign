import { test, expect } from "@playwright/test";
import crypto from "node:crypto";

/** Regression coverage for the fix on this branch (`fix/studio-pricing-integrity`): POST
 *  /api/studio previously accepted a design for ANY productSlug/categorySlug/subcategorySlug
 *  triplet with no catalogue lookup at all -- including a slug that doesn't exist, or a real but
 *  unpublished ("draft") product -- and the stale checked-out branch `checkout-square-payments`'s
 *  own historical commit c990bf0 ("Refuse Studio designs and checkout lines for unknown or draft
 *  products") documents this was already a known, fixed issue in an earlier codebase lineage. This
 *  re-closes the same gap against the CURRENT route (`src/app/api/studio/route.ts`), tested at the
 *  real HTTP boundary rather than as a unit test, since no route handler in this codebase has
 *  direct unit coverage -- e2e against the real dev server is the established convention here.
 *
 *  Both negative cases below return before ever reaching Supabase, so they don't depend on local
 *  Supabase credentials being configured; only the positive control (creating a real design for a
 *  genuinely valid product) does, matching the existing UAT-03 precedent of creating a real
 *  DesignProject against the configured (staging) Supabase project. */

const SESSION_COOKIE_NAME = "mi-session";

function validBodyFor(overrides: {
  categorySlug: string;
  subcategorySlug: string;
  productSlug: string;
}) {
  return {
    ...overrides,
    productName: "Test product",
    brandName: "Test brand",
    colourName: "Black",
    sizeBreakdown: [{ size: "M", qty: 1 }],
    totalQuantity: 1,
    pricingSnapshot: {
      unitBasePrice: 10,
      designFee: 0,
      chartFirstLocationCost: 4,
      chartAdditionalLocationCost: 2,
      quantity: 1,
      total: 14,
      printRuleVersion: "test",
    },
    mockupImages: {},
    sides: [{ type: "front" }],
  };
}

test.beforeEach(async ({ page }) => {
  await page.context().addCookies([
    {
      name: SESSION_COOKIE_NAME,
      value: crypto.randomUUID(),
      url: test.info().project.use.baseURL ?? "http://localhost:3000",
    },
  ]);
});

test("POST /api/studio rejects a productSlug that doesn't exist in the catalogue", async ({ page }) => {
  const res = await page.request.post("/api/studio", {
    data: validBodyFor({
      categorySlug: "custom-apparel",
      subcategorySlug: "t-shirts",
      productSlug: "this-product-does-not-exist-anywhere",
    }),
  });
  expect(res.status()).toBe(400);
  const body = await res.json();
  expect(body.error).toMatch(/could not be found/i);
});

test("POST /api/studio rejects a real but currently-draft (unpublished) product", async ({ page }) => {
  // personalized-wooden-keychain (gifts-promo/keychains) is a real draft entry --
  // src/lib/houseProducts/engravingCatalogDraft.ts -- never reachable by a customer through any
  // storefront page, so a design against it should never be acceptable here either.
  const res = await page.request.post("/api/studio", {
    data: validBodyFor({
      categorySlug: "gifts-promo",
      subcategorySlug: "keychains",
      productSlug: "personalized-wooden-keychain",
    }),
  });
  expect(res.status()).toBe(400);
  const body = await res.json();
  expect(body.error).toMatch(/isn't available yet/i);
});

test("POST /api/studio still creates a real DesignProject for a genuinely valid, published product (no regression)", async ({ page }) => {
  const res = await page.request.post("/api/studio", {
    data: validBodyFor({
      categorySlug: "custom-apparel",
      subcategorySlug: "t-shirts",
      productSlug: "allpro-men-s-pro-lock-performance-t-shirt",
    }),
  });
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(typeof body.id).toBe("string");
  expect(body.id.length).toBeGreaterThan(0);
});
