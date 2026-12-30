import { test, expect } from "@playwright/test";
import { installStudioMocks } from "./studioMocks";

/** Round 6 Phase 2, Journey 25: "Select multiple colours where supported" was confirmed in
 *  Round 5C to be a genuine, total gap -- no real colour-switch e2e test existed anywhere (the one
 *  candidate test was fixed to a single colour and tested something unrelated). This file is that
 *  real test, covering the directive's own 10-point checklist against a real, live, multi-colour
 *  catalogue product (the Men's Pro-Lock Performance T-Shirt, already used by several other
 *  journeys in restoredCustomerJourneys20.spec.ts -- same product, so this adds real coverage
 *  without introducing an unfamiliar fixture).
 *
 *  Colour swatches are real `<button>` elements in ProductCustomizer.tsx (ApparelCustomizer),
 *  their accessible name is the colour name itself (`{c}` as the button's own text, e.g. "Navy"),
 *  toggled via `aria-pressed` -- confirmed by reading that component directly, not guessed. */

const PRODUCT_PATH = "/products/custom-apparel/t-shirts/allpro-men-s-pro-lock-performance-t-shirt";
const PRODUCT_NAME = "Men's Pro-Lock Performance T-Shirt";

test("colour switching on a real product: image, sizes, and price are checked, and two different colours become independent cart lines that survive checkout and a reload", async ({ page }) => {
  await page.goto(PRODUCT_PATH);
  await expect(page.getByRole("heading", { level: 1, name: PRODUCT_NAME })).toBeVisible({ timeout: 10_000 });

  // This product has 20 real colours, but ProductCustomizer.tsx only renders the first 8
  // (VISIBLE_COLOUR_COUNT) until "Show all N colours" is clicked -- Navy/White are further down
  // the real catalogue order, so this is required before either is reachable.
  await page.getByRole("button", { name: "Show all 20 colours" }).click();

  // 1/2. A real product with multiple colours; change the selected colour.
  await page.getByRole("button", { name: "Navy", exact: true }).click();

  // 3. Verify the product image -- ProductGallery.tsx's hero <img> alt text includes the
  // selected colour (`${product.name} in ${selectedColour}`), confirmed by reading that component.
  await expect(page.getByAltText(`${PRODUCT_NAME} in Navy`, { exact: true })).toBeVisible({ timeout: 10_000 });

  // 4. Verify available sizes -- this product's real catalogue data (src/lib/generated/
  // products.json) has the identical full 8-size range (XS-4XL) for every one of its 20 colours,
  // confirmed directly from that data before writing this test -- so the honest assertion here is
  // that sizes stay the same across a colour switch for THIS product, not that they differ. The
  // "a colour switch can drop an unavailable size" branch (ProductCustomizer.tsx's
  // `selectColour`/`lostSizes`) is real app logic but isn't exercised by any product in today's
  // catalogue; a future product with per-colour size gaps would need its own dedicated test.
  for (const size of ["XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL"]) {
    await expect(page.getByRole("button", { name: `Increase ${size} quantity` })).toBeVisible();
  }
  await expect(page.getByText(/isn't currently available in Navy/)).toHaveCount(0);

  // 5. Verify price differences where applicable -- confirmed directly from priceCartItem.ts
  // (colourName is carried as display metadata only; no branch of that file's real pricing logic
  // ever reads it) that this catalogue has no colour-based price adjustment at all. The honest,
  // correct assertion is therefore that the displayed blank price is identical before and after
  // switching colour, not a fabricated difference.
  // $13.99 is blankUnitPrice()'s real computed figure (src/lib/studio/pricing.ts), not the raw
  // catalogue startingPrice ($33.99) -- that function subtracts the apparel chart's first-location
  // printing cost from the display starting price, confirmed by actually calling it against this
  // product's real catalogue data before writing this assertion, not assumed from startingPrice.
  // .first() -- ApparelCustomizer renders this price paragraph twice (a `text-3xl` copy and a
  // `text-lg` copy, for different layout breakpoints), confirmed by this test's own first real CI
  // run, which hit a strict-mode violation here: both exist in the DOM at once regardless of
  // viewport, same dual-mount pattern OrderSummary's SummaryLines already has elsewhere in this
  // app.
  const priceLocator = page.getByText(/Blank \$13\.99 \/ unit/).first();
  await expect(priceLocator).toBeVisible();
  await page.getByRole("button", { name: "White", exact: true }).click();
  await expect(priceLocator).toBeVisible();

  // Build the first cart line in White.
  await page.getByRole("button", { name: "Increase M quantity" }).click();
  await page.getByRole("button", { name: "Buy It Blank" }).click();
  await expect(page.getByRole("button", { name: "Added to cart" })).toBeVisible({ timeout: 10_000 });

  // Switch colour again and build a SECOND line, same size/product, different colour.
  await page.getByRole("button", { name: "Navy", exact: true }).click();
  await expect(page.getByAltText(`${PRODUCT_NAME} in Navy`, { exact: true })).toBeVisible({ timeout: 10_000 });
  await page.getByRole("button", { name: "Increase L quantity" }).click();
  await page.getByRole("button", { name: "Buy It Blank" }).click();
  await expect(page.getByRole("button", { name: "Added to cart" })).toBeVisible({ timeout: 10_000 });

  // 8/10. Verify cart colour information, and that different colours are independent lines (not
  // merged into one, not overwriting each other) -- CartView.tsx renders `item.colourName`
  // followed by `· {size} x{qty}` IN THE SAME text node (confirmed by this test's own first real
  // CI run here, which hit "element(s) not found" for an exact "White" match -- the real text is
  // "White · M x1", not bare "White"), so these match on the colour as a PREFIX, not an exact
  // equal string.
  await page.goto("/cart");
  const main = page.getByRole("main");
  await expect(page.getByRole("button", { name: /^Remove /i })).toHaveCount(2);
  await expect(main.getByText(/^White ·/)).toBeVisible();
  await expect(main.getByText(/^Navy ·/)).toBeVisible();

  // 9. Verify checkout colour information -- OrderSummary.tsx's SummaryLines renders the exact
  // same `{item.colourName}{· size x qty}` shape as the cart.
  await page.getByRole("link", { name: /checkout/i }).click();
  await page.waitForURL(/\/checkout/);
  const mobileToggle = page.getByRole("button", { name: /Order Summary/ });
  if (await mobileToggle.isVisible().catch(() => false)) await mobileToggle.click();
  await expect(page.getByText(/^White ·/).filter({ visible: true })).toBeVisible();
  await expect(page.getByText(/^Navy ·/).filter({ visible: true })).toBeVisible();

  // 11. Verify restored cart state -- a real reload re-reads the cart from localStorage from
  // scratch, proving both colour lines actually PERSISTED, not just that they were briefly true in
  // React state before any reload (same proof pattern restoredCustomerJourneys20.spec.ts's
  // JOURNEY 16 already uses for its own revised-quantity line).
  await page.reload();
  const mobileToggleAfterReload = page.getByRole("button", { name: /Order Summary/ });
  if (await mobileToggleAfterReload.isVisible().catch(() => false)) await mobileToggleAfterReload.click();
  await expect(page.getByText(/^White ·/).filter({ visible: true })).toBeVisible();
  await expect(page.getByText(/^Navy ·/).filter({ visible: true })).toBeVisible();
});

test("colour switching carries through to Studio customization: the real request to the server carries the selected colour, Review shows it, and the artwork reaches a real cart line", async ({ page }) => {
  await installStudioMocks(page, {
    sideType: "front",
    productSlug: "allpro-men-s-pro-lock-performance-t-shirt",
    categorySlug: "custom-apparel",
    subcategorySlug: "t-shirts",
    productName: PRODUCT_NAME,
    // Matches the colour selected below, so ReviewPanel's rendered project.colourName (which this
    // mock controls) reflects the same real choice this test is making on the product page --
    // the request-body assertion right after Review (below) is the one that actually proves the
    // real app sent the right value, not this mock configuration itself.
    colourName: "Heather Navy",
  });

  // Captures the REAL request body ProductCustomizer.tsx's handleCustomize() sends to
  // POST /api/studio (not just this test's own mock configuration above) -- registered AFTER
  // installStudioMocks so, per Playwright's route-precedence rules, this one runs FIRST (the
  // LAST-registered handler for a matching pattern runs first), inspects the real request, then
  // calls route.fallback() so installStudioMocks's own, earlier-registered handler still actually
  // fulfills the response exactly as it would without this one here. (Registering this BEFORE
  // installStudioMocks, as this test's first version did, meant installStudioMocks's own handler
  // ran first and fulfilled directly without ever delegating back -- this one never saw the
  // request at all, confirmed by this test's first real CI run capturing `undefined`.)
  let capturedColourName: string | undefined;
  await page.route("**/api/studio", async (route) => {
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON() as { colourName?: string };
      capturedColourName = body.colourName;
    }
    await route.fallback();
  });

  await page.goto(PRODUCT_PATH);
  // "Heather Navy" is the 9th of this product's 20 real colours, past the 8 shown by default.
  await page.getByRole("button", { name: "Show all 20 colours" }).click();
  await page.getByRole("button", { name: "Heather Navy", exact: true }).click();
  await expect(page.getByAltText(`${PRODUCT_NAME} in Heather Navy`, { exact: true })).toBeVisible({ timeout: 10_000 });
  await page.getByRole("button", { name: "Increase S quantity" }).click();
  await page.getByRole("button", { name: "Customize This Product →" }).click();
  await page.waitForURL(/\/studio\//, { timeout: 15_000 });

  // 6. Verify Studio product configuration -- the real POST /api/studio request (captured above,
  // before this mock's own fulfillment) genuinely carried the colour selected on the product page,
  // not a stale/default/wrong one.
  expect(capturedColourName, "the real /api/studio request must carry the colour actually selected on the product page").toBe("Heather Navy");

  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "Text" }).click();
  await page.getByRole("button", { name: /add heading/i }).click();
  await page.getByLabel("Edit text").press("Enter");

  await page.getByRole("button", { name: "Review", exact: true }).click();
  // ReviewPanel.tsx renders project.colourName as plain text -- confirms the colour carried all
  // the way from the product-page swatch through Studio to the final pre-approval review step.
  await expect(page.getByText("Heather Navy", { exact: true })).toBeVisible({ timeout: 10_000 });

  // 7. Verify artwork preservation -- proved directly from the real freeze response's own
  // designSnapshot (same method restoredCustomerJourneys20.spec.ts's JOURNEY 16 already uses for
  // its revised-design case), not merely inferred from Approve not erroring.
  const freezeResponse = page.waitForResponse((res) => res.url().includes("/freeze"));
  await page.getByRole("button", { name: "Approve & add to cart" }).click();
  const freezeJson = await (await freezeResponse).json();
  expect(
    freezeJson.designSnapshot.sides[0].objects.length,
    "the approved design must carry the real text object just added, not an empty canvas",
  ).toBeGreaterThan(0);
  await expect(page.getByRole("button", { name: "Added to cart" })).toBeVisible({ timeout: 10_000 });

  // The resulting cart line carries the same colour through to the cart, completing the chain from
  // product-page swatch -> Studio -> cart. Prefix match, not exact -- CartView.tsx renders colour
  // and size in the same text node (same real shape confirmed above for the blank-purchase test).
  await page.goto("/cart");
  await expect(page.getByRole("main").getByText(/^Heather Navy/)).toBeVisible();
});
