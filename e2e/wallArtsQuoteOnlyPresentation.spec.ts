import { test, expect } from "@playwright/test";

// Round 4B Phase 3: Wall Arts' Custom Canvas Prints is a genuine, permanent quote-only product
// (houseProductKind: "canvas-print" -- no production cost confirmed for any configuration), but
// resolveProductPriceStatus() previously only recognized "quote-only"/"price-list", so this
// product fell through to "price_pending" and showed the misleading "Price unavailable" wording
// (implying a transient supplier-data gap) everywhere it was listed, and the category FAQ/gallery
// copy assumed instant ordering that doesn't exist for this category at all.

test("wall-arts subcategory listing shows honest quote-only wording, never 'Price unavailable'", async ({ page }) => {
  await page.goto("/products/wall-arts/canvas-prints");
  await expect(page.getByText("Price unavailable")).toHaveCount(0);
  await expect(page.getByText(/design yours in Maple Studio and request a custom quote/i)).toBeVisible();
});

test("wall-arts category page FAQ does not claim instant ordering or bulk pricing tiers", async ({ page }) => {
  await page.goto("/products/wall-arts");
  await expect(page.getByText(/no minimum for instant orders/i)).toHaveCount(0);
  await expect(page.getByText(/bulk pricing tiers apply automatically/i)).toHaveCount(0);
  // The Accordion only opens its first item by default -- expand "How is this category priced?".
  await page.getByRole("button", { name: "How is this category priced?" }).click();
  await expect(page.getByText(/every order goes through a guided quote/i)).toBeVisible();
});

test("canvas print product page: honest customer-facing copy, no internal-engineering phrasing, consistent image placeholder", async ({ page }) => {
  await page.goto("/products/wall-arts/canvas-prints/custom-canvas-prints");
  await expect(page.getByText(/no automated price exists/i)).toHaveCount(0);
  await expect(page.getByText(/custom-quoted to your exact size, depth and frame/i)).toBeVisible();
  await expect(page.getByText("Price unavailable")).toHaveCount(0);
  // The shared ProductImage fallback (icon + "Image coming soon" + real brand subtitle), not the
  // old bespoke "No image yet" text unique to this one component.
  await expect(page.getByText("No image yet")).toHaveCount(0);
  // STALE-TEST FIX (2026-12-29): this test originally asserted "Image coming soon" was visible,
  // written (commit 5f9b836, "Round 4B Phase 3") before real owner-approved photography was wired
  // in for this product (commit 3df3343, "Round 4B Phase 4 Priority 2/3", same day -- Phase 4
  // landed after Phase 3 per this repo's own sequential-phase convention). Confirmed via a real CI
  // run (52580125335) that the old assertion now genuinely fails: the product has 7 real catalogue
  // images today, so the gallery renders a real photo, not the fallback. This was a stale
  // expectation, not a rendering bug -- assert the real photo now, not the placeholder.
  await expect(page.getByText("Image coming soon")).toHaveCount(0);
  await expect(page.getByRole("img", { name: "Custom Canvas Prints" }).first()).toBeVisible();
});
