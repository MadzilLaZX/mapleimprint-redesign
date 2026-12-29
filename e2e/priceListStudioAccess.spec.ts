import { test, expect } from "@playwright/test";
import { installQuoteMocks } from "./quoteMocks";
import { completeQuoteWizard } from "./helpers";

// Round 5C Phase 4: the owner rejected a blanket "52 products have no Studio access by deliberate
// design" exclusion from the prior round's exception report. Of those 52, 50 price-list products
// and the 2 quote-only products (product-labels-sheets, photo-panels) previously had ZERO
// artwork-capture mechanism at all -- just a quantity field and a redirect to a generic contact
// form. PriceListConfigurator/QuoteOnlyConfigurator now also offer a real "Design Your..." entry
// into Maple Studio, reusing the existing family/print-area architecture (card/postcard/flyer/
// poster/banner/sticker/mug/the new generic "sheet" family for the 8 remaining flat-sheet
// subcategories). Every design here still routes to Request a Quote (no automated checkout price
// exists for this catalogue) -- never a fabricated price.

test("a price-list product in the NEW 'sheet' family (business-printing/stationery, previously unmapped and would have silently fallen through to the apparel 'tee' family) offers a real Studio entry point, not just Add to cart / Request a quote", async ({ page }) => {
  await page.goto("/products/business-printing/stationery/loyalty-cards");
  await expect(page.getByRole("button", { name: /Design Your Loyalty Cards/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Skip the editor/ })).toBeVisible();
});

// ROUND 5C AUDIT: on a narrow viewport, Inspector (which holds the "Layers" toggle) lives inside
// InspectorDock's bottom sheet, only reachable via the "Details" pill -- deliberate mobile design
// (see StudioClient.tsx's own comment on that pill), not a bug. Confirmed missing here by a real
// CI run (Mobile Chrome failed all three "Layers" assertions below) -- the same mobile-aware
// pattern engravingDesignAccess.spec.ts already uses for this exact claim.
async function openLayersIfMobile(page: import("@playwright/test").Page) {
  if ((page.viewportSize()?.width ?? 0) < 1024) {
    await page.getByRole("button", { name: /Details/ }).click();
  }
}

test("starting a 'sheet' family design routes into Maple Studio and actually loads the editor", async ({ page }) => {
  await page.goto("/products/business-printing/stationery/loyalty-cards");
  await page.getByRole("button", { name: /Design Your Loyalty Cards/ }).click();
  await page.waitForURL(/\/studio\//, { timeout: 15_000 });
  await expect(page).toHaveURL(/\/studio\//);
  // Real editor UI actually rendered, not just a URL change -- same evidence bar
  // engravingDesignAccess.spec.ts already established for this exact claim.
  await openLayersIfMobile(page);
  await expect(page.getByRole("button", { name: "Layers" })).toBeVisible({ timeout: 15_000 });
});

test("a business-card-family price-list product (business-cards subcategory) offers the same real Studio entry point", async ({ page }) => {
  await page.goto("/products/business-printing/business-cards/standard-business-cards");
  await page.getByRole("button", { name: /Design Your Standard Business Cards/ }).click();
  await page.waitForURL(/\/studio\//, { timeout: 15_000 });
  await openLayersIfMobile(page);
  await expect(page.getByRole("button", { name: "Layers" })).toBeVisible({ timeout: 15_000 });
});

test("a quote-only product (product-labels-sheets) also offers a real Studio entry point, not just Request a quote", async ({ page }) => {
  await page.goto("/products/stickers-labels/sheets/product-labels-sheets");
  await expect(page.getByRole("button", { name: /Design Your Product Labels/ })).toBeVisible();
  await page.getByRole("button", { name: /Design Your Product Labels/ }).click();
  await page.waitForURL(/\/studio\//, { timeout: 15_000 });
  await openLayersIfMobile(page);
  await expect(page.getByRole("button", { name: "Layers" })).toBeVisible({ timeout: 15_000 });
});

test("approving a 'sheet' family design routes to Request a Quote, never a fabricated checkout price (no priced checkout path exists for this catalogue)", async ({ page }) => {
  // Round 5C Final Completion Directive Phase 2: a prior attempt (commit 97f315d, reverted as
  // 0126f8e) added the completeQuoteWizard() call below without this mock -- the wizard's real
  // submit then hit the real, unmocked /api/quote (which needs Supabase credentials this
  // environment doesn't have), so "Request submitted" never appeared. installQuoteMocks() is the
  // same fix studioCanvasPrintJourney.spec.ts's JOURNEY 14/30 already use for this exact wizard.
  await installQuoteMocks(page);
  await page.goto("/products/business-printing/stationery/loyalty-cards");
  await page.getByRole("button", { name: /Design Your Loyalty Cards/ }).click();
  await page.waitForURL(/\/studio\//, { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });

  // The Review button is disabled until something is actually designed -- same proven sequence
  // JOURNEY 3/4 (restoredCustomerJourneys20.spec.ts) already use for another quote-routed family.
  await page.getByRole("button", { name: "Text" }).click();
  await page.getByRole("button", { name: /add heading/i }).click();
  await page.getByLabel("Edit text").press("Enter");

  await page.getByRole("button", { name: "Review", exact: true }).click();
  // ReviewPanel's real requiresQuote label (ReviewPanel.tsx) -- this catalogue has no automated
  // checkout price, so this must say "Request a Quote", never "add to cart".
  const approveButton = page.getByRole("button", { name: "Approve & Request a Quote" });
  await expect(approveButton).toBeVisible({ timeout: 10_000 });
  await approveButton.click();
  await expect(page).toHaveURL(/\/contact\?type=quote/, { timeout: 15_000 });

  // Round 5C Final Completion Directive Phase 2: previously stopped at the handoff URL, never
  // proving the quote actually submits -- carries it the rest of the way through the real wizard,
  // same as JOURNEY 14/30 (studioCanvasPrintJourney.spec.ts) already do for the canvas family.
  await completeQuoteWizard(page, { projectType: "Business printing", expectPrefilledDescription: true });
});
