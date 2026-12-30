import { test, expect } from "@playwright/test";
import { installFailedCheckoutQuoteMock } from "./checkoutQuoteMocks";

/** Round 6 Phase 1: verifies the FAILURE half of "functioning checkout quote path, both
 *  successful and failed scenarios" -- the companion to visualResponsiveSweep.spec.ts's
 *  "checkout-with-items" surface (which now covers the success path via the same mock file).
 *
 *  This is a genuinely different scenario from checkoutOrderSummaryQuoteFailed.spec.ts's existing
 *  coverage: that file mocks a *resolved* 200 quote whose shipping-rate ATTEMPT failed
 *  (shippingUnavailable:true inside an otherwise-successful body) -- a normal, expected outcome
 *  computeQuote.ts documents as "never an HTTP error". This test instead mocks the REQUEST itself
 *  failing -- the real 503 SERVICE_UNAVAILABLE shape src/lib/checkout/checkoutServiceError.ts now
 *  returns when a required backend dependency (e.g. a missing Supabase credential) can't even be
 *  constructed, the exact crash this phase fixed. Confirms: (1) the customer sees the real,
 *  sanitized, friendly message -- never a raw crash, blank page, or leaked credential detail: (2)
 *  the cart items are still intact and visible, never silently cleared, per the directive's
 *  explicit "preserve cart/designs" requirement. */
test("checkout shows a friendly, sanitized error (and keeps the cart intact) when the quote backend is genuinely unavailable", async ({ page }) => {
  await installFailedCheckoutQuoteMock(page);

  await page.goto("/products/custom-apparel/t-shirts/allpro-men-s-pro-lock-performance-t-shirt");
  // A size must be selected before "Buy It Blank" is actionable for this apparel product -- same
  // reused step checkoutOrderSummaryQuoteFailed.spec.ts/cartMultipleProducts.spec.ts already use.
  await page.getByRole("button", { name: /increase .* quantity/i }).first().click();
  await page.getByRole("button", { name: "Buy It Blank" }).click();
  await expect(page.getByRole("button", { name: "Added to cart" })).toBeVisible();

  await page.goto("/cart");
  await page.getByRole("link", { name: /checkout/i }).click();
  await page.waitForURL(/\/checkout/);

  // The real, customer-facing message from checkoutServiceError.ts -- never a raw error, a stack
  // trace, or any mention of Supabase/env vars.
  await expect(
    page.getByText(
      "We're having trouble calculating your order total right now. Your cart and any designs are still saved",
    ),
  ).toBeVisible({ timeout: 15_000 });

  const pageText = await page.locator("body").innerText();
  expect(pageText).not.toMatch(/SUPABASE|SERVICE_ROLE_KEY|is not set/i);

  // Cart/design preservation (directive's explicit requirement): the item that was already in the
  // cart before the failed quote must still be there, not silently cleared by the error.
  const mobileToggle = page.getByRole("button", { name: /Order Summary/ });
  if (await mobileToggle.isVisible().catch(() => false)) await mobileToggle.click();
  await expect(page.getByText("Men's Pro-Lock Performance T-Shirt").filter({ visible: true })).toBeVisible();
});
