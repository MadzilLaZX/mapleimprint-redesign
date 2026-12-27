import { test, expect } from "@playwright/test";
import { installStudioMocks } from "./studioMocks";

/** Round 4B Phase 5 -- the owner restored three named Studio modes (Mode A/Product Reference,
 *  Mode B/Product Template, Mode C/Blank Studio) after they were lost to an earlier context
 *  compaction. This drives the real Studio UI against a real apparel product that genuinely has
 *  all three on one product (front = real photo, left sleeve = dedicated verified schematic,
 *  upper back = no photo and no dedicated schematic), confirming the three distinct badges/
 *  explanations are actually visible on screen -- not just correct in the underlying
 *  classifier's own unit tests (studioModes.test.ts). */
test("Studio shows a distinct Mode A/B/C badge and explanation for front, a sleeve, and upper back on one real apparel product", async ({ page }) => {
  const projectId = await installStudioMocks(page, {
    sideType: "front",
    productSlug: "allpro-men-s-pro-lock-performance-t-shirt",
    categorySlug: "custom-apparel",
    subcategorySlug: "t-shirts",
    productName: "AllPro Men's Pro Lock Performance T-Shirt",
  });

  await page.goto(`/studio/${projectId}`);
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });

  // Mode A -- Front already has real garment photography (mockupImages isn't populated by this
  // mock, so the generic silhouette would show if the classifier fell back to "no photo" -- but
  // Front's usesPlacementPreview is false, so it's Mode A regardless of photo presence).
  await expect(page.getByText("Product Photo", { exact: true })).toBeVisible();

  // Mode B -- Left Sleeve has its own dedicated flattened schematic illustration (a real,
  // drawn, "irregular verified outline"), never a blank workspace.
  await page.getByRole("button", { name: "Left Sleeve" }).click();
  await expect(page.getByText("Illustrative Template", { exact: true })).toBeVisible();

  // Mode C -- Upper Back has neither a real photo nor a dedicated schematic (falls back to the
  // generic "photo not yet available" placeholder) -- the owner's own restored example sentence
  // must appear verbatim.
  await page.getByRole("button", { name: /Upper Back/ }).click();
  await expect(page.getByText("Design Only", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Design your artwork here. Our team will confirm placement and send a proof before production."),
  ).toBeVisible();
});
