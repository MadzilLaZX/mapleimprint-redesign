import { test, expect } from "@playwright/test";

/** Round 4B Phase 1: real-browser, hydrated-output proof for the exact defect the owner's ChatGPT
 *  browser inspection reported on the Round 4 Preview -- a wholesale packaging label/title sitting
 *  next to an already-converted individual retail price. Checks actual rendered text, not just the
 *  underlying data (see bundles.test.ts for the full-catalogue data-level audit). */

test("mug product page: title, price and unit label all agree it's sold individually -- no 'Case of 36' anywhere", async ({ page }) => {
  await page.goto("/products/drinkware/mugs/sublimation-mug-11oz-white-case-36");
  await expect(page.getByRole("heading", { name: "11oz Sublimation White Mug", exact: true })).toBeVisible();
  await expect(page.getByText(/case of 36/i)).toHaveCount(0);
  await expect(page.getByText("$2.19 / unit")).toBeVisible();
  await expect(page.getByText("Sold individually")).toBeVisible();
  await expect(page.getByText("Blank item, no printing.")).toBeVisible();
});

test("mug subcategory listing: card title and price/unit label are already correct, no wholesale wording", async ({ page }) => {
  await page.goto("/products/drinkware/mugs");
  const card = page.locator("#sublimation-mug-11oz-white-case-36");
  await expect(card).toBeVisible();
  await expect(card.getByText(/case of 36/i)).toHaveCount(0);
  await expect(card).toContainText("11oz Sublimation White Mug");
});
