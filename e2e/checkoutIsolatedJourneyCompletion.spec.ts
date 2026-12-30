import { test, expect } from "@playwright/test";
import { mockCheckoutQuote, mockSquareSdk } from "./helpers";

/** Round 6 Phase 2 (owner's Final Engineering Completion directive, docs/ROUND-6-REQUIREMENTS.md
 *  lines 101-160) -- a prior report found Journeys 1, 2, 8, 18 and 33 "partially verified": a
 *  real, CI-proven test already exists for each, but it stops at "add to cart" (or, for Journey 8,
 *  at "Studio opens in Design Only mode") without ever reaching a genuine purchase or quote
 *  outcome. The directive explicitly asks: "Extend these tests through their intended final
 *  outcomes wherever safely achievable." This file does exactly that, reusing the SAME mechanism
 *  e2e/squarePaymentMock.spec.ts already proved in CI -- mockSquareSdk() (e2e/helpers.ts) + a
 *  page.route() stub for POST /api/checkout/pay returning {ok:true, orderReference:...} + clicking
 *  the real `Pay $...` button + page.waitForURL(/\/order\/<ref>\/confirmation/) + confirming the
 *  cart is genuinely empty afterward (a fresh /checkout load showing "Your cart is empty" only if
 *  clearCart() actually ran).
 *
 *  HONESTY, same as squarePaymentMock.spec.ts's own header comment: every "payment" below is a
 *  DISCLOSED MOCK, never a genuine Square Sandbox transaction. window.Square is entirely faked
 *  (mockSquareSdk), and /api/checkout/pay itself is intercepted at the browser network layer, so
 *  the real Next.js route handler -- and therefore any real Square account -- is never invoked.
 *  This is still genuinely valuable: it proves the real product-page, cart, checkout-form and
 *  SquarePaymentSection client code all work end-to-end for each of these five journeys, which
 *  "stops at add to cart" never did. Never describe any result here as a real Square Sandbox
 *  payment.
 *
 *  Runs ONLY in .github/workflows/checkout-isolated.yml, alongside squarePaymentMock.spec.ts, for
 *  the same reason that file's own header comment gives: CHECKOUT_DISABLED must stay unset for
 *  SquarePaymentSection to render at all, and e2e-playwright.yml must keep forcing it true,
 *  permanently, for every other spec -- never touched by this file. The test.skip() guard below
 *  fires harmlessly in that other pipeline, same pattern as squarePaymentMock.spec.ts's own
 *  addBlankItemAndReachCheckout().
 *
 *  JOURNEY 21 ("purchase blank apparel") is deliberately NOT duplicated here: squarePaymentMock.
 *  spec.ts's own "a fully successful payment clears the cart and redirects to the real order
 *  confirmation page" test (that file, lines 88-112) already IS this journey -- the same blank
 *  AllPro Men's Pro-Lock Performance T-Shirt, the same full mocked purchase to confirmation,
 *  already green in checkout-isolated.yml. Nothing further was needed for it. */

function skipIfCheckoutDisabled() {
  test.skip(
    process.env.CHECKOUT_DISABLED?.trim().toLowerCase() === "true",
    "CHECKOUT_DISABLED is true in this run -- SquarePaymentSection never renders, so there is nothing for these tests to assert against. See squarePaymentMock.spec.ts's own file-level comment.",
  );
}

async function fillContactAndPickPickup(page: import("@playwright/test").Page) {
  await page.getByLabel("Full name").fill("Test Customer");
  // Exact + role-scoped: "Email" alone also matches the (unrelated) preferred-contact radio --
  // same disambiguation completeQuoteWizard() already uses (e2e/helpers.ts).
  await page.getByRole("textbox", { name: "Email" }).fill("test-customer@example.com");
  await page.getByLabel("Phone").fill("6135550123");
  await page.getByRole("button", { name: "Free Local Pickup — Ottawa" }).click();
}

/** The real final outcome every test below reaches: a successful, disclosed-mock Square payment,
 *  landing on the real order confirmation page, with the cart genuinely cleared afterward. Mirrors
 *  squarePaymentMock.spec.ts's own "a fully successful payment" test exactly. */
async function payAndConfirm(page: import("@playwright/test").Page, orderReference: string) {
  await page.route("**/api/checkout/pay", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, orderReference }) }),
  );

  const payButton = page.getByRole("button", { name: /^Pay \$/ });
  await expect(payButton).toBeEnabled({ timeout: 15_000 });
  await payButton.click();

  await page.waitForURL(new RegExp(`/order/${orderReference}/confirmation`), { timeout: 15_000 });

  // Same proof squarePaymentMock.spec.ts's own "fully successful payment" test uses: a fresh
  // /checkout load only shows "Your cart is empty" if clearCart() genuinely ran, not just that the
  // confirmation page itself rendered.
  await page.goto("/checkout");
  await expect(page.getByText("Your cart is empty")).toBeVisible({ timeout: 10_000 });
}

test("JOURNEY 1 completion -- one blank 11oz mug, carried through a full mocked payment to the real order confirmation page", async ({ page }) => {
  skipIfCheckoutDisabled();
  await mockSquareSdk(page);
  await mockCheckoutQuote(page);

  // Same real selectors restoredCustomerJourneys20.spec.ts's own JOURNEY 1 already proved work for
  // reaching "add to cart" (that file, lines 19-23).
  await page.goto("/products/drinkware/mugs/sublimation-mug-11oz-white-case-36");
  await expect(page.getByRole("heading", { name: "11oz Sublimation White Mug", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Add to cart — blank" }).click();
  await expect(page.getByRole("button", { name: "Added to cart" })).toBeVisible({ timeout: 10_000 });

  await page.goto("/checkout");
  await fillContactAndPickPickup(page);
  await payAndConfirm(page, "MO-TESTFAKE-J1");
});

test("JOURNEY 2 completion -- two blank mugs, quantity preserved through a full mocked payment", async ({ page }) => {
  skipIfCheckoutDisabled();
  await mockSquareSdk(page);
  await mockCheckoutQuote(page);

  // Same real selectors/quantity assertion restoredCustomerJourneys20.spec.ts's own JOURNEY 2
  // already proved (that file, lines 31-44), preserved verbatim before continuing to checkout.
  await page.goto("/products/drinkware/mugs/sublimation-mug-11oz-white-case-36");
  await page.getByRole("button", { name: "Increase quantity" }).click();
  await expect(page.locator("#bundle-qty")).toHaveValue("2");
  await page.getByRole("button", { name: "Add to cart — blank" }).click();
  await expect(page.getByRole("button", { name: "Added to cart" })).toBeVisible({ timeout: 10_000 });

  await page.goto("/cart");
  const decreaseBtn = page.getByRole("button", { name: /Decrease quantity of 11oz Sublimation White Mug/i });
  await expect(decreaseBtn).toBeVisible();
  await expect(decreaseBtn.locator("xpath=following-sibling::span[1]")).toHaveText("2");

  await page.goto("/checkout");
  await fillContactAndPickPickup(page);
  await payAndConfirm(page, "MO-TESTFAKE-J2");
});

test("JOURNEY 8 completion -- customize the gifts-promo coaster via Blank (Design Only) Studio; this product is chart-eligible, so it genuinely reaches an instant price and a full mocked payment, NOT a quote", async ({ page }) => {
  skipIfCheckoutDisabled();
  await mockSquareSdk(page);
  await mockCheckoutQuote(page);

  // Same real navigation/clicks restoredCustomerJourneys20.spec.ts's own JOURNEY 8 already proved
  // reach Studio in Design Only mode (that file, lines 175-183). Deliberately NO Studio route
  // mocks here -- same deliberate choice JOURNEY 6/7 (engraving) already make for this exact
  // product family: this is a real POST /api/studio create + a real POST .../freeze against this
  // environment's real (staging) Supabase project, anon-key + session-cookie RLS only. Confirmed
  // from source that neither needs SUPABASE_SERVICE_ROLE_KEY: src/app/api/studio/[id]/route.ts's
  // GET only constructs an admin client when recordNeedsAssetSigning(record) is true (a brand-new
  // text-only design never is), and src/app/api/studio/[id]/freeze/route.ts never constructs one
  // at all.
  await page.goto("/products/gifts-promo/coasters/engraving-marble-wood-coaster-round-square-pack-4");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 10_000 });
  await page.getByRole("button", { name: /Start Your Engraving Design →|Customize Your Product →/ }).click();
  await page.waitForURL(/\/studio\//, { timeout: 15_000 });
  await expect(page.getByText("Design Only", { exact: true })).toBeVisible({ timeout: 15_000 });

  // Same generic Text-tool interaction JOURNEY 3/4/5/16 already use -- Mode C ("Design Only") only
  // changes which background illustration (or none) renders behind the canvas; it is not a
  // restriction on which editing tools are available.
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "Text" }).click();
  await page.getByRole("button", { name: /add heading/i }).click();
  await page.getByLabel("Edit text").press("Enter");

  await page.getByRole("button", { name: "Review", exact: true }).click();

  // REAL FINDING, confirmed from source (not the task brief's initial guess of "likely quote-
  // only", which turned out to be wrong for this specific product): gifts-promo/coasters is NOT
  // one of pricing.ts's STRUCTURALLY_UNCHARTABLE_SUBCATEGORIES; engravingCustomization.ts's
  // isEngravingProduct() is false for categorySlug "gifts-promo" (it only recognizes
  // "personalized-engraving" -- confirmed by that file's own test, "isEngravingProduct: false for
  // every other category, including the catalogue's own outlier ('gifts-promo')"); and
  // drinkwareConfigFor() only returns non-null for categorySlug "drinkware". So
  // StudioClient.tsx's `requiresQuote` (line ~693) falls through to its generic
  // `project ? !project.pricingSnapshot : false` fallback, which is FALSE here, because
  // BundleConfigurator.tsx's handleDesign() ALWAYS sends a real, non-null pricingSnapshot for this
  // designable bundle product (its own comment: "drinkware has no automated print price... " is
  // about drinkware specifically, not this family). pricing.ts's chartForFamily() then resolves
  // this product's "accessory" family to the real APPAREL_CHART, so StudioClient's priceBreakdown
  // is a real, non-null number. The button below is genuinely "Approve & add to cart", never
  // "Approve & Request a Quote", for this product.
  const approveButton = page.getByRole("button", { name: "Approve & add to cart" });
  await expect(approveButton).toBeVisible({ timeout: 10_000 });
  await approveButton.click();
  await expect(page.getByRole("button", { name: "Added to cart" })).toBeVisible({ timeout: 10_000 });

  await page.goto("/cart");
  await expect(page.getByRole("main").getByText(/Marble.*Coaster/i)).toBeVisible();

  await page.goto("/checkout");
  await fillContactAndPickPickup(page);
  await payAndConfirm(page, "MO-TESTFAKE-J8");
});

test("JOURNEY 18 completion -- a mixed cart (apparel + mug + gift, all blank), carried through one full mocked payment", async ({ page }) => {
  skipIfCheckoutDisabled();
  await mockSquareSdk(page);
  await mockCheckoutQuote(page);

  // Same real selectors/assertions restoredCustomerJourneys20.spec.ts's own JOURNEY 18 already
  // proved build this exact mixed cart (that file, lines 612-631), preserved verbatim before
  // continuing to checkout.
  await page.goto("/products/custom-apparel/t-shirts/allpro-men-s-pro-lock-performance-t-shirt");
  await page.getByRole("button", { name: "Increase M quantity" }).click();
  await page.getByRole("button", { name: "Buy It Blank" }).click();
  await expect(page.getByRole("button", { name: "Added to cart" })).toBeVisible({ timeout: 10_000 });

  await page.goto("/products/drinkware/mugs/sublimation-mug-11oz-white-case-36");
  await page.getByRole("button", { name: "Add to cart — blank" }).click();
  await expect(page.getByRole("button", { name: "Added to cart" })).toBeVisible({ timeout: 10_000 });

  await page.goto("/products/gifts-promo/coasters/engraving-marble-wood-coaster-round-square-pack-4");
  await page.getByRole("button", { name: "Add to cart — blank" }).click();
  await expect(page.getByRole("button", { name: "Added to cart" })).toBeVisible({ timeout: 10_000 });

  await page.goto("/cart");
  const main = page.getByRole("main");
  await expect(main.getByText("Men's Pro-Lock Performance T-Shirt", { exact: false })).toBeVisible();
  await expect(main.getByText("11oz Sublimation White Mug", { exact: false })).toBeVisible();
  await expect(main.getByText(/Marble.*Coaster/i)).toBeVisible();
  await expect(page.getByRole("button", { name: /^Remove /i })).toHaveCount(3);

  await page.goto("/checkout");
  await fillContactAndPickPickup(page);
  await payAndConfirm(page, "MO-TESTFAKE-J18");
});

test("JOURNEY 33 completion -- a mobile homepage-to-checkout journey: real navigation from / through a category and product card to a blank purchase, then a full mocked payment", async ({ page }) => {
  skipIfCheckoutDisabled();
  await mockSquareSdk(page);
  await mockCheckoutQuote(page);

  // Same real navigation customerJourneysA_I.spec.ts's own JOURNEY A already uses (that file,
  // lines 21-45): the real homepage, then the category page directly (ShopPreview's own T-shirt
  // rail card is a direct link to one specific product by default and only swaps to a true
  // category link on a client-side image-load failure -- that journey's own comment found this
  // genuinely flaky under concurrent test load, so it deliberately isn't worked around here
  // either), then a real product-card click, real size/quantity clicks, and a real blank purchase.
  // Every selector below is role-based and already proven on BOTH Desktop Chrome and Mobile Chrome
  // by squarePaymentMock.spec.ts's own full-payment test, which this test's final steps reuse
  // verbatim -- nothing here assumes a wide viewport.
  await page.goto("/");
  await page.goto("/products/custom-apparel/t-shirts");
  await expect(page.getByRole("heading", { name: "T-shirts", level: 1 })).toBeVisible({ timeout: 10_000 });
  await page.getByRole("link", { name: "View Item" }).first().click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 10_000 });

  const increaseButtons = page.getByRole("button", { name: /^Increase .* quantity$/ });
  await increaseButtons.first().click();
  await increaseButtons.first().click();
  if ((await increaseButtons.count()) > 1) await increaseButtons.nth(1).click();
  await page.getByRole("button", { name: "Buy It Blank" }).click();
  await expect(page.getByRole("button", { name: "Added to cart" })).toBeVisible({ timeout: 10_000 });

  await page.goto("/checkout");
  await fillContactAndPickPickup(page);
  await payAndConfirm(page, "MO-TESTFAKE-J33");
});
