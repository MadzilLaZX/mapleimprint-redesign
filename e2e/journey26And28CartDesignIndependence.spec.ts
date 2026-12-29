import { test, expect, type Page } from "@playwright/test";
import { installStudioMocks, MOCK_STUDIO_PROJECT_ID } from "./studioMocks";

/** Round 5C journey 26: "create two independent designs for one product" -- a customer customizes
 *  the SAME product twice (e.g. one order for the office, one for a gift), each time going through
 *  Studio from the product page, and expects two separate cart lines, never one design silently
 *  overwriting or merging into the other.
 *
 *  Also covers Round 5C journey 28 ("remove one design without affecting another") -- the obvious
 *  next real-world action once two independent designs of the same product exist, and (confirmed
 *  by a real negative search across every e2e spec file) no existing test anywhere ever clicks a
 *  cart line's own "Remove" button at all, so this was a genuine, total gap, not just unverified.
 *
 *  mergeCartItem.ts (unit-tested in mergeCartItem.test.ts) already establishes the real mechanism:
 *  cart lines merge by `id` alone, and a custom design's id is `studio-${designProjectId}` -- so
 *  two different Studio sessions (two different real Supabase-generated project ids in production)
 *  always produce two different cart lines. What's new here is proving that end-to-end through the
 *  real product page -> Studio -> cart flow, not just the pure merge function in isolation.
 *
 *  Mock caveat: installStudioMocks's POST /api/studio always resolves to the SAME fixed id
 *  (MOCK_STUDIO_PROJECT_ID) on every call, by design (deterministic single-session mocking) --
 *  calling it unmodified for a second Studio visit in the same test would make both designs
 *  collide onto one id and incorrectly merge, which would misrepresent real production behavior
 *  (a fresh Supabase insert always gets a fresh id) as a bug. This test layers one additional,
 *  self-contained route on top (not a studioMocks.ts change, which many other tests depend on) so
 *  the second POST resolves to a genuinely different id, matching what actually happens outside
 *  the mock. */

const SECOND_PROJECT_ID = "e2e-test-project-second-design";
const PRODUCT_SLUG = "allpro-men-s-pro-lock-performance-t-shirt";
const PRODUCT_PATH = `/products/custom-apparel/t-shirts/${PRODUCT_SLUG}`;
const PRODUCT_NAME = "Men's Pro-Lock Performance T-Shirt";

/** Drives both designs through product page -> Studio -> Approve & add to cart, leaving the real
 *  cart with two genuinely independent lines for the same product. Shared by both tests below so
 *  journey 28 (removal) starts from the same real, CI-proven two-line state journey 26 builds. */
async function createTwoIndependentDesignsInCart(page: Page): Promise<void> {
  await installStudioMocks(page, {
    sideType: "front",
    productSlug: PRODUCT_SLUG,
    categorySlug: "custom-apparel",
    subcategorySlug: "t-shirts",
    productName: PRODUCT_NAME,
  });

  // Layered on top of installStudioMocks's own "**/api/studio" handler: Playwright evaluates the
  // most-recently-registered route first, so this intercepts every POST first and only the SECOND
  // one ever reaches it -- the first POST falls through via route.fallback() (NOT route.continue(),
  // which would send the request straight to the real network, bypassing installStudioMocks's own
  // mock entirely) to installStudioMocks's own handler beneath, keeping that first design on the
  // normal MOCK_STUDIO_PROJECT_ID path.
  let postCount = 0;
  const secondDesignObjects: { objects: unknown[] } = { objects: [] };
  await page.route("**/api/studio", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    postCount += 1;
    if (postCount < 2) return route.fallback();
    await route.fulfill({ json: { id: SECOND_PROJECT_ID } });
  });

  function secondDesignRecord() {
    return {
      id: SECOND_PROJECT_ID,
      productSlug: PRODUCT_SLUG,
      categorySlug: "custom-apparel",
      subcategorySlug: "t-shirts",
      productName: PRODUCT_NAME,
      brandName: "Maple Imprint",
      colourName: "Test Colour",
      sizeBreakdown: [{ size: "One size", qty: 24 }],
      totalQuantity: 24,
      productTemplateVersion: "e2e-test",
      pricingSnapshot: {
        unitBasePrice: 12,
        designFee: 0,
        chartFirstLocationCost: 4,
        chartAdditionalLocationCost: 2,
        quantity: 24,
        total: (12 + 4) * 24,
        printRuleVersion: "e2e-test",
      },
      mockupImages: {},
      status: "draft",
      revision: 0,
      sides: [{ id: "side-1", sideType: "front", printAreaWidth: 12, printAreaHeight: 16, objects: secondDesignObjects.objects }],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  }

  await page.route(`**/api/studio/${SECOND_PROJECT_ID}`, async (route) => {
    const method = route.request().method();
    if (method === "GET") {
      await route.fulfill({ json: secondDesignRecord() });
      return;
    }
    if (method === "PATCH") {
      const body = route.request().postDataJSON() as { sides?: { objects: Record<string, unknown>[] }[] };
      secondDesignObjects.objects = (body.sides?.[0]?.objects ?? []).map((o) => ({ ...o, id: crypto.randomUUID() }));
      await route.fulfill({ json: { ok: true } });
      return;
    }
    // ROUND 5C AUDIT (Section 4): never forward an unexpected method to the real network -- see
    // studioMocks.ts's identical fix for the full reasoning. Unlike the "**/api/studio" handler
    // above (deliberately chained via route.fallback()), this route has no second handler beneath
    // it to fall through to, so there is nothing legitimate for a fallback/continue to reach.
    await route.fulfill({ status: 405, json: { error: "unexpected method in e2e mock" } });
  });

  await page.route(`**/api/studio/${SECOND_PROJECT_ID}/freeze`, async (route) => {
    await route.fulfill({ json: { frozenRevision: 1, designSnapshot: secondDesignRecord() } });
  });

  // --- First design: product page -> Studio -> Approve & add to cart ---
  await page.goto(PRODUCT_PATH);
  await page.getByRole("button", { name: /^Increase .* quantity$/ }).first().click();
  await page.getByRole("button", { name: "Customize This Product" }).click();
  await page.waitForURL(new RegExp(`/studio/${MOCK_STUDIO_PROJECT_ID}`));
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "Text" }).click();
  await page.getByRole("button", { name: /add heading/i }).click();
  await page.getByLabel("Edit text").fill("Design One");
  await page.getByLabel("Edit text").press("Enter");
  await page.getByRole("button", { name: "Review", exact: true }).click();
  await page.getByRole("button", { name: "Approve & add to cart" }).click();
  await expect(page.getByText("Added to Cart")).toBeVisible({ timeout: 10_000 });

  // --- Second, genuinely independent design: back to the same product page, through Studio again ---
  await page.goto(PRODUCT_PATH);
  await page.getByRole("button", { name: /^Increase .* quantity$/ }).first().click();
  await page.getByRole("button", { name: "Customize This Product" }).click();
  await page.waitForURL(new RegExp(`/studio/${SECOND_PROJECT_ID}`));
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "Text" }).click();
  await page.getByRole("button", { name: /add heading/i }).click();
  await page.getByLabel("Edit text").fill("Design Two");
  await page.getByLabel("Edit text").press("Enter");
  await page.getByRole("button", { name: "Review", exact: true }).click();
  await page.getByRole("button", { name: "Approve & add to cart" }).click();
  await expect(page.getByText("Added to Cart")).toBeVisible({ timeout: 10_000 });
}

test("JOURNEY 26 -- customize the same product twice: two independent designs, two separate cart lines", async ({ page }) => {
  await createTwoIndependentDesignsInCart(page);

  // --- Both designs must survive as two separate, independent cart lines -- never merged ---
  await page.goto("/cart");
  await expect(page.getByText(PRODUCT_NAME)).toHaveCount(2);
  await expect(page.getByRole("button", { name: /^Remove /i })).toHaveCount(2);
  // Each line keeps its OWN quantity (24), never a combined 48 -- proof the two designs occupy
  // genuinely separate lines, not one merged line with summed quantities. A CUSTOM line with a
  // designProjectId and a single-size breakdown renders "<colour> · <size> ×<qty>" (CartView.tsx),
  // never the plain "Qty N" badge that only applies to legacy items with no designProjectId at
  // all -- confirmed directly against a real CI run's DOM snapshot before writing this assertion.
  await expect(page.getByText("Test Colour \u00b7 One size \u00d724")).toHaveCount(2);
});

test("JOURNEY 28 -- removing one of two independent designs leaves the other completely untouched", async ({ page }) => {
  await createTwoIndependentDesignsInCart(page);

  await page.goto("/cart");
  const removeButtons = page.getByRole("button", { name: /^Remove /i });
  await expect(removeButtons).toHaveCount(2);
  // Both lines have the identical product name/colour/size/price (the cart UI has no per-design
  // content preview to tell "Design One" and "Design Two" apart visually -- a real, disclosed UI
  // limitation, not a test limitation), so this proves the general case: removing ANY one design
  // leaves EXACTLY one other line, fully intact, never both gone and never a corrupted survivor.
  await removeButtons.first().click();

  await expect(removeButtons).toHaveCount(1);
  await expect(page.getByText(PRODUCT_NAME)).toHaveCount(1);
  await expect(page.getByText("Test Colour \u00b7 One size \u00d724")).toHaveCount(1);
  await expect(page.getByText("$27.00 / unit")).toBeVisible();
});
