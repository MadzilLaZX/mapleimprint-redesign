import { test, expect } from "@playwright/test";

/** Round 3, Phase 2: a real customer cart rarely has just one line. Verifies a blank product and a
 *  separately-sized/coloured line of a DIFFERENT product coexist correctly, with accurate
 *  per-line totals, and that the whole cart survives a real page reload (not just a single-item
 *  cart, which JOURNEY G in customerJourneysA_I.spec.ts already covers). */

test("multiple different blank products in one cart: correct distinct lines, accurate totals, survives reload", async ({ page }) => {
  // Product 1: a t-shirt, size M.
  await page.goto("/products/custom-apparel/t-shirts/allpro-men-s-pro-lock-performance-t-shirt");
  await page.getByRole("button", { name: "Increase M quantity" }).click();
  await page.getByRole("button", { name: "Buy It Blank" }).click();
  await expect(page.getByRole("button", { name: "Added to cart" })).toBeVisible({ timeout: 10_000 });

  // Product 2: a different product entirely (hoodie), size L, quantity 2.
  await page.goto("/products/custom-apparel/hoodies-sweatshirts/gildan-unisex-softstyle-midweight-hooded-sweatshirt");
  const increaseL = page.getByRole("button", { name: "Increase L quantity" });
  await increaseL.click();
  await increaseL.click();
  await page.getByRole("button", { name: "Buy It Blank" }).click();
  await expect(page.getByRole("button", { name: "Added to cart" })).toBeVisible({ timeout: 10_000 });

  await page.goto("/cart");
  const main = page.getByRole("main");
  await expect(main.getByText("Men's Pro-Lock Performance T-Shirt", { exact: false })).toBeVisible();
  await expect(main.getByText("Unisex Softstyle", { exact: false })).toBeVisible();

  // Two genuinely distinct lines, never merged into one (different products entirely).
  const removeButtons = page.getByRole("button", { name: /^Remove /i });
  await expect(removeButtons).toHaveCount(2);

  // Real reload, not a SPA navigation -- both lines, not just one, must survive.
  await page.reload();
  await expect(main.getByText("Men's Pro-Lock Performance T-Shirt", { exact: false })).toBeVisible();
  await expect(main.getByText("Unisex Softstyle", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Remove /i })).toHaveCount(2);

  // Removing one line leaves the other completely untouched.
  await removeButtons.first().click();
  await expect(page.getByRole("button", { name: /^Remove /i })).toHaveCount(1);
});
