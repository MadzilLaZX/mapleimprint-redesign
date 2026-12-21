import { test, expect } from "@playwright/test";

/** Regression test for a real bug found while verifying the Chit Chats manual-quote fallback: the
 *  Order Summary sidebar (OrderSummary.tsx) couldn't distinguish "still loading" from "quote
 *  request resolved but failed (shipping unavailable)" -- both looked identical to that component
 *  (quoteLoading=false, quote=null), so it kept showing an animated "Calculating…" skeleton
 *  forever even after the main panel had already shown the customer a clear error and a "Request a
 *  Shipping Quote" CTA.
 *
 *  CORRECTED (2026-12-22): this test's own mock response shape was wrong, not the app. A shipping
 *  failure from computeQuote() (src/lib/checkout/computeQuote.ts) is NOT a 422 with a top-level
 *  `error` field -- computeQuote always resolves subtotal/tax and returns a normal 200
 *  QuoteResponseBody with `shippingUnavailable: true` and `shippingError: "<message>"` embedded in
 *  it (confirmed by reading that function directly: shippingUnavailable/shippingError are set
 *  inside its try/catch around shippingProvider.getOptions(), then returned as part of the same
 *  `response` object regardless). The previous version of this mock (422 + `{error,
 *  shippingUnavailable}`) matches /api/checkout/pay's DIFFERENT error shape for the SAME
 *  underlying error class, not /api/checkout/quote's -- confirmed live, this mock never actually
 *  matched what the real endpoint produces, which is why CheckoutClient.tsx's error-path branch
 *  (quoteError && !shippingUnavailable, src/components/checkout/CheckoutClient.tsx:651) rendered
 *  instead of the intended one (quoteError && shippingUnavailable / !quoteError &&
 *  shippingUnavailable, lines 615/633) -- `quote` was always null on that fabricated 422, and
 *  `shippingUnavailable` is derived from `quote?.shippingUnavailable`, never from an error body.
 *
 *  Mocks the network response for POST /api/checkout/quote directly rather than relying on the
 *  real backend path actually producing that response. This is a deliberate fix, this round, for a
 *  genuinely deterministic local-only failure: /api/checkout/quote calls createAdminClient()
 *  unconditionally, which throws (by design, fail-closed) if SUPABASE_SERVICE_ROLE_KEY is empty --
 *  the deliberate local default per docs/environment-configuration.md ("leave it unset" when
 *  staging's key isn't available locally) -- so this test could never reach the shippingUnavailable
 *  path on a plain local checkout (it had to be verified against the real deployed Preview
 *  instead). Mocking the response is also a MORE PRECISE regression test for what this spec
 *  actually claims to cover: the frontend's reaction to a resolved-but-failed quote, isolated from
 *  whatever the real backend (Supabase, Chit Chats, packaging profiles) happens to currently do. */

test("checkout sidebar resolves to the real 'Shipping: To be confirmed' row, not a stuck loading skeleton, once a quote resolves with shippingUnavailable", async ({ page }) => {
  await page.route("**/api/checkout/quote", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        lines: [],
        subtotalCents: 2500,
        fulfillmentMethod: "delivery",
        shippingResolved: false,
        shippingCents: null,
        shippingOption: null,
        shippingUnavailable: true,
        shippingError: "We couldn't get a shipping rate for this address right now. Please try again or contact us.",
        taxCents: 325,
        taxProvisional: true,
        taxBreakdown: [],
        totalCents: null,
        estimatedTotalBeforeShippingCents: 2825,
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

  // Sidebar: this is a RESOLVED quote (res.ok was true, quote is set, quoteError stays null) that
  // merely has shippingUnavailable:true -- OrderSummary.tsx's own header comment is explicit that
  // this case must render the real "Shipping: To be confirmed" row, NOT the generic quoteFailed
  // pending paragraph ("Shipping & tax will be confirmed once we have a shipping quote for this
  // order."), which is reserved for a genuine network/parse-level failure (quoteFailed=true) -- a
  // case this test doesn't simulate at all. Asserting on the pending paragraph here would be
  // asserting the WRONG branch rendered; the real regression this test guards against is the
  // sidebar getting stuck on the initial loading skeleton forever once a response -- any
  // response, including this one -- has actually arrived.
  //
  // filter({ visible: true }), not a plain getByText -- SummaryLines is mounted twice (the
  // desktop panel, CSS-hidden on mobile; the mobile accordion, only mounted once expanded above),
  // so on Mobile Chrome after expanding, two identical elements can exist and a plain text locator
  // is a strict-mode violation. Only one of the two is ever actually visible at a time.
  await expect(page.getByText("To be confirmed").filter({ visible: true })).toBeVisible();
  await expect(page.getByText("Estimated total before shipping").filter({ visible: true })).toBeVisible();
  // The initial-load skeleton's accessible text (SummaryLines' sr-only "Calculating your total…",
  // OrderSummary.tsx) must be gone once a real response has resolved -- it only ever exists before
  // the very first quote response arrives (quoteLoading && !quote).
  await expect(page.getByText("Calculating your total…")).toHaveCount(0);
  // The genuine-failure pending message must NOT appear either -- this quote resolved; nothing
  // about this scenario is a quoteFailed (network/parse) failure.
  await expect(page.getByText(/Shipping & tax will be confirmed once we have a shipping quote/)).toHaveCount(0);
});
