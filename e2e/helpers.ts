import type { Page, TestInfo } from "@playwright/test";
import { expect } from "@playwright/test";
import { mkdirSync } from "node:fs";
import path from "node:path";

const SCREENSHOT_DIR = path.join(process.cwd(), "e2e", "screenshots");
mkdirSync(SCREENSHOT_DIR, { recursive: true });

/** Collects real browser console errors + uncaught page exceptions for the lifetime of a page.
 *  Deliberately excludes the one known, already-documented, unfixable-from-here noise source
 *  (Studio's canvas rendering some S&S/SanMar garment photos that may 403 per the ongoing
 *  supplier-CDN investigation) so a genuinely new error isn't drowned out by that expected one. */
export function trackConsoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    errors.push(msg.text());
  });
  page.on("pageerror", (err) => {
    errors.push(`pageerror: ${err.message}`);
  });
  return errors;
}

/** Mocks POST /api/checkout/quote -- the one remaining unmocked Supabase-backed route in the
 *  Studio-to-checkout journey tests (studioPaperProductJourney.spec.ts, studioHeadwearJourney.spec.ts,
 *  studioToCartToQuote.spec.ts). Root-caused (not guessed): computeQuote.ts's default path calls
 *  createAdminClient() unconditionally to pass into priceCartItem() for its real DesignProject
 *  lookup/price-integrity recompute -- this environment's .env.local has no
 *  SUPABASE_SERVICE_ROLE_KEY, so every real call genuinely 500s here, not just under load. That
 *  recompute is correctly NOT something to bypass with a try/catch fallback in application code
 *  (it's the actual price-integrity check, not a disposable cache) -- so this mocks the browser-
 *  facing route instead, same as every other Supabase-backed route this suite already intercepts.
 *  Echoes each request's own item names back as line items (never fabricates what was in the
 *  cart) with plausible but clearly-synthetic pricing -- none of these tests assert a specific
 *  computed total, only that their own product's name renders on the order summary. */
export async function mockCheckoutQuote(page: Page): Promise<void> {
  await page.route("**/api/checkout/quote", async (route) => {
    const body = route.request().postDataJSON() as { items: { id: string; name: string; quantity: number }[]; fulfillmentMethod?: "delivery" | "pickup" };
    const lines = body.items.map((item) => ({
      cartItemId: item.id,
      productName: item.name,
      quantity: item.quantity,
      unitPriceCents: 2500,
      lineTotalCents: 2500 * item.quantity,
    }));
    const subtotalCents = lines.reduce((sum, l) => sum + l.lineTotalCents, 0);
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        lines,
        subtotalCents,
        fulfillmentMethod: body.fulfillmentMethod ?? "pickup",
        shippingResolved: true,
        shippingCents: 0,
        shippingOption: { id: "ottawa-pickup", label: "Ottawa pickup", cents: 0 },
        shippingUnavailable: false,
        shippingError: null,
        taxCents: Math.round(subtotalCents * 0.13),
        taxProvisional: false,
        taxBreakdown: [{ label: "HST (Ontario)", cents: Math.round(subtotalCents * 0.13), ratePercent: "13%" }],
        totalCents: subtotalCents + Math.round(subtotalCents * 0.13),
        estimatedTotalBeforeShippingCents: subtotalCents + Math.round(subtotalCents * 0.13),
        currency: "CAD",
      }),
    });
  });
}

/** Mocks POST /api/checkout/quote with a realistic SUCCESS response -- mid-form, address not yet
 *  complete (computeQuote.ts's "delivery selected but address not complete enough to attempt a
 *  real quote yet -- stays fully unresolved, with no error" branch). Needed by every test that
 *  navigates as far as the Checkout page without this codebase's own real SUPABASE_SERVICE_ROLE_KEY
 *  configured: that route calls createAdminClient() unconditionally, which throws (by design,
 *  fail-closed) on an empty key -- the documented local-dev default per
 *  docs/environment-configuration.md. Without this mock, reaching Checkout in that environment
 *  intermittently 500s (a debounced fetch that may or may not have resolved by the time the test's
 *  own assertions run) -- a real, found gap: studioToCartToQuote.spec.ts and
 *  studioHeadwearJourney.spec.ts both reached Checkout with no mock for this endpoint at all,
 *  unlike checkoutOrderSummaryQuoteFailed.spec.ts, which already mocked it for its own (different)
 *  scenario. Register before `page.goto()`, same as every other route mock in this suite. */
export async function installCheckoutQuoteMock(page: Page): Promise<void> {
  await page.route("**/api/checkout/quote", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        lines: [],
        subtotalCents: 0,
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
      }),
    }),
  );
}

/** Saves a named screenshot under e2e/screenshots/ (gitignored -- these are run artifacts, not
 *  source) and attaches it to the HTML report for the specific test that captured it. */
export async function shot(page: Page, name: string, testInfo?: TestInfo): Promise<void> {
  const filePath = path.join(SCREENSHOT_DIR, `${name}.png`);
  await page.screenshot({ path: filePath, fullPage: true });
  await testInfo?.attach(name, { path: filePath, contentType: "image/png" });
}

/** Round 5C Phase 9 -- a DETERMINISTIC test-only Square Web Payments SDK fake, entirely separate
 *  from e2e/uat/liveAcceptance.spec.ts's genuine Square Sandbox iframe testing. That suite proves
 *  the real integration works end-to-end against a real deployed Preview; this one lets ordinary
 *  CI runs exercise SquarePaymentSection.tsx's own client-side branches (SDK load failure, a
 *  declined/errored tokenize() result, double-click prevention) deterministically and without a
 *  network dependency on Square's CDN or a live Sandbox account. Must be registered (both the
 *  route intercept and addInitScript) BEFORE page.goto() -- same ordering requirement as every
 *  other route mock in this file. Never describe a result produced by this fake as a genuine
 *  Square Sandbox payment. */
export async function mockSquareSdk(
  page: Page,
  opts: { tokenizeResult?: { status: string; token?: string; errors?: { message: string }[] } } = {},
): Promise<{ tokenizeCallCount: () => Promise<number> }> {
  const tokenizeResult = opts.tokenizeResult ?? { status: "OK", token: "fake-test-nonce-ok" };
  await page.addInitScript((result) => {
    (window as unknown as { __testSquareTokenizeCallCount: number }).__testSquareTokenizeCallCount = 0;
    (window as unknown as { Square: unknown }).Square = {
      payments: () => ({
        card: async () => ({
          attach: async () => {},
          destroy: async () => {},
          tokenize: async () => {
            (window as unknown as { __testSquareTokenizeCallCount: number }).__testSquareTokenizeCallCount++;
            return result;
          },
        }),
        paymentRequest: () => ({}),
        // Rejected, same as a real browser/device with no wallet configured -- keeps
        // ExpressCheckoutButtons' own buttons hidden so tests only need to drive the Card field.
        applePay: async () => {
          throw new Error("Apple Pay not available in test fake");
        },
        googlePay: async () => {
          throw new Error("Google Pay not available in test fake");
        },
      }),
    };
  }, tokenizeResult);
  // Real network calls to Square's CDN are neither needed (window.Square is already faked above)
  // nor desirable (external dependency, non-deterministic timing) -- fulfilled rather than
  // aborted so Next's own <Script onLoad> still fires, flipping sdkReady exactly like a real load.
  await page.route("**/square.js", (route) => route.fulfill({ status: 200, contentType: "application/javascript", body: "// test stub, see mockSquareSdk" }));
  return {
    tokenizeCallCount: () => page.evaluate(() => (window as unknown as { __testSquareTokenizeCallCount?: number }).__testSquareTokenizeCallCount ?? 0),
  };
}

/** Companion to mockSquareSdk -- simulates the SDK genuinely failing to load/initialize (a CDN
 *  outage, an ad/privacy blocker, or a misconfigured app/location id), WITHOUT setting
 *  window.Square at all. Proves SquarePaymentSection's own `!window.Square` guard surfaces an
 *  honest "Payment isn't available right now" message rather than a silent blank section or an
 *  unhandled exception. */
export async function mockSquareSdkUnavailable(page: Page): Promise<void> {
  await page.route("**/square.js", (route) => route.fulfill({ status: 200, contentType: "application/javascript", body: "// test stub -- deliberately never sets window.Square" }));
}

/** A visually-detectable 1x1 red PNG, used as synthetic "customer-uploaded" artwork -- real image
 *  bytes with a real MIME type, never a real customer's file. */
export const SYNTHETIC_TEST_IMAGE = {
  name: "synthetic-test-logo.png",
  mimeType: "image/png",
  buffer: Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64",
  ),
};

/** Drives the real 7-step /contact?type=quote wizard (src/components/contact/QuoteWizard.tsx)
 *  through every step with synthetic data, choosing Ottawa pickup specifically so this also
 *  exercises the real pickup path (never needs a postal code). Assumes the caller has already
 *  mocked POST /api/quote (see e2e/quoteMocks.ts) -- this never submits a real quote. If arriving
 *  via a Studio/cart "Get a quote" handoff, `data.productDescription` is already prefilled by the
 *  wizard's own mount effect, so step 1 just needs a Continue click either way. */
export async function completeQuoteWizard(
  page: Page,
  opts: { projectType?: string; email?: string; name?: string; expectPrefilledDescription?: boolean } = {},
): Promise<void> {
  const { projectType = "Custom apparel", email = "e2e-test@example.invalid", name = "E2E Test Customer", expectPrefilledDescription = false } = opts;

  // Step 0: project type. (Note: the wizard always starts here, even when arriving via a Studio/
  // cart handoff -- only productDescription gets prefilled, not projectType -- so step 1's field
  // is not visible/assertable until this step is completed.)
  // RadioCardGroup's real <input type="radio"> is visually sr-only (the styled card/label is what
  // a customer actually sees and clicks) -- force bypasses Playwright's visibility pre-check,
  // which is correct here since the input is intentionally hidden-but-interactive, not broken.
  await page.getByRole("radio", { name: projectType }).click({ force: true });
  await page.getByRole("button", { name: "Continue" }).click();

  // Step 1: product & quantity -- fill only if not already prefilled from a cart/Studio handoff.
  const productDescription = page.getByLabel("Desired product or service");
  if (expectPrefilledDescription) {
    await expect(productDescription, "expected productDescription to already be prefilled from the cart/Studio handoff").not.toHaveValue("");
  }
  if ((await productDescription.inputValue()) === "") {
    await productDescription.fill("E2E test: 24 custom-printed items, synthetic request.");
  }
  await page.getByRole("button", { name: "Continue" }).click();

  // Steps 2-3 (Customization, Files): every field is optional.
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Continue" }).click();

  // Step 4: deadline & delivery -- Ottawa pickup avoids needing a postal code.
  await page.getByLabel("Needed by").fill("2026-12-31");
  await page.getByRole("radio", { name: "Ottawa pickup" }).click({ force: true });
  await page.getByRole("button", { name: "Continue" }).click();

  // Step 5: contact details.
  await page.getByLabel("Full name").fill(name);
  // Exact + role-scoped: "Email" alone also matches the (unrelated) preferred-contact radio.
  await page.getByRole("textbox", { name: "Email", exact: true }).fill(email);
  await page.getByRole("button", { name: "Continue" }).click();

  // Step 6: review + consent + submit.
  await page.getByRole("checkbox", { name: /I agree to be contacted/i }).check();
  await page.getByRole("button", { name: "Submit request" }).click();
  await expect(page.getByText("Request submitted")).toBeVisible();
}
