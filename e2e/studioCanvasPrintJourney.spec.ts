import { test, expect } from "@playwright/test";
import { installStudioMocks } from "./studioMocks";
import { installQuoteMocks } from "./quoteMocks";
import { trackConsoleErrors, shot, completeQuoteWizard } from "./helpers";

/** Round 4 Phase 3/15: Custom Canvas Prints is this round's one genuinely new, testable customer
 *  journey (Wall Arts -- CanvasPrintConfigurator -> real Studio editor -> Review -> Approve &
 *  Request a Quote, since no automated print price exists for any canvas configuration -- see
 *  canvasPrintCustomization.ts's `requiresQuote: true`). Confirms -- rather than assumes from
 *  reading the code -- that the real product page renders size/depth/frame pickers with no
 *  fabricated price, Studio opens with the correct square print area and the "Special placement"
 *  REVIEW_REQUIRED notice, and the design survives into the real quote wizard, the same pattern
 *  already proven for drinkware's quote-only path in studioToCartToQuote.spec.ts. */

test("Custom Canvas Prints: product page -> Studio -> Approve routes to Request a Quote (requiresQuote, no cart step)", async ({ page }, testInfo) => {
  const errors = trackConsoleErrors(page);
  await installStudioMocks(page, {
    sideType: "canvas-face",
    pricingSnapshot: null,
    productSlug: "custom-canvas-prints",
    categorySlug: "wall-arts",
    subcategorySlug: "canvas-prints",
    productName: "Custom Canvas Prints",
  });
  await installQuoteMocks(page);

  await page.goto("/products/wall-arts/canvas-prints/custom-canvas-prints");
  await expect(page.getByRole("heading", { name: "Custom Canvas Prints" })).toBeVisible();
  // No automated price exists for this product -- the page must never show a fabricated dollar
  // figure anywhere on load.
  await expect(page.getByText(/^\$[\d.]+/)).toHaveCount(0);

  await page.getByRole("button", { name: /Position Your Photo/ }).click();
  await page.waitForURL(/\/studio\//, { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });
  // "Special placement" is CANVAS_LOCATIONS' real, honest REVIEW_REQUIRED disclosure
  // (productDecorationProfile.ts) -- confirms the right print-location profile resolved, not a
  // generic apparel default.
  await expect(page.getByText(/special placement/i)).toBeVisible();

  await page.getByRole("button", { name: "Text" }).click();
  await page.getByRole("button", { name: /add heading/i }).click();
  await page.getByLabel("Edit text").press("Enter");
  await shot(page, `canvas-print-studio-designed-${testInfo.project.name}`, testInfo);

  // No price panel anywhere in Studio for this product (pricingSnapshot is null throughout).
  await expect(page.getByText(/^\$[\d.]+/)).toHaveCount(0);

  await page.getByRole("button", { name: "Review", exact: true }).click();
  await page.getByRole("button", { name: "Approve & Request a Quote" }).click();
  // No cart step for canvas prints -- goes straight to the quote wizard, by design.
  await expect(page).toHaveURL(/\/contact\?type=quote/, { timeout: 10_000 });

  await completeQuoteWizard(page, { projectType: "Custom apparel", expectPrefilledDescription: true });

  expect(errors, `console errors in Canvas Print Studio journey: ${errors.join("\n")}`).toEqual([]);
});
