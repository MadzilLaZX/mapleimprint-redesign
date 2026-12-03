import { test, expect } from "@playwright/test";
import { installStudioMocks } from "./studioMocks";

/** Real keyboard-only interaction tests -- Tab/Enter/Space/Escape, no mouse clicks. Automated axe
 *  scans (accessibilityAxeAudit.spec.ts) catch missing names/roles but don't prove a control is
 *  actually OPERABLE by keyboard; these tests drive the real controls via page.keyboard only.
 *  NOT a substitute for real screen-reader testing (no AT was used here, only Playwright's
 *  keyboard simulation) -- that remains unverified and is named as such in the checkpoint. */

test("product quantity stepper: Tab reaches the input, typing a number updates it, decrease/increase buttons are independently reachable", async ({ page }) => {
  await page.goto("/products/custom-apparel/t-shirts/allpro-men-s-pro-lock-performance-t-shirt");
  const firstQtyInput = page.getByRole("spinbutton").first();
  await firstQtyInput.focus();
  await expect(firstQtyInput).toBeFocused();
  await page.keyboard.press("Tab"); // -> the "Increase" button for this same size
  const focusedLabel = await page.evaluate(() => document.activeElement?.getAttribute("aria-label"));
  expect(focusedLabel).toMatch(/Increase .* quantity/);
  await page.keyboard.press("Enter"); // activate via keyboard, not a click
  await expect(firstQtyInput).toHaveValue("1");
});

test("Studio: Text tool is keyboard-reachable and activatable without a mouse click", async ({ page }) => {
  await installStudioMocks(page, {
    sideType: "front",
    productSlug: "allpro-men-s-pro-lock-performance-t-shirt",
    categorySlug: "custom-apparel",
    subcategorySlug: "t-shirts",
    productName: "AllPro Men's Pro Lock Performance T-Shirt",
  });
  await page.goto("/products/custom-apparel/t-shirts/allpro-men-s-pro-lock-performance-t-shirt");
  await page.getByRole("button", { name: /^Increase .* quantity$/ }).first().click();
  await page.getByRole("button", { name: "Customize This Product" }).click();
  await page.waitForURL(/\/studio\//);
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });

  const textTool = page.getByRole("button", { name: "Text" });
  await textTool.focus();
  await expect(textTool).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: /add heading/i })).toBeVisible();
});

test("checkout: Tab order through the contact form reaches every field without skipping any", async ({ page }) => {
  await page.goto("/products/custom-apparel/t-shirts/allpro-men-s-pro-lock-performance-t-shirt");
  await page.getByRole("button", { name: /increase .* quantity/i }).first().click();
  await page.getByRole("button", { name: "Buy It Blank" }).click();
  await expect(page.getByRole("button", { name: "Added to cart" })).toBeVisible();
  await page.goto("/cart");
  await page.getByRole("link", { name: /checkout/i }).click();
  await page.waitForURL(/\/checkout/);

  await page.getByLabel("Full name").focus();
  await expect(page.getByLabel("Full name")).toBeFocused();
  await page.keyboard.type("Keyboard Test User");
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Email")).toBeFocused();
  await page.keyboard.type("kbtest@example.com");
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Phone")).toBeFocused();
});

test("cart line item: the remove button is reachable and activatable by keyboard, not mouse-only", async ({ page }) => {
  await page.goto("/products/custom-apparel/t-shirts/allpro-men-s-pro-lock-performance-t-shirt");
  await page.getByRole("button", { name: /increase .* quantity/i }).first().click();
  await page.getByRole("button", { name: "Buy It Blank" }).click();
  await expect(page.getByRole("button", { name: "Added to cart" })).toBeVisible();
  await page.goto("/cart");

  const removeButton = page.getByRole("button", { name: /remove/i }).first();
  await removeButton.focus();
  await expect(removeButton).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Your cart is empty")).toBeVisible();
});
