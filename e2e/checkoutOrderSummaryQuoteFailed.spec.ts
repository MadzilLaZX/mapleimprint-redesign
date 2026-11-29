import { test, expect } from "@playwright/test";

/** Regression test for a real bug found while verifying the Chit Chats manual-quote fallback: the
 *  Order Summary sidebar (OrderSummary.tsx) couldn't distinguish "still loading" from "quote
 *  request resolved but failed (shipping unavailable)" -- both looked identical to that component
 *  (quoteLoading=false, quote=null), so it kept showing an animated "Calculating…" skeleton
 *  forever even after the main panel had already shown the customer a clear error and a "Request a
 *  Shipping Quote" CTA. No Chit Chats credentials or packaging profiles are needed to reproduce
 *  this: PACKAGING_PROFILES is empty for every product today, so ANY delivery address correctly
 *  and quickly resolves to the shippingUnavailable fallback -- no Square involved, never reaches
 *  the card form.
 *
 *  LOCAL-RUN CAVEAT: /api/checkout/quote calls createAdminClient() unconditionally, which throws
 *  (by design, fail-closed) if SUPABASE_SERVICE_ROLE_KEY is empty -- the deliberate local default
 *  per docs/environment-configuration.md ("leave it unset" when staging's key isn't available
 *  locally). That makes this specific test unable to reach the shippingUnavailable path on a dev
 *  machine without that key configured; it was verified instead against the real deployed Preview
 *  (which has it). This spec is still committed as real regression coverage for whenever a local
 *  SUPABASE_SERVICE_ROLE_KEY is configured (CI, or a future local setup), rather than left
 *  unwritten because of today's local gap. */

test("checkout sidebar shows a clear 'quote pending' message, not a stuck loading skeleton, once the shipping quote fails", async ({ page }) => {
  await page.goto("/products/custom-apparel/t-shirts/allpro-men-s-pro-lock-performance-t-shirt");
  await page.getByRole("button", { name: /increase .* quantity/i }).first().click();
  await page.getByRole("button", { name: "Buy It Blank" }).click();
  await expect(page.getByRole("button", { name: "Added to cart" })).toBeVisible();

  await page.goto("/cart");
  await page.getByRole("link", { name: /checkout/i }).click();
  await page.waitForURL(/\/checkout/);

  await page.getByLabel("Full name").fill("Order Summary Regression Test");
  await page.getByLabel("Email").fill("ordersummary-regression@example.com");
  await page.getByLabel("Phone").fill("6135550123");
  // "Ship to Address" is the default fulfillment method -- no click needed to reveal the form.
  await page.getByLabel("Address").fill("123 Test Street");
  await page.getByLabel("City").fill("Ottawa");
  await page.getByLabel("Province").selectOption({ label: "Ontario" });
  await page.getByLabel("Postal code").fill("K1V 8B9");

  // Main panel: the real, honest error + CTA.
  await expect(page.getByText(/We never guess a shipping price/)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("Request a Shipping Quote")).toBeVisible();

  // Sidebar: must show the new clear "pending" message, never the loading skeleton frozen forever.
  await expect(page.getByText(/Shipping & tax will be confirmed once we have a shipping quote/)).toBeVisible();
  await expect(page.getByText("Calculating shipping and tax…")).not.toBeVisible();
});
