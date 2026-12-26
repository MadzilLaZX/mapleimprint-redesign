import { test, expect } from "@playwright/test";

// Round 4B Phase 4: canvas-face had zero seeded templates (confirmed via direct code search --
// templates.ts's own comment disclosed this), so there was no multi-photo/collage layout at all.
// Added three real "collage" templates (two/three/four-photo grids) made of paired rectangle
// "slot" placeholders + text labels sharing a name, and taught StudioClient's upload handler to
// fill the selected slot's exact bounds (and remove the placeholder) instead of always auto-
// fitting to the whole print area. The canvas renders to a Konva bitmap, not real DOM, so this
// verifies the real, DOM-visible side effect: applying a collage template adds named layers to
// the Layers panel.

test("canvas print Studio offers a Photo Collage template category with real multi-slot layouts", async ({ page }) => {
  await page.goto("/products/wall-arts/canvas-prints/custom-canvas-prints");
  await page.getByRole("button", { name: /Position Your Photo/ }).click();
  await page.waitForURL(/\/studio\//, { timeout: 15_000 });

  // The Designs panel opens by default for a fresh project with no objects yet.
  await page.getByRole("tab", { name: "Photo Collage", exact: false }).or(page.getByText("Photo Collage", { exact: true })).first().click();
  await page.getByRole("button", { name: "Use Two Photos, Side by Side template" }).click();

  // Below the lg breakpoint, InspectorDock (which contains Layers) is reachable via the mobile
  // "Details" pill (see studio.spec.ts's own precedent). A quote-only product like this one has no
  // price to show there -- this used to mean the pill was omitted entirely once nothing was
  // selected, a real mobile-reachability gap applyTemplate()'s "leave nothing selected" behavior
  // exposed. Fixed by showing the pill without a price whenever the product requiresQuote.
  if ((page.viewportSize()?.width ?? 0) < 1024) {
    await page.getByRole("button", { name: "Details", exact: true }).click();
  }

  // Open the Layers panel and confirm both real placeholder slots were actually added -- not just
  // that the click didn't error.
  await page.getByRole("button", { name: "Layers" }).click();
  await expect(page.getByText("Photo slot 1").first()).toBeVisible();
  await expect(page.getByText("Photo slot 2").first()).toBeVisible();
});
