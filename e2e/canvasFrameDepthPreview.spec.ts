import { test, expect } from "@playwright/test";

// Round 4B Phase 4/5, priorities 5/6 (interactive frame and depth visualization, realistic angled
// canvas previews): Flat3DPreview already rendered every canvas project in 3D (confirmed and
// corrected in this round's own earlier audit mistake -- see docs/round4b-acceptance-requirements.md),
// but the 3D mesh never reflected the customer's own real, already-disclosed frame/depth choice
// (CanvasPrintConfigurator.tsx's size/depth/frame pickers, from wallArtsCatalog.ts's own
// canvasPrintOptions -- never invented). parseCanvasFrameAndDepth() now parses that real choice
// back out of the project's colourName label and feeds it into the 3D mesh's frame border, real
// proportional depth, and an honest "illustrative, not a real photo" wall backdrop + caption --
// gated so only a framed canvas print is affected, never any other product.

test("canvas print 3D preview reflects the customer's real frame choice with an honest illustrative-preview caption", async ({ page }) => {
  await page.goto("/products/wall-arts/canvas-prints/custom-canvas-prints");
  // Default frame option is "Unframed" (frames[0]) -- pick a real framed finish before starting
  // the design, same as a customer who wants a framed canvas would.
  await page.getByRole("button", { name: "Black Frame", exact: true }).click();

  await page.getByRole("button", { name: /Position Your Photo/ }).click();
  await page.waitForURL(/\/studio\//, { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });

  // A fresh project with no objects yet opens the Designs panel by default (see
  // canvasCollageTemplates.spec.ts); on mobile its bottom sheet overlaps the floating 2D/3D
  // toggle underneath it -- close it first, same precedent as studio.spec.ts's InspectorDock.
  if ((page.viewportSize()?.width ?? 0) < 1024) {
    await page.getByRole("button", { name: "Close panel" }).click();
  }
  await page.getByRole("button", { name: "3D", exact: true }).click();

  await expect(page.getByText("Illustrative preview — not an actual photo of your space")).toBeVisible({
    timeout: 10_000,
  });
});

test("canvas print 3D preview stays the plain generic mesh (no room caption) when Unframed is kept", async ({ page }) => {
  await page.goto("/products/wall-arts/canvas-prints/custom-canvas-prints");
  // Leave the default "Unframed" selection untouched.
  await page.getByRole("button", { name: /Position Your Photo/ }).click();
  await page.waitForURL(/\/studio\//, { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });

  if ((page.viewportSize()?.width ?? 0) < 1024) {
    await page.getByRole("button", { name: "Close panel" }).click();
  }
  await page.getByRole("button", { name: "3D", exact: true }).click();

  await expect(page.getByText("Illustrative preview — not an actual photo of your space")).toHaveCount(0);
});
