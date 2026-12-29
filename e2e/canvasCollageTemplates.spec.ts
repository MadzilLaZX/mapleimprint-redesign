import { test, expect } from "@playwright/test";
import { installStudioMocks } from "./studioMocks";
import { SYNTHETIC_TEST_IMAGE } from "./helpers";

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

test("Round 5 journey 9: uploading a real photo into a selected collage slot replaces that placeholder with the actual image, leaving the other slot untouched", async ({ page }) => {
  // The real feature (StudioClient.tsx's handleUploadFile -- "fillingSlot" branch) was built in
  // Round 4B Phase 4, but no existing e2e spec ever drove a REAL upload into a slot -- both prior
  // collage specs only proved the empty placeholders exist/persist. This closes that gap: the
  // real upload route needs SUPABASE_SERVICE_ROLE_KEY (createAdminClient in
  // src/app/api/studio/upload/route.ts), which this CI environment deliberately doesn't have, so
  // the upload network call is mocked (studioMocks.ts) while every click/selection below drives
  // the real, unmocked React/Konva Studio UI.
  await installStudioMocks(page, {
    sideType: "canvas-face",
    pricingSnapshot: null,
    productSlug: "custom-canvas-prints",
    categorySlug: "wall-arts",
    subcategorySlug: "canvas-prints",
    productName: "Custom Canvas Print",
  });

  await page.goto("/products/wall-arts/canvas-prints/custom-canvas-prints");
  await page.getByRole("button", { name: /Position Your Photo/ }).click();
  await page.waitForURL(/\/studio\//, { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });

  await page.getByRole("tab", { name: "Photo Collage", exact: false }).or(page.getByText("Photo Collage", { exact: true })).first().click();
  await page.getByRole("button", { name: "Use Two Photos, Side by Side template" }).click();

  if ((page.viewportSize()?.width ?? 0) < 1024) {
    await page.getByRole("button", { name: "Details", exact: true }).click();
  }
  await page.getByRole("button", { name: "Layers" }).click();
  await expect(page.getByText("Photo slot 1").first()).toBeVisible();
  await expect(page.getByText("Photo slot 2").first()).toBeVisible();

  // Select slot 1's own layer (the real select button, not just a visible label) so
  // handleUploadFile's "fillingSlot" branch fires for THIS slot specifically. exact: true is
  // load-bearing, not cosmetic (Round 5B Section 04-B): the Layers panel also has a "Photo slot 1
  // label" row for the paired text placeholder (see templates.ts photoSlot()'s comment), and
  // Playwright's getByRole name matching is substring-by-default, so an unqualified "Photo slot 1"
  // would match that row too and throw a strict-mode violation on click.
  await page.getByRole("button", { name: "Photo slot 1", exact: true }).click();
  await page.locator('input[type="file"]').first().setInputFiles(SYNTHETIC_TEST_IMAGE);

  // The real claim this journey is about: slot 1's placeholder is GONE, replaced by a genuine
  // image layer -- not left as an empty box -- while slot 2 (never selected) is untouched.
  await expect(page.getByText("Photo slot 1")).toHaveCount(0, { timeout: 10_000 });
  await expect(page.getByText("Photo slot 2").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Image" })).toBeVisible();
});
