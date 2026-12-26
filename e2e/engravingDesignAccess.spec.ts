import { test, expect } from "@playwright/test";

// Round 4B Phase 6: ChatGPT found, via a real browser on the deployed Preview, that the
// Engravable Leatherette Passport Holder offered only "Add to cart"/"Request a quote" -- no
// "Customize" entry point at all, even though this is a real, live, orderable product (not one of
// the 28 draft/unpublished engraving products) whose own catalogue description already discloses
// it "engraves to a contrasting colour". Root cause: BundleConfigurator.tsx's `designable` check
// explicitly excluded every laser-engraving product. Fixed by recognizing the real "engraving-"
// slug prefix shared by all 18 live engraving bundle products, reusing the exact same generic
// Blank Studio design-then-quote flow sublimation gifts already use -- never instant paid
// engraving checkout.

test("passport holder product page offers a real engraving design entry point, not just Add to cart / Request a quote", async ({ page }) => {
  await page.goto("/products/personalized-engraving/business-gifts/engraving-leather-passport-holder-pack-5");
  await expect(page.getByRole("button", { name: "Start Your Engraving Design →" })).toBeVisible();
  await expect(page.getByText(/our team confirms placement and sends a proof before engraving/i)).toBeVisible();
  await expect(page.getByRole("button", { name: "Add to cart — blank" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Request Custom Quote" })).toBeVisible();
});

test("starting an engraving design routes into Maple Studio", async ({ page }) => {
  await page.goto("/products/personalized-engraving/business-gifts/engraving-leather-passport-holder-pack-5");
  await page.getByRole("button", { name: "Start Your Engraving Design →" }).click();
  await page.waitForURL(/\/studio\//, { timeout: 15_000 });
  await expect(page).toHaveURL(/\/studio\//);
});
