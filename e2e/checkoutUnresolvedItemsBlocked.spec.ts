import { test, expect } from "@playwright/test";

/** Round 3, Phase 3: "Ensure unavailable/quote-only products cannot enter unsupported paid
 *  checkout." computeQuote.ts returns a 422 with `unresolvedItems` (never a silent 200) whenever
 *  any cart line fails priceCartItem.ts's server-side validation -- a quote-only/draft/unknown
 *  product, an invalid variant, or an invalid quantity (see priceCartItem.test.ts's 30 cases).
 *  This test verifies the OTHER half of that guarantee: CheckoutClient.tsx actually surfaces that
 *  422 to the customer (rather than silently ignoring it) and gates the Payment step behind it --
 *  `canShowPayment` requires `unresolvedItems.length === 0` (CheckoutClient.tsx:127). Belt-and-
 *  suspenders: /api/checkout/pay/route.ts independently re-checks the same condition at payment
 *  time, so this isn't the only gate -- but a customer should never even SEE a payment form while
 *  the cart is known-unresolvable. */

test("checkout surfaces a clear banner and withholds the Payment section when the server reports an item isn't ready for checkout", async ({ page }) => {
  await page.route("**/api/checkout/quote", (route) =>
    route.fulfill({
      status: 422,
      contentType: "application/json",
      body: JSON.stringify({
        error: "Some items in your cart can't be checked out yet.",
        unresolvedItems: [{ cartItemId: "synthetic-test-item", reason: "This product requires a custom quote." }],
      }),
    }),
  );

  await page.goto("/products/custom-apparel/t-shirts/allpro-men-s-pro-lock-performance-t-shirt");
  await page.getByRole("button", { name: "Increase M quantity" }).click();
  await page.getByRole("button", { name: "Buy It Blank" }).click();
  await expect(page.getByRole("button", { name: "Added to cart" })).toBeVisible({ timeout: 10_000 });

  await page.goto("/checkout");

  await expect(page.getByText("Some items in your cart aren't ready for checkout yet.")).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByRole("link", { name: "Go back to your cart" })).toBeVisible();

  // The Payment section's heading is always visible by design (CheckoutClient.tsx's own
  // comment: "always visible from the start, never a section that only appears once ready") --
  // but the real Square card form (#square-card-container, SquarePaymentSection.tsx) must never
  // mount while any item is unresolved. canShowPayment's unresolvedItems.length === 0 condition
  // gates it entirely; the "pending" placeholder ("Secure payment" / "Continue to payment")
  // renders in its place instead.
  await expect(page.locator("#square-card-container")).toHaveCount(0);
});
