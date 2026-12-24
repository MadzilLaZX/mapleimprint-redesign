import { test, expect } from "@playwright/test";

/** Regression test for a real bug found while verifying the Chit Chats manual-quote fallback: the
 *  Order Summary sidebar (OrderSummary.tsx) couldn't distinguish "still loading" from "quote
 *  request resolved but failed (shipping unavailable)" -- both looked identical to that component
 *  (quoteLoading=false, quote=null), so it kept showing an animated "Calculating…" skeleton
 *  forever even after the main panel had already shown the customer a clear error and a "Request a
 *  Shipping Quote" CTA.
 *
 *  CORRECTED (2026-12-23, independently found and fixed on two separate branches with the same
 *  diagnosis): this mock previously simulated a 422 error response with `shippingUnavailable`
 *  inside the error body -- that was wrong on the real contract: computeQuote.ts
 *  (src/lib/checkout/computeQuote.ts) resolves a failed shipping-rate ATTEMPT as a perfectly normal
 *  200 response whose `shippingUnavailable` field is `true` alongside the rest of a successfully-
 *  computed quote (subtotal, tax, lines), never an HTTP error (`ok: false` is reserved for an empty
 *  cart or unresolvable cart items). Confirmed directly by reading that function's real body and
 *  OrderSummary.tsx's own `CheckoutQuote` interface comment ("a resolved quote that simply has
 *  shippingUnavailable:true, which still renders normally"). The OLD mock asserted a response shape
 *  the real server has never produced under the current contract -- a stale test, not an app bug:
 *  CheckoutClient.tsx's own `shippingUnavailable = quote?.shippingUnavailable ?? false` already
 *  reads exactly this field from exactly this (200, resolved) shape; a 422 mock set `quote` to
 *  `null` via the error branch, which is why `shippingUnavailable` was always false and the richer
 *  messaging never appeared. Mocking the network response at all (rather than relying on the real
 *  backend producing this path) remains correct and necessary: /api/checkout/quote calls
 *  createAdminClient() unconditionally, which throws (by design, fail-closed) if
 *  SUPABASE_SERVICE_ROLE_KEY is empty -- the deliberate local default per
 *  docs/environment-configuration.md -- so this path could never be reached on a plain local
 *  checkout without mocking it. */

test("checkout sidebar shows the real resolved breakdown (shipping honestly 'To be confirmed', never free/$0, never a stuck loading skeleton) once a shipping-rate attempt genuinely fails", async ({ page }) => {
  const SHIPPING_ERROR_MESSAGE = "We couldn't get a shipping rate for this address right now. Please try again or contact us.";
  await page.route("**/api/checkout/quote", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        lines: [],
        subtotalCents: 1399,
        fulfillmentMethod: "delivery",
        shippingResolved: false,
        shippingCents: null,
        shippingOption: null,
        shippingUnavailable: true,
        shippingError: SHIPPING_ERROR_MESSAGE,
        taxCents: 182,
        taxProvisional: true,
        taxBreakdown: [{ label: "HST", cents: 182, ratePercent: "13%" }],
        // Never a confirmed final total while shipping is unresolved -- computeQuote.ts's own
        // invariant ("never includes an unconfirmed shipping amount in a final payable total").
        totalCents: null,
        estimatedTotalBeforeShippingCents: 1581,
        currency: "CAD",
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

  // On narrow viewports, OrderSummary renders as a collapsed accordion (mobileOpen starts false)
  // instead of the desktop always-expanded panel -- expand it before asserting on its contents, or
  // every assertion below resolves to a real but genuinely hidden element.
  const mobileToggle = page.getByRole("button", { name: /Order Summary/ });
  if (await mobileToggle.isVisible().catch(() => false)) await mobileToggle.click();

  // Sidebar: a shipping-unavailable response is still a REAL, resolved quote (not a request
  // failure, see this file's own header) -- OrderSummary.tsx's `quoteFailed` prop
  // (`Boolean(quoteError) && !unresolvedItems.length`) is false here, so the sidebar shows the
  // real Subtotal/Shipping/Tax breakdown (SummaryLines' `quote ?` branch), never the generic
  // "Shipping & tax will be confirmed..." fallback (that's reserved for a genuine request
  // failure) and never the loading skeleton frozen forever.
  // filter({ visible: true }), not a plain getByText -- SummaryLines is mounted twice (the
  // desktop panel, CSS-hidden on mobile; the mobile accordion, only mounted once expanded above),
  // so on Mobile Chrome after expanding, two identical elements exist and a plain text locator is
  // a strict-mode violation. Only one of the two is ever actually visible at a time.
  await expect(page.getByText("Subtotal").filter({ visible: true })).toBeVisible();
  await expect(page.getByText("Estimated total before shipping").filter({ visible: true })).toBeVisible();
  // THE CORE INVARIANT this test exists to protect (explicit per the release-candidate task):
  // unavailable shipping must never be represented as free shipping or a confirmed $0.00 charge.
  // "To be confirmed" is the only honest value here -- never "Free" (which this same Row would
  // show for a genuinely resolved $0 rate) and never a literal "$0.00".
  const shippingRow = page.getByText("Shipping", { exact: true }).locator("..").filter({ visible: true }).first();
  await expect(shippingRow).toContainText("To be confirmed");
  await expect(shippingRow).not.toContainText("Free");
  await expect(shippingRow).not.toContainText("$0.00");
  // The initial-load skeleton's accessible text (SummaryLines' sr-only "Calculating your total…",
  // OrderSummary.tsx) must be gone once a real response has resolved -- it only ever exists before
  // the very first quote response arrives (quoteLoading && !quote).
  await expect(page.getByText("Calculating your total…")).toHaveCount(0);
  // The genuine-failure pending message must NOT appear either -- this quote resolved; nothing
  // about this scenario is a quoteFailed (network/parse) failure.
  await expect(page.getByText(/Shipping & tax will be confirmed once we have a shipping quote/)).toHaveCount(0);
});
