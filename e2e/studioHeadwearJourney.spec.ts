import { test, expect } from "@playwright/test";
import { installStudioMocks } from "./studioMocks";
import { trackConsoleErrors, shot, installCheckoutQuoteMock } from "./helpers";

/** Verifies Studio customization for the "headwear" decoration family (caps/beanies) -- genuinely
 *  new coverage, since every prior Studio journey test in this repo exercises apparel ("tee"/
 *  "hoodie" family) or drinkware ("mug" family) specifically. Headwear's own decoration locations
 *  (Front/Left Side/Right Side/Back -- productDecorationProfile.ts's HEADWEAR_LOCATIONS) and its
 *  real-photo-vs-placement-preview split (only "front" uses a real photo; the rest are placement
 *  previews, the opposite ratio from apparel) make this a structurally different case worth its
 *  own test, not just a smaller version of the apparel journey. */

test("headwear: Studio design on a real cap -> text edit -> save -> real cart -> real checkout order summary", async ({ page }, testInfo) => {
  const errors = trackConsoleErrors(page);
  await installCheckoutQuoteMock(page);
  await installStudioMocks(page, {
    sideType: "front",
    productSlug: "columbia-bora-bora-booney",
    categorySlug: "hats-accessories",
    subcategorySlug: "caps",
    productName: "Bora Bora™ Booney",
  });

  await page.goto("/products/hats-accessories/caps/columbia-bora-bora-booney");
  await page.getByRole("button", { name: /^Increase .* quantity$/ }).first().click();
  await page.getByRole("button", { name: "Customize This Product" }).click();
  await page.waitForURL(/\/studio\//);
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });

  await page.getByRole("button", { name: "Text" }).click();
  await page.getByRole("button", { name: /add heading/i }).click();
  await page.getByLabel("Edit text").press("Enter");
  await shot(page, `headwear-studio-designed-${testInfo.project.name}`, testInfo);

  await page.getByRole("button", { name: "Review", exact: true }).click();
  await page.getByRole("button", { name: "Approve & add to cart" }).click();
  await expect(page.getByText("Added to Cart")).toBeVisible({ timeout: 10_000 });

  await page.goto("/cart");
  await expect(page.getByText("Bora Bora™ Booney")).toBeVisible();
  await expect(page.getByText("CUSTOM DESIGN")).toBeVisible();
  await expect(page.getByText(/\$\d/).first()).toBeVisible();
  await shot(page, `headwear-cart-with-custom-design-${testInfo.project.name}`, testInfo);

  await page.getByRole("link", { name: "Proceed to checkout" }).click();
  await expect(page).toHaveURL(/\/checkout/);
  if ((page.viewportSize()?.width ?? 0) < 1024) {
    await page.getByRole("button", { name: /Order Summary/ }).click();
  }
  await expect(page.getByText("Bora Bora™ Booney").filter({ visible: true })).toBeVisible();
  await shot(page, `headwear-checkout-with-custom-design-${testInfo.project.name}`, testInfo);

  expect(errors, `console errors in headwear Studio journey: ${errors.join("\n")}`).toEqual([]);
});
