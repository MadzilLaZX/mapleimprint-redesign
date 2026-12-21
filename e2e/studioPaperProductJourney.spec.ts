import { test, expect } from "@playwright/test";
import { installStudioMocks } from "./studioMocks";
import { trackConsoleErrors, shot, installCheckoutQuoteMock } from "./helpers";

/** Verifies Studio customization for a real, self-service-priced HOUSE product (business cards --
 *  houseProductKind "business-card") going through PaperProductConfigurator -> Studio -> cart ->
 *  checkout. Genuinely new coverage: every prior Studio journey test covers either a supplier-
 *  sourced apparel/headwear product (ProductCustomizer) or drinkware (which is deliberately
 *  force-routed to Request a Quote regardless of price -- see StudioClient.tsx's `requiresQuote`,
 *  driven only by drinkwareConfigFor()). Business cards have real computed pricing
 *  (quoteBusinessCard()) and requiresQuote is hardcoded false for every non-drinkware family, so
 *  this confirms -- rather than assumes from reading the code -- that a real house product with
 *  real pricing actually reaches the normal "Approve & add to cart" path, not a forced quote.
 *
 *  Uses installStudioMocks (sideType "front" -- the mock type doesn't model "card-front"
 *  specifically, but its dims branch only special-cases "mug-wrap"; "front" exercises the exact
 *  same generic Studio editing mechanics this test actually needs) for the same reason every
 *  other local Studio spec does: this environment's .env.local has no SUPABASE_SERVICE_ROLE_KEY,
 *  so a real (unmocked) GET /api/studio/[id] 500s here regardless of product type -- confirmed by
 *  directly POSTing a real "card-front" project to the real local route and observing the exact
 *  same "SUPABASE_SERVICE_ROLE_KEY is not set" 500 on the follow-up GET, not a defect in how the
 *  route handles a paper-product payload specifically. The real POST itself was confirmed to
 *  accept a "card-front" sideType and return a real id (200) in that same direct check. */

test("business cards (house product, real self-service pricing): configure -> Studio -> text -> real cart -> real checkout order summary", async ({ page }, testInfo) => {
  const errors = trackConsoleErrors(page);
  await installCheckoutQuoteMock(page);
  await installStudioMocks(page, {
    sideType: "front",
    productSlug: "business-cards",
    categorySlug: "business-printing",
    subcategorySlug: "business-cards",
    productName: "Business Cards",
  });

  await page.goto("/products/business-printing/business-cards/business-cards");
  await expect(page.getByRole("heading", { name: "Business Cards" })).toBeVisible();

  // Default selections (Matte stock, single-sided, qty 100) already quote a real price -- no
  // interaction needed beyond clicking through, matching how a customer who accepts the defaults
  // would actually use this page.
  await expect(page.getByText(/^\$[\d.]+ for \d/)).toBeVisible();
  await page.getByRole("button", { name: /Design Your Cards/ }).click();
  await page.waitForURL(/\/studio\//, { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });

  await page.getByRole("button", { name: "Text" }).click();
  await page.getByRole("button", { name: /add heading/i }).click();
  await page.getByLabel("Edit text").press("Enter");
  await shot(page, `business-card-studio-designed-${testInfo.project.name}`, testInfo);

  await page.getByRole("button", { name: "Review", exact: true }).click();
  // The real assertion for this test: a non-drinkware house product with real pricing offers the
  // normal cart path, NOT a forced "Approve & Request a Quote" (drinkware's own button text).
  const addToCartButton = page.getByRole("button", { name: "Approve & add to cart" });
  await expect(addToCartButton).toBeVisible({ timeout: 10_000 });
  await addToCartButton.click();
  await expect(page.getByText("Added to Cart")).toBeVisible({ timeout: 10_000 });

  await page.goto("/cart");
  await expect(page.getByText("Business Cards", { exact: false })).toBeVisible();
  await expect(page.getByText("CUSTOM DESIGN")).toBeVisible();
  await expect(page.getByText(/\$\d/).first()).toBeVisible();
  await shot(page, `business-card-cart-${testInfo.project.name}`, testInfo);

  await page.getByRole("link", { name: "Proceed to checkout" }).click();
  await expect(page).toHaveURL(/\/checkout/);
  if ((page.viewportSize()?.width ?? 0) < 1024) {
    await page.getByRole("button", { name: /Order Summary/ }).click();
  }
  await expect(page.getByText("Business Cards", { exact: false }).filter({ visible: true })).toBeVisible();
  await shot(page, `business-card-checkout-${testInfo.project.name}`, testInfo);

  expect(errors, `console errors in business-card Studio journey: ${errors.join("\n")}`).toEqual([]);
});
