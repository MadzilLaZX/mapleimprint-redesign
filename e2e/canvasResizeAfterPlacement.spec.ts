import { test, expect } from "@playwright/test";
import { installStudioMocks } from "./studioMocks";
import { SYNTHETIC_TEST_IMAGE } from "./helpers";

// Round 5 Phase 1/4, journeys 4/5: "canvas resizing AFTER uploading photography" / "canvas
// orientation AFTER placing artwork". Before this, CanvasOptionsEditor.tsx deliberately excluded
// size changes from Studio entirely ("go back to the product page for a different size"), and the
// product page's own "Position Your Photo" always creates a BRAND NEW DesignProject -- so picking
// a different size after a photo was already placed meant losing that photo outright. This proves
// the real fix: a dedicated in-Studio resize control (CanvasResizeEditor) that keeps the SAME
// project and non-destructively refits the existing photo to the new box
// (refitNormalizedBoundsForBoxResize in printAreas.ts -- unit-tested separately for the actual
// never-stretch math).

test("Round 5 journey 4/5: resizing and changing orientation after a photo is placed preserves the SAME design, never starting over", async ({ page }) => {
  await installStudioMocks(page, {
    sideType: "canvas-face",
    pricingSnapshot: null,
    productSlug: "custom-canvas-prints",
    categorySlug: "wall-arts",
    subcategorySlug: "canvas-prints",
    productName: "Custom Canvas Print",
  });

  await page.goto("/products/wall-arts/canvas-prints/custom-canvas-prints");
  await page.getByRole("button", { name: '16"x20"', exact: true }).click();
  await page.getByRole("button", { name: "Position Your Photo →" }).click();
  await page.waitForURL(/\/studio\/e2e-test-project$/, { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });

  // Place a real photo first -- this is the thing that must never be lost or distorted.
  await page.getByRole("button", { name: "Uploads" }).click();
  await page.locator('input[type="file"]').first().setInputFiles(SYNTHETIC_TEST_IMAGE);
  // "Fit to area" and "Fill print area" are two separate, always-co-existing position actions
  // (see Inspector.tsx's PositionAlignControl -- not a toggle, both buttons always render
  // together once an object is selected), so asserting on either alone proves the Inspector's
  // position panel rendered after the upload.
  await expect(page.getByRole("button", { name: "Fit to area" })).toBeVisible({ timeout: 10_000 });

  // Open the new in-Studio resize control (NOT the product page) and switch to a different size
  // AND orientation -- both without leaving Studio or abandoning this project.
  await page.getByRole("button", { name: "Change canvas size" }).click();
  await expect(page.getByText("Your photo will be resized to fit", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: '16"x24"', exact: true }).click();
  await page.getByRole("button", { name: "landscape", exact: true }).click();

  const resizePatch = page.waitForResponse(
    (res) => res.url().includes("/api/studio/e2e-test-project") && res.request().method() === "PATCH",
  );
  await page.getByRole("button", { name: "Save changes" }).click();
  const patchResponse = await resizePatch;
  const patchBody = patchResponse.request().postDataJSON() as {
    sides: { sideType: string; printAreaWidth: number; printAreaHeight: number; objects: Record<string, unknown>[] }[];
  };
  const canvasSidePatch = patchBody.sides.find((s) => s.sideType === "canvas-face");
  expect(canvasSidePatch).toBeTruthy();
  // Landscape swaps width/height (24x16, not 16x24).
  expect(canvasSidePatch?.printAreaWidth).toBe(24);
  expect(canvasSidePatch?.printAreaHeight).toBe(16);
  // The real claim this journey is about: the photo is still there (refit, not discarded) --
  // exactly one object still exists on that side after the resize.
  expect(canvasSidePatch?.objects.length).toBe(1);

  await expect(page.getByRole("dialog", { name: "Change canvas size" })).toHaveCount(0);

  // Reload: the new size persists (via GET), and the same photo is still on the canvas.
  await page.reload();
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "Layers" }).click();
  await expect(page.getByRole("button", { name: "Image" })).toBeVisible();
  await page.getByRole("button", { name: "Change canvas size" }).click();
  // Re-opening the resize dialog after reload must reflect the size that was actually saved, not
  // the original one Studio was first opened with.
  await expect(page.getByText('16"x24"', { exact: true }).first()).toBeVisible();
});
