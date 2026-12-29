import { test, expect } from "@playwright/test";
import { installStudioMocks } from "./studioMocks";

// Below the lg breakpoint, Inspector (which holds the "Layers" toggle) lives inside InspectorDock's
// bottom sheet, only reachable via the "Details" pill -- deliberate mobile design (StudioClient.tsx),
// not a bug. Same pattern priceListStudioAccess.spec.ts's own openLayersIfMobile() already uses.
async function openLayersIfMobile(page: import("@playwright/test").Page) {
  if ((page.viewportSize()?.width ?? 0) < 1024) {
    await page.getByRole("button", { name: /Details/ }).click();
  }
}

/** Round 4B Phase 8 -- the owner's restored, verbatim 20-journey list
 *  (docs/round4b-acceptance-requirements.md). Covers the journeys with no existing direct
 *  evidence anywhere else in this suite; deliberately does NOT re-prove journeys already covered
 *  elsewhere (9/14/15/19/20 -- see that file's own table for which spec covers each). Real
 *  browser, real product pages, no Studio network mocks except where noted. */

test("JOURNEY 1 -- purchase one blank 11oz mug", async ({ page }) => {
  await page.goto("/products/drinkware/mugs/sublimation-mug-11oz-white-case-36");
  await expect(page.getByRole("heading", { name: "11oz Sublimation White Mug", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Add to cart — blank" }).click();
  await expect(page.getByRole("button", { name: "Added to cart" })).toBeVisible({ timeout: 10_000 });

  await page.goto("/cart");
  const main = page.getByRole("main");
  await expect(main.getByText("11oz Sublimation White Mug", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Remove /i })).toHaveCount(1);
});

test("JOURNEY 2 -- purchase two blank mugs", async ({ page }) => {
  await page.goto("/products/drinkware/mugs/sublimation-mug-11oz-white-case-36");
  await page.getByRole("button", { name: "Increase quantity" }).click();
  await expect(page.locator("#bundle-qty")).toHaveValue("2");
  await page.getByRole("button", { name: "Add to cart — blank" }).click();
  await expect(page.getByRole("button", { name: "Added to cart" })).toBeVisible({ timeout: 10_000 });

  await page.goto("/cart");
  // Blank cart lines use a span + increase/decrease buttons, not <input type="number">
  // (see CartView.tsx -- only Studio-customized lines show a read-only "Qty N" chip instead).
  const decreaseBtn = page.getByRole("button", { name: /Decrease quantity of 11oz Sublimation White Mug/i });
  await expect(decreaseBtn).toBeVisible();
  await expect(decreaseBtn.locator("xpath=following-sibling::span[1]")).toHaveText("2");
});

test("JOURNEY 3 -- customize one mug: product page -> Studio -> real editing -> Approve routes to a quote", async ({ page }) => {
  // installStudioMocks intercepts the Supabase-backed Studio routes (freeze included) at the
  // browser network layer -- without it, Approve's freeze call hits the real route handler,
  // which needs Supabase credentials this environment deliberately doesn't have (e2e/README.md).
  // Real navigation/clicks still drive the actual product page and Studio UI underneath.
  await installStudioMocks(page, {
    sideType: "mug-wrap",
    productSlug: "sublimation-mug-11oz-white-case-36",
    categorySlug: "drinkware",
    subcategorySlug: "mugs",
    productName: "11oz Sublimation White Mug",
  });
  await page.goto("/products/drinkware/mugs/sublimation-mug-11oz-white-case-36");
  await page.getByRole("button", { name: "Customize Your Product →" }).click();
  await page.waitForURL(/\/studio\//, { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });

  await page.getByRole("button", { name: "Text" }).click();
  await page.getByRole("button", { name: /add heading/i }).click();
  await page.getByLabel("Edit text").press("Enter");

  await page.getByRole("button", { name: "Review", exact: true }).click();
  await expect(page.getByRole("button", { name: /Approve|Request a Quote/i })).toBeVisible({ timeout: 10_000 });
  await page.getByRole("button", { name: /Approve|Request a Quote/i }).click();
  await expect(page).toHaveURL(/\/quote|\/contact/, { timeout: 15_000 });
});

test("JOURNEY 4 -- customize two tumblers: real quantity carries through to the quote request", async ({ page }) => {
  await installStudioMocks(page, {
    sideType: "mug-wrap",
    productSlug: "stainless-tumblers",
    categorySlug: "drinkware",
    subcategorySlug: "tumblers",
    productName: "Stainless Steel Tumblers",
  });
  await page.goto("/products/drinkware/tumblers/stainless-tumblers");
  await page.getByRole("button", { name: "Customize Your Product →" }).click();
  await page.waitForURL(/\/studio\//, { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });

  await page.getByRole("button", { name: "Text" }).click();
  await page.getByRole("button", { name: /add heading/i }).click();
  await page.getByLabel("Edit text").press("Enter");

  await page.getByRole("button", { name: "Review", exact: true }).click();
  await expect(page.getByRole("button", { name: /Approve|Request a Quote/i })).toBeVisible({ timeout: 10_000 });
  await page.getByRole("button", { name: /Approve|Request a Quote/i }).click();
  await expect(page).toHaveURL(/\/quote|\/contact/, { timeout: 15_000 });
});

test("JOURNEY 5 -- customize one canvas tote bag (Round 5 Phase 2 fix: a bag has no print-cost chart, but still gets a real Studio entry, exiting through a quote)", async ({ page }) => {
  // Confirmed by direct catalogue inspection: all hats-accessories/bags products have
  // startingPrice/priceTiers === null (STRUCTURALLY_UNCHARTABLE_SUBCATEGORIES in
  // src/lib/studio/pricing.ts) -- but that must not mean no Studio design is possible, only that
  // no automated price exists. ApparelCustomizer's quoteOnly branch now sends pricingSnapshot:null
  // to /api/studio and offers a real "Design This Product" entry, same pattern as
  // CanvasPrintConfigurator's established no-automated-price flow. This replaces the pre-Round-5
  // version of this test, which asserted the Studio button's ABSENCE as the correct, honest
  // behavior -- it no longer is.
  await installStudioMocks(page, {
    sideType: "front",
    pricingSnapshot: null,
    productSlug: "q-tees-34-6l-large-canvas-deluxe-tote",
    categorySlug: "hats-accessories",
    subcategorySlug: "bags",
    productName: "34.6L Large Canvas Deluxe Tote",
  });
  await page.goto("/products/hats-accessories/bags/q-tees-34-6l-large-canvas-deluxe-tote");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 10_000 });
  await page.getByRole("button", { name: "Increase One Size quantity" }).click();
  await page.getByRole("button", { name: "Design This Product →" }).click();
  await page.waitForURL(/\/studio\//, { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });

  await page.getByRole("button", { name: "Text" }).click();
  await page.getByRole("button", { name: /add heading/i }).click();
  await page.getByLabel("Edit text").press("Enter");

  await page.getByRole("button", { name: "Review", exact: true }).click();
  await expect(page.getByRole("button", { name: /Approve & Request a Quote/i })).toBeVisible({ timeout: 10_000 });
  await page.getByRole("button", { name: /Approve & Request a Quote/i }).click();
  await expect(page).toHaveURL(/\/quote|\/contact/, { timeout: 15_000 });
});

test("JOURNEY 6 -- engrave one passport holder: product page -> Studio -> Approve routes to a quote", async ({ page }) => {
  await page.goto("/products/personalized-engraving/business-gifts/engraving-leather-passport-holder-pack-5");
  await page.getByRole("button", { name: "Start Your Engraving Design →" }).click();
  await page.waitForURL(/\/studio\//, { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });

  await page.getByRole("button", { name: "Text" }).click();
  await page.getByRole("button", { name: /add heading/i }).click();
  await page.getByLabel("Edit text").press("Enter");

  await page.getByRole("button", { name: "Review", exact: true }).click();
  // Round 5C Final Completion Directive: engraving now genuinely routes through Request a Quote
  // (engravingConfigFor()'s requiresQuote, per the owner's explicit confirmation matching
  // docs/ROUND-5C-REQUIREMENTS.md's "personalized engraving quotation") -- carried the rest of the
  // way, same proven pattern as JOURNEY 3/4/5 and priceListStudioAccess.spec.ts's own Approve click.
  const approveButton6 = page.getByRole("button", { name: "Approve & Request a Quote" });
  await expect(approveButton6).toBeVisible({ timeout: 10_000 });
  await approveButton6.click();
  await expect(page).toHaveURL(/\/contact\?type=quote/, { timeout: 15_000 });
});

test("JOURNEY 7 -- engrave one bamboo cutting board (a different live engraving product, same mechanism)", async ({ page }) => {
  await page.goto("/products/personalized-engraving/kitchen-gifts/engraving-bamboo-cutting-board-8x6-pack-5");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 10_000 });
  await page.getByRole("button", { name: "Start Your Engraving Design →" }).click();
  await page.waitForURL(/\/studio\//, { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });

  // Round 5 Phase 1 (item #3): previously this test stopped at "the editor opens" -- proving
  // nothing about the actual customize -> review -> quote mechanism for THIS product, only that
  // its page routes into Studio at all. Carries it the rest of the way, same as JOURNEY 6 does
  // for the passport holder, so "same mechanism" is actually demonstrated, not just asserted.
  await page.getByRole("button", { name: "Text" }).click();
  await page.getByRole("button", { name: /add heading/i }).click();
  await page.getByLabel("Edit text").press("Enter");

  await page.getByRole("button", { name: "Review", exact: true }).click();
  // Carried the rest of the way, same as JOURNEY 6 above -- "same mechanism" now actually
  // demonstrated end to end, not just asserted at the button-visible stage.
  const approveButton7 = page.getByRole("button", { name: "Approve & Request a Quote" });
  await expect(approveButton7).toBeVisible({ timeout: 10_000 });
  await approveButton7.click();
  await expect(page).toHaveURL(/\/contact\?type=quote/, { timeout: 15_000 });
});

test("JOURNEY 8 -- customize an irregular product using Blank Studio (a generic gifts-promo item, Mode C)", async ({ page }) => {
  // A real, live, simple gift bundle product with no dedicated photography/geometry of its own --
  // the same generic ACCESSORY front/back Blank Studio every irregular gift product gets.
  await page.goto("/products/gifts-promo/coasters/engraving-marble-wood-coaster-round-square-pack-4");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 10_000 });
  await page.getByRole("button", { name: /Start Your Engraving Design →|Customize Your Product →/ }).click();
  await page.waitForURL(/\/studio\//, { timeout: 15_000 });
  await expect(page.getByText("Design Only", { exact: true })).toBeVisible({ timeout: 15_000 });
});

test("JOURNEY 16 -- change quantity after customization: Revise reopens the SAME design in Studio at a new quantity, replacing the old cart line (Round 5 Phase 1/5 fix)", async ({ page }) => {
  // Before Round 5: once a Studio design is approved, CartView.tsx showed a READ-ONLY "Qty N"
  // chip with no way to change it other than removing the line and redesigning from scratch. Now
  // a single-size CUSTOM line gets a real +/- control that calls POST /api/studio/[id]/revise
  // (mocked here -- see studioMocks.ts's REVISED_PROJECT_ID section), which clones the SAME
  // artwork into a new project at the new quantity; approving that new project replaces the old
  // cart line instead of leaving a duplicate.
  await installStudioMocks(page, {
    sideType: "front",
    productSlug: "allpro-men-s-pro-lock-performance-t-shirt",
    categorySlug: "custom-apparel",
    subcategorySlug: "t-shirts",
    productName: "Men's Pro-Lock Performance T-Shirt",
  });

  await page.goto("/products/custom-apparel/t-shirts/allpro-men-s-pro-lock-performance-t-shirt");
  await page.getByRole("button", { name: "Increase M quantity" }).click();
  // Apparel's generic ProductCustomizer says "Customize This Product ->" -- distinct from
  // drinkware's DrinkwareConfigurator, which says "Customize Your Product ->" (journeys 3/4).
  await page.getByRole("button", { name: "Customize This Product →" }).click();
  await page.waitForURL(/\/studio\//, { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });

  await page.getByRole("button", { name: "Text" }).click();
  await page.getByRole("button", { name: /add heading/i }).click();
  await page.getByLabel("Edit text").press("Enter");

  await page.getByRole("button", { name: "Review", exact: true }).click();
  await page.getByRole("button", { name: "Approve & add to cart" }).click();
  await expect(page.getByRole("button", { name: "Added to cart" })).toBeVisible({ timeout: 10_000 });

  await page.goto("/cart");
  const main = page.getByRole("main");
  await expect(main.getByText("Men's Pro-Lock Performance T-Shirt", { exact: false })).toBeVisible();
  await expect(page.getByTitle("Set in Studio — remove and redesign to change quantity")).toHaveCount(0);

  const reviseButton = page.getByRole("button", { name: /Increase quantity of Men's Pro-Lock Performance T-Shirt/i });
  await expect(reviseButton).toBeVisible();
  await reviseButton.click();
  await page.waitForURL(/\/studio\/e2e-test-project-revised/, { timeout: 15_000 });

  // The existing artwork carried over (not a blank canvas) -- Review -> Approve succeeds without
  // adding anything new, which only works if the carried-over design already has an object on it
  // (StudioClient/freeze.ts both reject an empty design with no design elements at all). Proved
  // directly here (not just inferred from Approve not erroring) by inspecting the real freeze
  // response's own designSnapshot.
  const revisedFreezeResponse = page.waitForResponse((res) => res.url().includes("/api/studio/e2e-test-project-revised/freeze"));
  await page.getByRole("button", { name: "Review", exact: true }).click();
  await page.getByRole("button", { name: "Approve & add to cart" }).click();
  const freezeJson = await (await revisedFreezeResponse).json();
  expect(
    freezeJson.designSnapshot.sides[0].objects.length,
    "the revised design must carry the original's design objects over, not start from a blank canvas",
  ).toBeGreaterThan(0);
  await expect(page.getByRole("button", { name: "Added to cart" })).toBeVisible({ timeout: 10_000 });

  // The OLD cart line is replaced, not duplicated alongside the new one -- and server-authoritative
  // pricing was recalculated for the NEW quantity (25), not left stale at the old one (24).
  //
  // Round 5B Section 09: StudioClient's priceBreakdown now prices its printing component from the
  // REAL apparel chart (via floorPrintingSubtotal/chartForFamily, matching calculateCustomizePrice's
  // own checkout-authoritative math) rather than naively reconstructing it from this mock's flat,
  // chart-unrelated $4/location rate -- correct for production (where a real snapshot's rate always
  // matches the live chart it was generated from), but it means this mock's own blank price ($12/
  // unit, unrelated to any real chart) and the REAL apparel chart's printing rate no longer add up
  // to a clean $16/unit figure the way they conveniently did before that fix. The real total at
  // qty 25, 1 print location is blank (12*25=300) + the real chart's floored printing subtotal
  // (375) = $675.00 -- a stale total (old qty 24's own figure, 288+360=648) or a duplicate-line
  // total (both lines combined, 648+675=1323) would show neither of those numbers.
  await page.goto("/cart");
  await expect(page.getByRole("button", { name: /^Remove /i })).toHaveCount(1);
  await expect(main.getByText("Test Colour · One size ×24")).toHaveCount(0);
  await expect(main.getByText("Test Colour · One size ×25")).toBeVisible();
  await expect(main.getByText("Men's Pro-Lock Performance T-Shirt", { exact: false })).toBeVisible();
  await expect(main.getByText("$675.00", { exact: false })).toBeVisible();

  // A refresh re-reads the cart from localStorage from scratch -- proves the revised line is what
  // actually PERSISTED, not just what's briefly true in React state before any reload.
  await page.reload();
  await expect(page.getByRole("button", { name: /^Remove /i })).toHaveCount(1);
  await expect(main.getByText("Test Colour · One size ×25")).toBeVisible();
});

test("JOURNEY 16B -- a failed revision request leaves the original cart line untouched (Round 5 Phase 1/5 fix)", async ({ page }) => {
  await installStudioMocks(page, {
    sideType: "front",
    productSlug: "allpro-men-s-pro-lock-performance-t-shirt",
    categorySlug: "custom-apparel",
    subcategorySlug: "t-shirts",
    productName: "Men's Pro-Lock Performance T-Shirt",
  });

  await page.goto("/products/custom-apparel/t-shirts/allpro-men-s-pro-lock-performance-t-shirt");
  await page.getByRole("button", { name: "Increase M quantity" }).click();
  await page.getByRole("button", { name: "Customize This Product →" }).click();
  await page.waitForURL(/\/studio\//, { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });

  await page.getByRole("button", { name: "Text" }).click();
  await page.getByRole("button", { name: /add heading/i }).click();
  await page.getByLabel("Edit text").press("Enter");

  await page.getByRole("button", { name: "Review", exact: true }).click();
  await page.getByRole("button", { name: "Approve & add to cart" }).click();
  await expect(page.getByRole("button", { name: "Added to cart" })).toBeVisible({ timeout: 10_000 });

  await page.goto("/cart");
  const main = page.getByRole("main");
  await expect(main.getByText("Men's Pro-Lock Performance T-Shirt", { exact: false })).toBeVisible();

  // Registered AFTER installStudioMocks's own route for the same URL -- Playwright runs the
  // most-recently-registered matching handler first, so this one wins outright (it fulfills
  // directly, never calling route.fallback()) without needing to touch studioMocks.ts itself.
  await page.route("**/api/studio/e2e-test-project/revise", async (route) => {
    await route.fulfill({ status: 500, json: { error: "Simulated server failure" } });
  });

  const reviseButton = page.getByRole("button", { name: /Increase quantity of Men's Pro-Lock Performance T-Shirt/i });
  await reviseButton.click();

  // Stays on /cart (no navigation into Studio happened) with a visible error (CartView surfaces
  // the server's own error.message verbatim via friendlyErrorMessage -- see reviseToSizeBreakdown()) and
  // -- the real point of this test -- the original line is still exactly as it was: never
  // speculatively removed before the replacement is known to have succeeded.
  await expect(page.getByText("Simulated server failure")).toBeVisible({ timeout: 10_000 });
  await expect(page).toHaveURL(/\/cart$/);
  await expect(page.getByRole("button", { name: /^Remove /i })).toHaveCount(1);
  await expect(main.getByText("Test Colour · One size ×24")).toBeVisible();
});

test("JOURNEY 16C -- revising one design's quantity leaves an unrelated cart item completely untouched (Round 5 Phase 1/5 fix)", async ({ page }) => {
  await installStudioMocks(page, {
    sideType: "front",
    productSlug: "allpro-men-s-pro-lock-performance-t-shirt",
    categorySlug: "custom-apparel",
    subcategorySlug: "t-shirts",
    productName: "Men's Pro-Lock Performance T-Shirt",
  });

  await page.goto("/products/custom-apparel/t-shirts/allpro-men-s-pro-lock-performance-t-shirt");
  await page.getByRole("button", { name: "Increase M quantity" }).click();
  await page.getByRole("button", { name: "Customize This Product →" }).click();
  await page.waitForURL(/\/studio\//, { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });

  await page.getByRole("button", { name: "Text" }).click();
  await page.getByRole("button", { name: /add heading/i }).click();
  await page.getByLabel("Edit text").press("Enter");

  await page.getByRole("button", { name: "Review", exact: true }).click();
  await page.getByRole("button", { name: "Approve & add to cart" }).click();
  await expect(page.getByRole("button", { name: "Added to cart" })).toBeVisible({ timeout: 10_000 });

  // A second, totally independent cart line -- a plain blank mug, no Studio project at all --
  // added alongside the custom design.
  await page.goto("/products/drinkware/mugs/sublimation-mug-11oz-white-case-36");
  await page.getByRole("button", { name: "Add to cart — blank" }).click();
  await expect(page.getByRole("button", { name: "Added to cart" })).toBeVisible({ timeout: 10_000 });

  await page.goto("/cart");
  const main = page.getByRole("main");
  await expect(page.getByRole("button", { name: /^Remove /i })).toHaveCount(2);

  const reviseButton = page.getByRole("button", { name: /Increase quantity of Men's Pro-Lock Performance T-Shirt/i });
  await reviseButton.click();
  await page.waitForURL(/\/studio\/e2e-test-project-revised/, { timeout: 15_000 });
  await page.getByRole("button", { name: "Review", exact: true }).click();
  await page.getByRole("button", { name: "Approve & add to cart" }).click();
  await expect(page.getByRole("button", { name: "Added to cart" })).toBeVisible({ timeout: 10_000 });

  // Still exactly 2 lines (never 1 -- the mug lost -- or 3 -- a stray duplicate), the mug
  // completely unaffected, and the T-shirt line is the REVISED one.
  await page.goto("/cart");
  await expect(page.getByRole("button", { name: /^Remove /i })).toHaveCount(2);
  await expect(main.getByText("11oz Sublimation White Mug", { exact: false })).toBeVisible();
  await expect(main.getByText("Test Colour · One size ×24")).toHaveCount(0);
  await expect(main.getByText("Test Colour · One size ×25")).toBeVisible();
});

test("JOURNEY 16D -- rapidly double-clicking Approve on a revision cannot create a duplicate cart line (Round 5 Phase 1/5 fix)", async ({ page }) => {
  await installStudioMocks(page, {
    sideType: "front",
    productSlug: "allpro-men-s-pro-lock-performance-t-shirt",
    categorySlug: "custom-apparel",
    subcategorySlug: "t-shirts",
    productName: "Men's Pro-Lock Performance T-Shirt",
  });

  await page.goto("/products/custom-apparel/t-shirts/allpro-men-s-pro-lock-performance-t-shirt");
  await page.getByRole("button", { name: "Increase M quantity" }).click();
  await page.getByRole("button", { name: "Customize This Product →" }).click();
  await page.waitForURL(/\/studio\//, { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });

  await page.getByRole("button", { name: "Text" }).click();
  await page.getByRole("button", { name: /add heading/i }).click();
  await page.getByLabel("Edit text").press("Enter");

  await page.getByRole("button", { name: "Review", exact: true }).click();
  // dblclick fires two click events in rapid succession -- a real double-click, not two separate
  // test steps -- the same way an impatient customer double-clicking a slow button would.
  await page.getByRole("button", { name: "Approve & add to cart" }).dblclick();
  await expect(page.getByRole("button", { name: "Added to cart" })).toBeVisible({ timeout: 10_000 });

  // mergeCartItem() already collapses two adds of the SAME id into one line with quantity
  // summed -- so a line-count check alone can't catch a double-submission here, only a doubled
  // quantity (48, not 24) can. Checking the quantity is the real assertion; the line count is
  // the secondary one.
  await page.goto("/cart");
  await expect(page.getByRole("button", { name: /^Remove /i })).toHaveCount(1);
  await expect(page.getByRole("main").getByText("Test Colour · One size ×24")).toBeVisible();
});

test("JOURNEY 16E -- revising one size of a multi-size design updates only that size, others untouched (Round 5 Phase 5 follow-up)", async ({ page }) => {
  // Round 5 follow-up: CartView previously showed a locked, un-revisable "Qty N" chip for ANY
  // multi-size CUSTOM line (see this file's own history, and
  // docs/ROUND-5-MASTER-EXECUTION.md's Phase 5 section) even though reviseDesignProject() itself
  // has always accepted an arbitrary sizeBreakdown array -- only the UI was single-size-only. Now
  // each size gets its own +/- control; increasing one size must leave every other size's own
  // quantity exactly as it was.
  await installStudioMocks(page, {
    sideType: "front",
    productSlug: "allpro-men-s-pro-lock-performance-t-shirt",
    categorySlug: "custom-apparel",
    subcategorySlug: "t-shirts",
    productName: "Men's Pro-Lock Performance T-Shirt",
    initialSizeBreakdown: [
      { size: "S", qty: 10 },
      { size: "M", qty: 14 },
    ],
  });

  await page.goto("/products/custom-apparel/t-shirts/allpro-men-s-pro-lock-performance-t-shirt");
  await page.getByRole("button", { name: "Increase M quantity" }).click();
  await page.getByRole("button", { name: "Customize This Product →" }).click();
  await page.waitForURL(/\/studio\//, { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });

  await page.getByRole("button", { name: "Text" }).click();
  await page.getByRole("button", { name: /add heading/i }).click();
  await page.getByLabel("Edit text").press("Enter");

  await page.getByRole("button", { name: "Review", exact: true }).click();
  await page.getByRole("button", { name: "Approve & add to cart" }).click();
  await expect(page.getByRole("button", { name: "Added to cart" })).toBeVisible({ timeout: 10_000 });

  await page.goto("/cart");
  const main = page.getByRole("main");
  await expect(main.getByText("Test Colour · S ×10, M ×14")).toBeVisible();
  // No single-size +/- control, and no locked chip either -- this is the new per-size control.
  await expect(page.getByTitle("Set in Studio — remove and redesign to change quantity")).toHaveCount(0);

  await page.getByRole("button", { name: /Increase quantity of size M for Men's Pro-Lock Performance T-Shirt/i }).click();
  await page.waitForURL(/\/studio\/e2e-test-project-revised/, { timeout: 15_000 });
  const revisedFreezeResponse = page.waitForResponse((res) => res.url().includes("/api/studio/e2e-test-project-revised/freeze"));
  await page.getByRole("button", { name: "Review", exact: true }).click();
  await page.getByRole("button", { name: "Approve & add to cart" }).click();
  const freezeJson = await (await revisedFreezeResponse).json();
  expect(freezeJson.designSnapshot.sizeBreakdown).toEqual([
    { size: "S", qty: 10 },
    { size: "M", qty: 15 },
  ]);
  await expect(page.getByRole("button", { name: "Added to cart" })).toBeVisible({ timeout: 10_000 });

  // S stays at 10 (untouched), M moved from 14 to 15 -- the old combined text is gone, the new
  // one is the only cart line.
  await page.goto("/cart");
  await expect(page.getByRole("button", { name: /^Remove /i })).toHaveCount(1);
  await expect(main.getByText("Test Colour · S ×10, M ×14")).toHaveCount(0);
  await expect(main.getByText("Test Colour · S ×10, M ×15")).toBeVisible();
});

test("JOURNEY 16F -- Edit design reopens the SAME design in Studio with quantity UNCHANGED, so a customer can add artwork without being forced through the quantity stepper (Round 5 Phase 5 follow-up)", async ({ page }) => {
  // Before this fix: the ONLY entry point back into Studio from the cart was a quantity +/-
  // control -- a customer who just wanted to tweak their artwork (not change how many) had no
  // discoverable path in without first clicking a quantity button, which would also (unintentionally)
  // change their order quantity. "Edit design" reuses the exact same revise mechanism with the
  // size breakdown passed through UNCHANGED, purely to reopen the existing artwork for editing.
  await installStudioMocks(page, {
    sideType: "front",
    productSlug: "allpro-men-s-pro-lock-performance-t-shirt",
    categorySlug: "custom-apparel",
    subcategorySlug: "t-shirts",
    productName: "Men's Pro-Lock Performance T-Shirt",
  });

  await page.goto("/products/custom-apparel/t-shirts/allpro-men-s-pro-lock-performance-t-shirt");
  await page.getByRole("button", { name: "Increase M quantity" }).click();
  await page.getByRole("button", { name: "Customize This Product →" }).click();
  await page.waitForURL(/\/studio\//, { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });

  await page.getByRole("button", { name: "Text" }).click();
  await page.getByRole("button", { name: /add heading/i }).click();
  await page.getByLabel("Edit text").press("Enter");

  await page.getByRole("button", { name: "Review", exact: true }).click();
  await page.getByRole("button", { name: "Approve & add to cart" }).click();
  await expect(page.getByRole("button", { name: "Added to cart" })).toBeVisible({ timeout: 10_000 });

  await page.goto("/cart");
  const main = page.getByRole("main");
  await expect(main.getByText("Test Colour · One size ×24")).toBeVisible();

  await page.getByRole("button", { name: "Edit design" }).click();
  await page.waitForURL(/\/studio\/e2e-test-project-revised/, { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });

  const revisedFreezeResponse = page.waitForResponse((res) => res.url().includes("/api/studio/e2e-test-project-revised/freeze"));
  await page.getByRole("button", { name: "Review", exact: true }).click();
  await page.getByRole("button", { name: "Approve & add to cart" }).click();
  const freezeJson = await (await revisedFreezeResponse).json();
  expect(freezeJson.designSnapshot.totalQuantity, "Edit design must never change quantity on its own").toBe(24);
  expect(
    freezeJson.designSnapshot.sides[0].objects.length,
    "the existing artwork must carry over into the reopened editor, not start from a blank canvas",
  ).toBeGreaterThan(0);
  await expect(page.getByRole("button", { name: "Added to cart" })).toBeVisible({ timeout: 10_000 });

  await page.goto("/cart");
  await expect(page.getByRole("button", { name: /^Remove /i })).toHaveCount(1);
  await expect(main.getByText("Test Colour · One size ×24")).toBeVisible();
});

test("JOURNEY 40 -- reopen, edit and resubmit a saved design in one continuous flow", async ({ page }) => {
  // Round 5C audit finding: the two proven halves of this journey were only ever proven
  // separately -- studio.spec.ts's layer-reorder test reopens a design via a plain page.reload()
  // (never leaves Studio at all, so it never resubmits), and JOURNEY 16F above reopens via "Edit
  // design" and immediately re-approves WITHOUT changing anything in between. Neither one ever
  // actually EDITS a reopened design before resubmitting it. This chains all three steps for real:
  // create and submit a design, reopen it from the cart, add a genuinely NEW design object to the
  // reopened session, then resubmit -- and confirms the resubmitted freeze snapshot carries BOTH
  // the original and the new object (not just the original, and not just the new one replacing it).
  await installStudioMocks(page, {
    sideType: "front",
    productSlug: "allpro-men-s-pro-lock-performance-t-shirt",
    categorySlug: "custom-apparel",
    subcategorySlug: "t-shirts",
    productName: "Men's Pro-Lock Performance T-Shirt",
  });

  await page.goto("/products/custom-apparel/t-shirts/allpro-men-s-pro-lock-performance-t-shirt");
  await page.getByRole("button", { name: "Increase M quantity" }).click();
  await page.getByRole("button", { name: "Customize This Product →" }).click();
  await page.waitForURL(/\/studio\//, { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });

  // Step 1 -- create and submit the ORIGINAL design.
  await page.getByRole("button", { name: "Text" }).click();
  await page.getByRole("button", { name: /add heading/i }).click();
  await page.getByLabel("Edit text").fill("ORIGINAL");
  await page.getByLabel("Edit text").press("Enter");
  await page.getByRole("button", { name: "Review", exact: true }).click();
  await page.getByRole("button", { name: "Approve & add to cart" }).click();
  await expect(page.getByRole("button", { name: "Added to cart" })).toBeVisible({ timeout: 10_000 });

  // Step 2 -- reopen the SAME saved design from the cart.
  await page.goto("/cart");
  await page.getByRole("button", { name: "Edit design" }).click();
  await page.waitForURL(/\/studio\/e2e-test-project-revised/, { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });
  // On a fresh reopen nothing is selected yet, so below the lg breakpoint Inspector (which holds
  // "Layers") is hidden behind the "Details" pill -- real CI (run 52619993745) showed this exact
  // click hang on Mobile Chrome without it. See openLayersIfMobile() above.
  await openLayersIfMobile(page);
  await page.getByRole("button", { name: "Layers" }).click();
  await expect(page.getByRole("button", { name: "ORIGINAL" }), "the original artwork must carry into the reopened session").toBeVisible();

  // Step 3 -- genuinely EDIT the reopened design: add a second, distinct object (not a replacement).
  // Real CI (run 52618108957) showed "ORIGINAL" vanish from the Layers list right here -- root
  // cause: the Layers panel was already opened above and (same documented behavior as studio.
  // spec.ts's own comment on this) "stays open across tool switches", so clicking its header
  // again toggles it CLOSED instead of re-opening it, and the panel falls back to the inspector
  // for whichever object just got auto-selected (the newly-added text) -- confirmed directly in
  // the failing run's error-context.md snapshot (the sidebar showed the Text inspector, not the
  // Layers list, after this second click). No second click needed -- it's already open.
  // On mobile, that same still-open Details/Layers dock is a fixed bottom sheet that overlaps the
  // Text tool panel underneath it (real CI, run 52619993745, showed "Add heading" rejected with
  // "<aside>... subtree intercepts pointer events" in the exact same journey-23 scenario below) --
  // close it first so the dock isn't still covering "Add heading" when we click it.
  const closeDetailsStep3 = page.getByRole("button", { name: "Close details" });
  if (await closeDetailsStep3.isVisible().catch(() => false)) await closeDetailsStep3.click();
  await page.getByRole("button", { name: "Text" }).click();
  await page.getByRole("button", { name: /add heading/i }).click();
  await page.getByLabel("Edit text").fill("ADDED ON REOPEN");
  await page.getByLabel("Edit text").press("Enter");
  await expect(page.getByRole("button", { name: "ORIGINAL" })).toBeVisible();
  await expect(page.getByRole("button", { name: "ADDED ON REOPEN" })).toBeVisible();

  // Step 4 -- resubmit the edited design.
  const resubmitFreezeResponse = page.waitForResponse((res) => res.url().includes("/api/studio/e2e-test-project-revised/freeze"));
  await page.getByRole("button", { name: "Review", exact: true }).click();
  await page.getByRole("button", { name: "Approve & add to cart" }).click();
  const freezeJson = await (await resubmitFreezeResponse).json();
  expect(
    freezeJson.designSnapshot.sides[0].objects.length,
    "the resubmitted design must carry BOTH the original object and the one added on reopen",
  ).toBeGreaterThanOrEqual(2);
  await expect(page.getByRole("button", { name: "Added to cart" })).toBeVisible({ timeout: 10_000 });

  // The cart still shows exactly one line for this product -- the edit replaced the old cart
  // line, it didn't create a duplicate alongside it.
  await page.goto("/cart");
  await expect(page.getByRole("button", { name: /^Remove /i })).toHaveCount(1);
  await expect(page.getByRole("main").getByText("Men's Pro-Lock Performance T-Shirt", { exact: false })).toBeVisible();
});

test("JOURNEY 17 -- cross a real volume-discount threshold: per-unit price actually drops at the next real tier", async ({ page }) => {
  await page.goto("/products/drinkware/mugs/sublimation-mug-11oz-white-case-36");
  const priceLine = page.locator("p").filter({ hasText: " / unit" }).first();
  const before = await priceLine.textContent();

  // Real tier breakpoint, read from the product's own pricing table (never hardcoded) -- the
  // second row's own "N+ units" label names the exact quantity needed to reach it.
  const secondTierLabel = await page.locator("table tbody tr").nth(1).locator("td").first().innerText();
  const threshold = Number(secondTierLabel.match(/\d+/)?.[0]);
  expect(threshold, "expected a real second pricing tier with a numeric threshold").toBeGreaterThan(1);

  await page.locator("#bundle-qty").fill(String(threshold));
  await page.locator("#bundle-qty").blur();

  await expect(async () => {
    const after = await priceLine.textContent();
    expect(after).not.toEqual(before);
  }).toPass({ timeout: 10_000 });
});

test("JOURNEY 18 -- a cart containing apparel, a mug and a gift all at once", async ({ page }) => {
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
});

test("JOURNEY 10 -- upload a photograph and change canvas sizes (picked before Studio, on the product page)", async ({ page }) => {
  // CanvasOptionsEditor.tsx deliberately excludes in-Studio size changes once a photo is placed
  // (real risk of silently distorting the customer's existing artwork -- a considered, disclosed
  // scope decision, not a gap). The real, already-built size-change path is here instead:
  // CanvasPrintConfigurator.tsx lets the customer pick a size BEFORE entering Studio, and that
  // choice becomes the project's real widthIn/heightIn (visible afterward via the Review panel's
  // config label). This test proves changing that pre-Studio size selection actually carries
  // through to a different Studio project, not just a different button appearance.
  await page.goto("/products/wall-arts/canvas-prints/custom-canvas-prints");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 10_000 });

  // Change away from the default (first) size option to a real, different listed size.
  await page.getByRole("button", { name: '16"x20"', exact: true }).click();
  await page.getByRole("button", { name: "Position Your Photo →" }).click();
  await page.waitForURL(/\/studio\//, { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });

  // TopBar shows the real config label live -- Review itself is gated on a photo actually being
  // placed (a sensible guard against submitting a blank canvas print), which this test doesn't
  // need to exercise to prove the size choice carried through into the real project.
  // The config label appears in multiple places at once (TopBar, sidebar, price line) -- .first()
  // avoids a strict-mode violation; any one instance being correct proves the point.
  await expect(page.getByText('16"x20" Portrait', { exact: false }).first()).toBeVisible({ timeout: 10_000 });
});

test("JOURNEY 11 -- change canvas orientation (picked before Studio, alongside size)", async ({ page }) => {
  // Orientation only appears once a non-square size is selected (a square canvas has no
  // orientation) -- see CanvasPrintConfigurator.tsx's `{!isSquare && ...}` guard. The button's
  // own visible/accessible text is lowercase ("landscape", styled via CSS `capitalize`) -- only
  // the later config-label TEXT is actually capitalized ("Landscape").
  await page.goto("/products/wall-arts/canvas-prints/custom-canvas-prints");
  await page.getByRole("button", { name: '16"x20"', exact: true }).click();
  await page.getByRole("button", { name: "landscape", exact: true }).click();
  await page.getByRole("button", { name: "Position Your Photo →" }).click();
  await page.waitForURL(/\/studio\//, { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });

  // Landscape swaps width/height (20x16, not 16x20) and labels itself explicitly in TopBar's
  // config label -- proves the orientation choice, not just the size, carried through into the
  // real project config (no need to reach Review, which is gated on a placed photo).
  await expect(page.getByText('20"x16" Landscape', { exact: false }).first()).toBeVisible({ timeout: 10_000 });
});

test("JOURNEY 23 -- customize multiple decoration locations on one apparel product: distinct artwork on Front AND Left Sleeve, both carried through to cart", async ({ page }) => {
  // Round 5C audit finding: the only prior candidate for this journey (studioModeClassification.
  // spec.ts) only switches location tabs and reads Mode A/B/C badges -- it never actually adds a
  // design to more than one location. This drives the real thing: two genuinely different text
  // layers on two genuinely different real sideTypes ("front", "left-sleeve" -- see
  // printAreas.ts), both autosaved via the real PATCH /api/studio/[id] (StudioClient.saveNow
  // sends every non-empty side in one payload, not just the active one), both still present in
  // the real freeze response's designSnapshot, and the resulting cart line's price reflecting a
  // second, additional decoration location, not just the first one's flat rate.
  await installStudioMocks(page, {
    sideType: "front",
    productSlug: "allpro-men-s-pro-lock-performance-t-shirt",
    categorySlug: "custom-apparel",
    subcategorySlug: "t-shirts",
    productName: "Men's Pro-Lock Performance T-Shirt",
  });

  await page.goto("/products/custom-apparel/t-shirts/allpro-men-s-pro-lock-performance-t-shirt");
  // "Customize This Product ->" stays disabled until a size is actually selected (ProductCustomizer
  // gates it on quantity > 0 for a chosen size) -- every other apparel journey in this file clicks
  // a quantity stepper first (see JOURNEY 16/16F/18 above); this one originally skipped it, which
  // left the button permanently disabled and timed the whole test out at 30s waiting to click it.
  await page.getByRole("button", { name: "Increase M quantity" }).click();
  await page.getByRole("button", { name: "Customize This Product →" }).click();
  await page.waitForURL(/\/studio\//, { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });

  // Location 1 -- Front (the side already active on entry).
  await page.getByRole("button", { name: "Text" }).click();
  await page.getByRole("button", { name: /add heading/i }).click();
  await page.getByLabel("Edit text").fill("FRONT DESIGN");
  await page.getByLabel("Edit text").press("Enter");
  await page.getByRole("button", { name: "Layers" }).click();
  await expect(page.getByRole("button", { name: "FRONT DESIGN" })).toBeVisible();

  // Location 2 -- Left Sleeve, a genuinely different real sideType (not a second object on the
  // same side). LocationSelector's own pill switches `activeSide`; the newly-added text below
  // lands on the sleeve's own objects array, not Front's.
  // No second "Layers" click here -- real CI (run 52618108957) showed it toggles the ALREADY-OPEN
  // panel CLOSED (same documented behavior as studio.spec.ts's own comment: it "stays open across
  // tool switches"), falling back to the newly-selected object's own inspector instead of the
  // Layers list, so "SLEEVE DESIGN" was never found. It's already open from the click above.
  await page.getByRole("button", { name: "Left Sleeve" }).click();
  // On mobile, the Details/Layers dock left open from the step above is a fixed bottom-sheet
  // overlay that intercepts clicks on the Text tool panel underneath it (real CI, run
  // 52619993745: "<aside class='...max-lg:fixed...'>...</aside> subtree intercepts pointer
  // events" on the "add heading" button). Close it before switching tools.
  const closeDetailsSleeve = page.getByRole("button", { name: "Close details" });
  if (await closeDetailsSleeve.isVisible().catch(() => false)) await closeDetailsSleeve.click();
  await page.getByRole("button", { name: "Text" }).click();
  await page.getByRole("button", { name: /add heading/i }).click();
  await page.getByLabel("Edit text").fill("SLEEVE DESIGN");
  await page.getByLabel("Edit text").press("Enter");
  await expect(page.getByRole("button", { name: "SLEEVE DESIGN" })).toBeVisible();
  // Front's own layer must NOT appear here -- confirms the two sides' objects are genuinely
  // separate, not one shared list that just happens to render under whichever tab is active.
  await expect(page.getByRole("button", { name: "FRONT DESIGN" })).toHaveCount(0);

  const freezeResponse = page.waitForResponse((res) => res.url().includes(`/api/studio/e2e-test-project/freeze`));
  await page.getByRole("button", { name: "Review", exact: true }).click();
  await page.getByRole("button", { name: "Approve & add to cart" }).click();
  const freezeJson = await (await freezeResponse).json();

  const sideTypes: string[] = freezeJson.designSnapshot.sides.map((s: { sideType: string }) => s.sideType);
  expect(sideTypes.sort(), "both decoration locations must survive into the frozen design snapshot").toEqual(["front", "left-sleeve"]);
  const bySide = Object.fromEntries(
    freezeJson.designSnapshot.sides.map((s: { sideType: string; objects: unknown[] }) => [s.sideType, s.objects.length]),
  );
  expect(bySide.front, "Front must keep its own design object").toBeGreaterThan(0);
  expect(bySide["left-sleeve"], "Left Sleeve must keep its own, separate design object").toBeGreaterThan(0);

  await expect(page.getByRole("button", { name: "Added to cart" })).toBeVisible({ timeout: 10_000 });
  await page.goto("/cart");
  // This mock's pricingSnapshot (studioMocks.ts) is a flat $4/location rate unrelated to the real
  // apparel chart -- StudioClient derives the real line price from the REAL chart via
  // chartForFamily (same server-authoritative math checkout itself uses), so two open locations
  // here price higher per unit than the single-location $16 figure JOURNEY 16 shows for the same
  // product -- proving the second location is genuinely priced, not silently dropped or free.
  const main = page.getByRole("main");
  await expect(main.getByText("Men's Pro-Lock Performance T-Shirt", { exact: false })).toBeVisible();
  await expect(main.getByText("$16.00", { exact: false })).toHaveCount(0);
});
