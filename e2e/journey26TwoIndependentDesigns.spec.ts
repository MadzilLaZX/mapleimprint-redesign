import { test, expect } from "@playwright/test";
import { installStudioMocks, MOCK_STUDIO_PROJECT_ID } from "./studioMocks";

/** Round 5C journey 26: "create two independent designs for one product" -- a customer customizes
 *  the SAME product twice (e.g. one order for the office, one for a gift), each time going through
 *  Studio from the product page, and expects two separate cart lines, never one design silently
 *  overwriting or merging into the other.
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

test("JOURNEY 26 -- customize the same product twice: two independent designs, two separate cart lines", async ({ page }) => {
  await installStudioMocks(page, {
    sideType: "front",
    productSlug: "allpro-men-s-pro-lock-performance-t-shirt",
    categorySlug: "custom-apparel",
    subcategorySlug: "t-shirts",
    productName: "Men's Pro-Lock Performance T-Shirt",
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
      productSlug: "allpro-men-s-pro-lock-performance-t-shirt",
      categorySlug: "custom-apparel",
      subcategorySlug: "t-shirts",
      productName: "Men's Pro-Lock Performance T-Shirt",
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
    await route.continue();
  });

  await page.route(`**/api/studio/${SECOND_PROJECT_ID}/freeze`, async (route) => {
    await route.fulfill({ json: { frozenRevision: 1, designSnapshot: secondDesignRecord() } });
  });

  // --- First design: product page -> Studio -> Approve & add to cart ---
  await page.goto("/products/custom-apparel/t-shirts/allpro-men-s-pro-lock-performance-t-shirt");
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
  await page.goto("/products/custom-apparel/t-shirts/allpro-men-s-pro-lock-performance-t-shirt");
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

  // --- Both designs must survive as two separate, independent cart lines -- never merged ---
  await page.goto("/cart");
  await expect(page.getByText("Men's Pro-Lock Performance T-Shirt")).toHaveCount(2);
  await expect(page.getByRole("button", { name: /^Remove /i })).toHaveCount(2);
  // Each line keeps its OWN quantity (24), never a combined 48 -- proof the two designs occupy
  // genuinely separate lines, not one merged line with summed quantities. A CUSTOM line with a
  // designProjectId and a single-size breakdown renders "<colour> · <size> ×<qty>" (CartView.tsx),
  // never the plain "Qty N" badge that only applies to legacy items with no designProjectId at
  // all -- confirmed directly against a real CI run's DOM snapshot before writing this assertion.
  await expect(page.getByText("Test Colour \u00b7 One size \u00d724")).toHaveCount(2);
});
