import { test, expect } from "@playwright/test";

/** Regression for a real gap found via visual inspection 2026-12-24: no not-found.tsx existed
 *  anywhere in the app, so Next.js's own unstyled default 404 rendered for any mistyped/outdated
 *  URL -- no header, no footer, no way back into the site except the browser's own back button. */

test("a nonexistent URL shows the real branded 404 page, not Next.js's bare default", async ({ page }) => {
  const response = await page.goto("/this-page-genuinely-does-not-exist-12345");
  expect(response?.status()).toBe(404);

  await expect(page.getByRole("heading", { name: "We couldn't find that page." })).toBeVisible();
  // Real site chrome, not the bare Next.js default -- confirms Header/Footer actually render for
  // a truly unmatched route, not just for routes nested under (site)/layout.tsx.
  await expect(page.getByRole("banner")).toBeVisible();
  await expect(page.getByRole("contentinfo")).toBeVisible();

  await expect(page.getByRole("link", { name: "Back to homepage" })).toHaveAttribute("href", "/");
  await expect(page.getByRole("link", { name: /Browse products/ })).toHaveAttribute("href", "/products");
});

test("from the 404 page, Browse products actually reaches the real products hub", async ({ page }) => {
  await page.goto("/this-page-genuinely-does-not-exist-12345");
  await page.getByRole("link", { name: /Browse products/ }).click();
  await expect(page).toHaveURL(/\/products$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});
