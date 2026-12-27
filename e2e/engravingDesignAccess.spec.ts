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

// Round 4B Phase 6: before this round, the "accessory" family (shared by every live engraving and
// sublimation gift product) had no monogram/name-and-date starting composition at all -- only
// generic icon+phrase cards, a poor fit for a personalization-first engraved item. Confirms the
// two new templates (tpl-accessory-monogram/tpl-accessory-name-date, templates.ts) actually appear
// and apply for a real, live engraving product, not just in the template library's own unit test.
test("a real engraving product's Studio offers a Monogram starting template that actually applies", async ({ page }) => {
  await page.goto("/products/personalized-engraving/business-gifts/engraving-leather-passport-holder-pack-5");
  await page.getByRole("button", { name: "Start Your Engraving Design →" }).click();
  await page.waitForURL(/\/studio\//, { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });

  await page.getByPlaceholder("Search templates…").fill("Monogram");
  await page.getByRole("button", { name: "Use Classic Monogram template" }).click();

  if ((page.viewportSize()?.width ?? 0) < 1024) {
    // Unlike a quote-only product (canvas prints), this one has a real per-unit price, so the
    // mobile pill reads "$10.99 · Details" rather than bare "Details" -- match loosely.
    await page.getByRole("button", { name: /Details/ }).click();
  }
  await page.getByRole("button", { name: "Layers" }).click();
  await expect(page.getByRole("button", { name: "M", exact: true })).toBeVisible();
});
