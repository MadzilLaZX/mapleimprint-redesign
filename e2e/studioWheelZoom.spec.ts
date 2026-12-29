import { test, expect } from "@playwright/test";
import { installStudioMocks } from "./studioMocks";

/**
 * Round 5B Section 04-A: real-browser verification of CanvasStage's new mouse-wheel zoom.
 * Desktop-only (Ctrl/Cmd+wheel is a trackpad/mouse gesture, not something a touch project should
 * also exercise -- studioTouchGestures.spec.ts already covers the Mobile Chrome pinch-zoom path).
 * Network layer mocked via installStudioMocks() (no SUPABASE_SERVICE_ROLE_KEY in this sandbox).
 */
test.describe("Studio canvas: mouse-wheel zoom (Desktop Chrome)", () => {
  test.skip(({ isMobile }) => isMobile, "wheel-zoom is a desktop/trackpad gesture; touch has its own pinch-zoom coverage");

  async function openStudio(page: import("@playwright/test").Page) {
    const projectId = await installStudioMocks(page, {
      sideType: "front",
      productSlug: "allpro-men-s-pro-lock-performance-t-shirt",
      categorySlug: "custom-apparel",
      subcategorySlug: "t-shirts",
      productName: "Men's Pro-Lock Performance T-Shirt",
    });
    await page.goto(`/studio/${projectId}`);
    await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });
  }

  test("Ctrl+wheel zooms the canvas in and out, clamped to the same range as the +/- buttons", async ({ page }) => {
    await openStudio(page);
    const zoomReadout = page.getByTitle("Reset to fit");
    await expect(zoomReadout).toHaveText("100%");

    const canvasBox = await page.locator("canvas").first().boundingBox();
    if (!canvasBox) throw new Error("canvas not found");
    await page.mouse.move(canvasBox.x + canvasBox.width / 2, canvasBox.y + canvasBox.height / 2);

    // Negative deltaY (wheel "up"/pinch-out) must zoom IN -- matches the trackpad convention the
    // browser already uses for Ctrl+wheel page zoom, which this handler takes over from.
    await page.keyboard.down("Control");
    await page.mouse.wheel(0, -400);
    await page.keyboard.up("Control");
    await expect(async () => {
      const zoom = Number((await zoomReadout.textContent())?.replace("%", ""));
      expect(zoom).toBeGreaterThan(100);
    }).toPass({ timeout: 5_000 });

    // Positive deltaY (wheel "down"/pinch-in) must zoom back OUT.
    await page.keyboard.down("Control");
    await page.mouse.wheel(0, 2000);
    await page.keyboard.up("Control");
    await expect(async () => {
      const zoom = Number((await zoomReadout.textContent())?.replace("%", ""));
      expect(zoom).toBeGreaterThanOrEqual(50); // MIN_ZOOM
      expect(zoom).toBeLessThan(100);
    }).toPass({ timeout: 5_000 });
  });

  test("a plain wheel (no Ctrl) never changes zoom -- it must stay available for the existing scroll-to-pan behavior", async ({ page }) => {
    await openStudio(page);
    const zoomReadout = page.getByTitle("Reset to fit");
    await expect(zoomReadout).toHaveText("100%");

    const canvasBox = await page.locator("canvas").first().boundingBox();
    if (!canvasBox) throw new Error("canvas not found");
    await page.mouse.move(canvasBox.x + canvasBox.width / 2, canvasBox.y + canvasBox.height / 2);

    await page.mouse.wheel(0, -400);
    await page.waitForTimeout(200);
    await expect(zoomReadout).toHaveText("100%");
  });
});
