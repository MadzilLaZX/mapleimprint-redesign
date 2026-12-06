import { test, expect } from "@playwright/test";

/** Regression test for a real bug found while verifying the Chit Chats manual-quote fallback: the
 *  Order Summary sidebar (OrderSummary.tsx) couldn't distinguish "still loading" from "quote
 *  request resolved but failed (shipping unavailable)" -- both looked identical to that component
 *  (quoteLoading=false, quote=null), so it kept showing an animated "Calculating…" skeleton
 *  forever even after the main panel had already shown the customer a clear error and a "Request a
 *  Shipping Quote" CTA.
 *
 *  Mocks the network response for POST /api/checkout/quote directly (exact shape confirmed from
 *  that route's own code: `{ error, shippingUnavailable: true }` at 422, CheckoutClient.tsx's own
 *  consumption of it) rather than relying on the real backend path actually producing that
 *  response. This is a deliberate fix, this round, for a genuinely deterministic local-only
 *  failure: /api/checkout/quote calls createAdminClient() unconditionally, which throws (by
 *  design, fail-closed) if SUPABASE_SERVICE_ROLE_KEY is empty -- the deliberate local default per
 *  docs/environment-configuration.md ("leave it unset" when staging's key isn't available
 *  locally) -- so this test could never reach the shippingUnavailable path on a plain local
 *  checkout (it had to be verified against the real deployed Preview instead). Mocking the
 *  response is also a MORE PRECISE regression test for what this spec actually claims to cover:
 *  the frontend's reaction to a resolved-but-failed quote, isolated from whatever the real backend
 *  (Supabase, Chit Chats, packaging profiles) happens to currently do. */

test("checkout sidebar shows a clear 'quote pending' message, not a stuck loading skeleton, once the shipping quote fails", async ({ page }) => {
  await page.route("**/api/checkout/quote", (route) =>
    route.fulfill({
      status: 422,
      contentType: "application/json",
      body: JSON.stringify({
        error: "We couldn't get a shipping rate for this address right now. Please try again or contact us.",
        shippingUnavailable: true,
      }),
    }),
  );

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
  // getByRole, not getByText -- the paragraph's own body copy ("Request a shipping quote
  // instead...") is a case-insensitive substring match for the same text, so getByText resolves
  // to both the paragraph and the link (a strict-mode violation) once this test can actually reach
  // this rendered state. Scoping to the link's accessible role is the real, distinguishing
  // assertion this test should have made all along.
  await expect(page.getByRole("link", { name: "Request a Shipping Quote" })).toBeVisible();

  // Sidebar: must show the new clear "pending" message, never the loading skeleton frozen forever.
  await expect(page.getByText(/Shipping & tax will be confirmed once we have a shipping quote/)).toBeVisible();
  await expect(page.getByText("Calculating shipping and tax…")).not.toBeVisible();
});
