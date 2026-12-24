import { test, expect } from "@playwright/test";
import { mockCheckoutQuote } from "./helpers";

/** Round 3, Phase 3: the cart's own displayed price (item.startingPrice, set once at add-to-cart)
 *  is never refreshed -- the checkout quote is the real, freshly-recomputed server-authoritative
 *  price (computeQuote.ts/priceCartItem.ts never trust the cart's own number). The two can
 *  legitimately disagree if a catalogue price changes in between. Verifies the customer is told
 *  explicitly when that happens, rather than silently charged a different total than the cart
 *  showed -- and that the disclosure does NOT appear when nothing has changed (so it's not noise
 *  on every ordinary checkout). */

test("checkout shows an explicit 'subtotal has been updated' disclosure when the real price differs from the cart's displayed price", async ({ page }) => {
  await page.route("**/api/checkout/quote", (route) => {
    const body = JSON.parse(route.request().postData() ?? "{}");
    const realQuantity = body.items?.[0]?.quantity ?? 1;
    // Return a subtotal that deliberately does NOT match quantity * the cart's own stored unit
    // price (which Playwright's own ProductCustomizer flow will have set to the product's real
    // $13.99 blank price) -- simulates a genuine catalogue price change since add-to-cart.
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        lines: [],
        subtotalCents: 1599 * realQuantity, // was $13.99, "now" $15.99
        fulfillmentMethod: "delivery",
        shippingResolved: false,
        shippingCents: null,
        shippingOption: null,
        shippingUnavailable: false,
        shippingError: null,
        taxCents: null,
        taxProvisional: false,
        taxBreakdown: [],
        totalCents: null,
        estimatedTotalBeforeShippingCents: 1599 * realQuantity,
        currency: "CAD",
      }),
    });
  });

  await page.goto("/products/custom-apparel/t-shirts/allpro-men-s-pro-lock-performance-t-shirt");
  await page.getByRole("button", { name: "Increase M quantity" }).click();
  await page.getByRole("button", { name: "Buy It Blank" }).click();
  await expect(page.getByRole("button", { name: "Added to cart" })).toBeVisible({ timeout: 10_000 });

  await page.goto("/checkout");
  const mobileToggle = page.getByRole("button", { name: /Order Summary/ });
  if (await mobileToggle.isVisible().catch(() => false)) await mobileToggle.click();

  // filter({visible: true}) -- SummaryLines is mounted twice (desktop panel, CSS-hidden on
  // mobile; the mobile accordion, only mounted once expanded above), so on Mobile Chrome a plain
  // text locator is a strict-mode violation (see checkoutOrderSummaryQuoteFailed.spec.ts).
  await expect(page.getByText(/Your subtotal has been updated to \$15\.99/).filter({ visible: true })).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByText(/was \$13\.99/).filter({ visible: true })).toBeVisible();
});

test("checkout shows no price-change disclosure when the real price matches what the cart displayed", async ({ page }) => {
  await mockCheckoutQuote(page);
  await page.goto("/products/custom-apparel/t-shirts/allpro-men-s-pro-lock-performance-t-shirt");
  await page.getByRole("button", { name: "Increase M quantity" }).click();
  await page.getByRole("button", { name: "Buy It Blank" }).click();
  await expect(page.getByRole("button", { name: "Added to cart" })).toBeVisible({ timeout: 10_000 });

  await page.goto("/checkout");
  const mobileToggle = page.getByRole("button", { name: /Order Summary/ });
  if (await mobileToggle.isVisible().catch(() => false)) await mobileToggle.click();

  await expect(page.getByText(/Your subtotal has been updated/)).toHaveCount(0, { timeout: 15_000 });
});
