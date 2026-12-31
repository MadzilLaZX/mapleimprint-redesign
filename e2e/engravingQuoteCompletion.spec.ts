import { test, expect } from "@playwright/test";
import { installQuoteMocks } from "./quoteMocks";
import { completeQuoteWizard } from "./helpers";

/** Round 6 Phase 9 -- restoredCustomerJourneys20.spec.ts's own JOURNEY 6/7 (engraving: passport
 *  holder, bamboo cutting board) already prove Studio -> Review -> "Approve & Request a Quote"
 *  lands on /contact?type=quote with the design prefilled, same real mechanism as JOURNEY 3/4/5.
 *  Neither test carries the rest of the way through actual submission, the same "stops short of
 *  the real final outcome" gap Round 6 Phase 2 already closed for journeys 1/2/8/18/33 (see
 *  e2e/checkoutIsolatedJourneyCompletion.spec.ts's own header). This file closes the identical gap
 *  for the "personalized engraving quotations" category specifically, reusing the exact same
 *  completeQuoteWizard() helper e2e/studioToCartToQuote.spec.ts (drinkware) and
 *  e2e/studioCanvasPrintJourney.spec.ts (canvas) already use for their own quote-only categories --
 *  nothing new invented, just carried to the same real final outcome other quote-only categories
 *  already reach: a real "Request submitted" confirmation. */

test("engraving (passport holder): Studio design -> Approve & Request a Quote -> real quote submission completes", async ({ page }) => {
  await installQuoteMocks(page);

  await page.goto("/products/personalized-engraving/business-gifts/engraving-leather-passport-holder-pack-5");
  await page.getByRole("button", { name: "Start Your Engraving Design →" }).click();
  await page.waitForURL(/\/studio\//, { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });

  await page.getByRole("button", { name: "Text" }).click();
  await page.getByRole("button", { name: /add heading/i }).click();
  await page.getByLabel("Edit text").press("Enter");

  await page.getByRole("button", { name: "Review", exact: true }).click();
  const approveButton = page.getByRole("button", { name: "Approve & Request a Quote" });
  await expect(approveButton).toBeVisible({ timeout: 10_000 });
  await approveButton.click();
  await expect(page).toHaveURL(/\/contact\?type=quote/, { timeout: 15_000 });

  await completeQuoteWizard(page, { projectType: "Custom apparel", expectPrefilledDescription: true });
});

test("engraving (bamboo cutting board): a different live engraving product reaches the same real quote-submission outcome", async ({ page }) => {
  await installQuoteMocks(page);

  await page.goto("/products/personalized-engraving/kitchen-gifts/engraving-bamboo-cutting-board-8x6-pack-5");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 10_000 });
  await page.getByRole("button", { name: "Start Your Engraving Design →" }).click();
  await page.waitForURL(/\/studio\//, { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });

  await page.getByRole("button", { name: "Text" }).click();
  await page.getByRole("button", { name: /add heading/i }).click();
  await page.getByLabel("Edit text").press("Enter");

  await page.getByRole("button", { name: "Review", exact: true }).click();
  const approveButton = page.getByRole("button", { name: "Approve & Request a Quote" });
  await expect(approveButton).toBeVisible({ timeout: 10_000 });
  await approveButton.click();
  await expect(page).toHaveURL(/\/contact\?type=quote/, { timeout: 15_000 });

  await completeQuoteWizard(page, { projectType: "Custom apparel", expectPrefilledDescription: true });
});
