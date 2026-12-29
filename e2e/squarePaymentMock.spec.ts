import { test, expect } from "@playwright/test";
import { mockCheckoutQuote, mockSquareSdk, mockSquareSdkUnavailable } from "./helpers";

/** Round 5C Phase 9 -- deterministic, test-only coverage of SquarePaymentSection.tsx's own
 *  client-side branches via a fake window.Square (see helpers.ts's mockSquareSdk). Entirely
 *  separate from e2e/uat/liveAcceptance.spec.ts's genuine Square Sandbox testing -- nothing here
 *  is a real payment, and nothing here should ever be described as one. /api/checkout/pay itself
 *  is mocked per test (never a real Supabase/Square call), isolating these assertions to the
 *  CLIENT's own handling of each outcome: UI feedback, cart preservation/clearing, and
 *  double-submission prevention.
 *
 *  REAL CI FAILURE, root-caused (not a flake, not a selector bug): e2e-playwright.yml's own
 *  "Run Playwright" step force-sets CHECKOUT_DISABLED=true for every job, unconditionally, by
 *  deliberate design ("this job must never be able to exercise a real checkout path, in CI or
 *  anywhere else" -- that workflow's own header comment). CheckoutClient.tsx honours that flag by
 *  never rendering SquarePaymentSection at all -- CheckoutDisabledPanel takes its place
 *  unconditionally -- so every test below that expects "#square-card-container" or the real Pay
 *  button can NEVER pass in this pipeline, no matter how the selectors are written: there is
 *  nothing on the page for them to find. Confirmed via this exact CI run's logs (`gh run
 *  52601878021`): all 6 tests failed identically, every one immediately after
 *  addBlankItemAndReachCheckout() with "element(s) not found" for whichever real-payment-UI
 *  element that specific test looked for next. Skipping cleanly in THAT pipeline (rather than
 *  leaving these as red failures that look like real regressions), via the
 *  test.skip(condition, reason) pattern e2e/uat/liveAcceptance.spec.ts already uses for its own
 *  environment-dependent limitation.
 *
 *  RESOLVED (Round 5C Phase 1, Final Completion Directive): this file now has its own dedicated,
 *  isolated CI workflow -- .github/workflows/checkout-isolated.yml -- which leaves
 *  CHECKOUT_DISABLED unset (so SquarePaymentSection genuinely renders) and runs ONLY this file.
 *  Every test below runs for real there; the skip guard above only ever fires in
 *  e2e-playwright.yml, which must keep CHECKOUT_DISABLED=true permanently. See that workflow
 *  file's own header comment for the full list of isolation guarantees (no real Square
 *  credentials, no real Supabase writes, no real payment possible). */

async function addBlankItemAndReachCheckout(page: import("@playwright/test").Page) {
  test.skip(
    process.env.CHECKOUT_DISABLED?.trim().toLowerCase() === "true",
    "CHECKOUT_DISABLED is true in this run -- SquarePaymentSection never renders, so there is nothing for these tests to assert against. See the file-level comment above.",
  );
  await mockCheckoutQuote(page);
  await page.goto("/products/custom-apparel/t-shirts/allpro-men-s-pro-lock-performance-t-shirt");
  await page.getByRole("button", { name: "Increase M quantity" }).click();
  await page.getByRole("button", { name: "Buy It Blank" }).click();
  await expect(page.getByRole("button", { name: "Added to cart" })).toBeVisible({ timeout: 10_000 });
  await page.goto("/checkout");
  await page.getByLabel("Full name").fill("Test Customer");
  await page.getByRole("textbox", { name: "Email" }).fill("test-customer@example.com");
  await page.getByLabel("Phone").fill("6135550123");
  await page.getByRole("button", { name: "Free Local Pickup — Ottawa" }).click();
}

test("SDK unavailable -- an honest 'Payment isn't available right now' message, never a blank or crashed section", async ({ page }) => {
  await mockSquareSdkUnavailable(page);
  await addBlankItemAndReachCheckout(page);
  await expect(page.getByText("Payment isn't available right now. Please try again later.")).toBeVisible({ timeout: 15_000 });
});

test("a declined/errored tokenize() result shows an inline error, keeps the customer on checkout, never clears the cart", async ({ page }) => {
  await mockSquareSdk(page, { tokenizeResult: { status: "ERROR", errors: [{ message: "Card declined (test fake)." }] } });
  await addBlankItemAndReachCheckout(page);

  await expect(page.locator("#square-card-container")).toBeVisible({ timeout: 15_000 });
  const payButton = page.getByRole("button", { name: /^Pay \$/ });
  await expect(payButton).toBeEnabled({ timeout: 15_000 });
  await payButton.click();

  await expect(page.getByText("Card declined (test fake).")).toBeVisible({ timeout: 10_000 });
  // Still on checkout -- the cart was never cleared and no navigation happened on a failed charge.
  await expect(page).toHaveURL(/\/checkout/);
  await expect(payButton).toBeEnabled();
});

test("a successful tokenize but a server-side decline shows the server's own error, cart preserved", async ({ page }) => {
  await mockSquareSdk(page);
  await page.route("**/api/checkout/pay", (route) =>
    route.fulfill({ status: 402, contentType: "application/json", body: JSON.stringify({ error: "Your card was declined." }) }),
  );
  await addBlankItemAndReachCheckout(page);

  const payButton = page.getByRole("button", { name: /^Pay \$/ });
  await expect(payButton).toBeEnabled({ timeout: 15_000 });
  await payButton.click();

  await expect(page.getByText("Your card was declined.")).toBeVisible({ timeout: 10_000 });
  await expect(page).toHaveURL(/\/checkout/);
});

test("a fully successful payment clears the cart and redirects to the real order confirmation page", async ({ page }) => {
  const square = await mockSquareSdk(page);
  await page.route("**/api/checkout/pay", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, orderReference: "MO-TESTFAKE" }) }),
  );
  await addBlankItemAndReachCheckout(page);

  const payButton = page.getByRole("button", { name: /^Pay \$/ });
  await expect(payButton).toBeEnabled({ timeout: 15_000 });
  await payButton.click();

  await page.waitForURL(/\/order\/MO-TESTFAKE\/confirmation/, { timeout: 15_000 });
  // Checked BEFORE the /checkout reload below -- mockSquareSdk's counter lives in a
  // window-scoped variable set by addInitScript, which Playwright re-runs (resetting it to 0) on
  // every navigation, including the deliberate reload a few lines down. Checking it afterward
  // always read 0 regardless of the real count, a genuine test bug caught by this test's first
  // ever real CI execution (Round 5C Directive Phase 1, checkout-isolated.yml's first run).
  expect(await square.tokenizeCallCount()).toBe(1);

  // A fresh load of /checkout (a real reload, so the in-memory justCompletedCheckout flag is
  // gone) shows "Your cart is empty" only if the cart is genuinely empty -- confirms clearCart()
  // actually ran, not just that the confirmation page itself rendered.
  await page.goto("/checkout");
  await expect(page.getByText("Your cart is empty")).toBeVisible({ timeout: 10_000 });
});

test("an interrupted/network-failed payment request shows the client's own connection error, never crashes, and the customer can retry", async ({ page }) => {
  await mockSquareSdk(page);
  await page.route("**/api/checkout/pay", (route) => route.abort("failed"));
  await addBlankItemAndReachCheckout(page);

  const payButton = page.getByRole("button", { name: /^Pay \$/ });
  await expect(payButton).toBeEnabled({ timeout: 15_000 });
  await payButton.click();

  await expect(page.getByText("Couldn't reach the payment server. Check your connection and try again.")).toBeVisible({ timeout: 10_000 });
  // Recoverable, not stuck -- the Pay button is re-enabled so the customer can actually retry.
  await expect(payButton).toBeEnabled();
  await expect(page).toHaveURL(/\/checkout/);
});

test("double-click prevention -- clicking Pay repeatedly while a request is in flight never tokenizes/submits twice", async ({ page }) => {
  const square = await mockSquareSdk(page);
  let payCalls = 0;
  await page.route("**/api/checkout/pay", async (route) => {
    payCalls++;
    // A deliberately slow response -- gives a rapid double-click a real window to misfire in if
    // the button's own disabled-while-submitting guard didn't work. Kept as a SUCCESS (not a
    // decline): a decline releases the guard once it resolves, which let an earlier version of
    // this test's forced clicks land as legitimate sequential retries AFTER release (payCalls hit
    // 3, a real false negative for this test, not a real regression -- re-clicking Pay after a
    // decline is supposed to work). Asserting payCalls/tokenizeCallCount BEFORE this 500ms delay
    // elapses (see expect.poll below) proves the actual double-click race without ever letting
    // the success response resolve and trigger a real navigation to the order confirmation page --
    // a Server Component needing SUPABASE_SERVICE_ROLE_KEY, which this isolated environment never
    // sets (same disclosed, credentials-gated limitation as fulfillOrder.integration.test.ts).
    await new Promise((r) => setTimeout(r, 500));
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, orderReference: "MO-TESTFAKE2" }) }).catch(() => {});
  });
  await addBlankItemAndReachCheckout(page);

  const payButton = page.getByRole("button", { name: /^Pay \$/ });
  await expect(payButton).toBeEnabled({ timeout: 15_000 });
  await payButton.click();
  await payButton.click({ force: true }).catch(() => {});
  await payButton.click({ force: true }).catch(() => {});

  // Polled, not a flat wait -- resolves as soon as the guard's effect is observable, well inside
  // the mocked endpoint's still-pending 500ms delay, so the test ends (and the page/context tears
  // down) before that delayed success response can ever resolve and attempt a real navigation.
  await expect.poll(() => payCalls, { timeout: 400 }).toBe(1);
  expect(await square.tokenizeCallCount()).toBe(1);
});

test("refresh during checkout -- a real page reload never loses the cart, never crashes, and the customer can still complete payment afterward", async ({ page }) => {
  const square = await mockSquareSdk(page);
  await page.route("**/api/checkout/pay", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, orderReference: "MO-TESTFAKE-REFRESH" }) }),
  );
  await addBlankItemAndReachCheckout(page);

  // A real reload (not navigation) -- re-runs mockCheckoutQuote's route registration too, since
  // Playwright's page.route() handlers are per-page, not per-navigation, so they survive this.
  await page.reload();

  // On narrow viewports, OrderSummary.tsx renders the line items inside a collapsed-by-default
  // accordion (the desktop copy is always in the DOM but display:none at this width) -- expand it
  // first, same pattern as priceListStudioAccess.spec.ts's openLayersIfMobile().
  const viewport = page.viewportSize();
  if (viewport && viewport.width < 1024) {
    await page.getByRole("button", { name: /^Order Summary/ }).click();
  }

  // The cart itself (localStorage-backed, CartProvider) must survive the reload -- confirmed by
  // the order summary re-rendering the same real product, not an empty-cart redirect/crash.
  // OrderSummary.tsx renders BOTH a desktop copy (always in the DOM, CSS-hidden below lg) and a
  // mobile copy -- on a narrow viewport with the accordion now open, both match this text, so
  // .last() (the mobile copy, which is the one actually visible here) avoids the strict-mode
  // violation `.getByText()` alone hits once there are two matches.
  await expect(page.getByText("Men's Pro-Lock Performance T-Shirt", { exact: false }).last()).toBeVisible({ timeout: 10_000 });

  // The contact form and fulfillment selection are plain React state, not persisted across a
  // reload -- that's ordinary checkout UX, not a bug -- so the customer re-enters them exactly
  // like a first-time visit, then completes the SAME payment flow already proven in the other
  // tests in this file.
  await page.getByLabel("Full name").fill("Test Customer");
  await page.getByRole("textbox", { name: "Email" }).fill("test-customer@example.com");
  await page.getByLabel("Phone").fill("6135550123");
  await page.getByRole("button", { name: "Free Local Pickup — Ottawa" }).click();

  const payButton = page.getByRole("button", { name: /^Pay \$/ });
  await expect(payButton).toBeEnabled({ timeout: 15_000 });
  await payButton.click();

  // Deliberately NOT waitForURL(.../confirmation) here either -- see the double-click test's
  // comment above for why (the real confirmation page needs SUPABASE_SERVICE_ROLE_KEY, which this
  // isolated environment never sets). clearCart() runs synchronously in onSuccess() before the
  // router.push() this test doesn't wait for, so confirming the cart is genuinely empty (like the
  // "fully successful payment" test above) is equally strong proof payment actually completed.
  await expect
    .poll(async () => square.tokenizeCallCount(), { timeout: 15_000 })
    .toBe(1);
  await page.goto("/checkout");
  await expect(page.getByText("Your cart is empty")).toBeVisible({ timeout: 10_000 });
});
