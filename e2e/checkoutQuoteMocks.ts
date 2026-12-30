import type { Page } from "@playwright/test";

/** Mocks POST /api/checkout/quote at the browser network layer -- same established pattern as
 *  studioMocks.ts/quoteMocks.ts. Round 6 Phase 1: the REAL route needs a real
 *  SUPABASE_SERVICE_ROLE_KEY, which this e2e environment deliberately runs without (matching
 *  local dev, per e2e-playwright.yml's own header comment) -- so before this file existed, the
 *  visual sweep's "checkout-with-items" surface could only ever exercise the route's FAILURE
 *  path, never a genuinely functioning quote. Mocking the response here lets the REAL
 *  CheckoutClient/OrderSummary UI code render a real, successful quote end to end (every
 *  computation, every render branch) without needing a live backend credential in this workflow
 *  -- the "isolated infrastructure" the Round 6 directive asks for. */

const SYNTHETIC_LINE_CENTS = 2499; // matches SYNTHETIC_CART's startingPrice in visualResponsiveSweep.spec.ts

/** The real, honest `computeQuote()` response for a "delivery, no address entered yet" request
 *  -- the exact state the checkout page is in immediately after load, before any form filling.
 *  Not an optimistic fabrication: this mirrors computeQuote.ts's own documented PROGRESSIVE
 *  RESOLUTION behavior (subtotal known immediately, shipping/tax genuinely unresolved, never a
 *  guessed zero) for this exact request shape. */
export async function installSuccessfulCheckoutQuoteMock(page: Page, quantity = 2): Promise<void> {
  await page.route("**/api/checkout/quote", async (route) => {
    if (route.request().method() !== "POST") {
      await route.fulfill({ status: 405, json: { error: "unexpected method in e2e mock" } });
      return;
    }
    const subtotalCents = SYNTHETIC_LINE_CENTS * quantity;
    await route.fulfill({
      json: {
        lines: [
          {
            cartItemId: "visual-sweep-synthetic-item",
            productName: "Visual Sweep Synthetic Test Item",
            categorySlug: "custom-apparel",
            colourName: null,
            sizeBreakdown: null,
            quantity,
            unitPriceCents: SYNTHETIC_LINE_CENTS,
            lineTotalCents: subtotalCents,
            customizationType: null,
            designProjectId: null,
            designFrozenRevision: null,
            unitWeightLb: null,
            productId: null,
          },
        ],
        subtotalCents,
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
        estimatedTotalBeforeShippingCents: null,
        currency: "CAD",
      },
    });
  });
}

/** The real, structured 503 `computeQuote()`/`/api/checkout/quote` now returns when a required
 *  backend dependency (e.g. the Supabase service-role credential) is genuinely unavailable --
 *  see src/lib/checkout/checkoutServiceError.ts. Lets a test verify the FAILURE scenario's
 *  customer-facing UI (CheckoutClient's `quoteError` message) without needing to actually break a
 *  real credential to produce it. */
export async function installFailedCheckoutQuoteMock(page: Page): Promise<void> {
  await page.route("**/api/checkout/quote", async (route) => {
    if (route.request().method() !== "POST") {
      await route.fulfill({ status: 405, json: { error: "unexpected method in e2e mock" } });
      return;
    }
    await route.fulfill({
      status: 503,
      json: {
        error:
          "We're having trouble calculating your order total right now. Your cart and any designs are still saved — please try again in a moment, or contact us if this keeps happening.",
        code: "SERVICE_UNAVAILABLE",
      },
    });
  });
}
