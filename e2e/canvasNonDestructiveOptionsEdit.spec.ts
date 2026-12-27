import { test, expect } from "@playwright/test";

// Round 4B Phase 4, priority 8 (non-destructive configuration changes): before this, changing a
// canvas print's depth or frame meant abandoning the Studio session and starting an entirely new
// one from the product page, which did NOT carry the customer's existing artwork forward. Depth
// and frame are purely cosmetic labels with zero effect on the print area's real dimensions
// (unlike size, deliberately kept out of scope -- see CanvasOptionsEditor's own comment), so
// CanvasOptionsEditor only ever PATCHes `colourName`, never touching the design's objects.

test("changing canvas frame/depth mid-session updates the label without losing existing artwork", async ({ page }) => {
  await page.goto("/products/wall-arts/canvas-prints/custom-canvas-prints");
  // Default depth/frame are depths[0]/frames[0] ("0.75\" Slim Depth" / "Unframed") -- leave them
  // alone here so the test can prove a real, visible change after editing in Studio.
  await page.getByRole("button", { name: /Position Your Photo/ }).click();
  await page.waitForURL(/\/studio\//, { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });

  // Add a real text object first, to prove it survives the depth/frame change untouched. Waits
  // for the real sides-autosave PATCH to land (same reasoning as
  // canvasCollagePersistenceAndQuote.spec.ts: Playwright's reload() later bypasses the real
  // `beforeunload` guard a real browser would hold a real customer on, so the test itself must
  // wait for the debounced autosave instead).
  const sidesAutosave = page.waitForResponse((res) => res.url().includes("/api/studio/") && res.request().method() === "PATCH");
  await page.getByRole("button", { name: "Text" }).click();
  await page.getByRole("button", { name: /add heading/i }).click();
  await page.getByLabel("Edit text").press("Enter");
  await sidesAutosave;

  await expect(page.getByText(`0.75" Slim Depth`)).toBeVisible();
  await expect(page.getByText("Unframed")).toBeVisible();

  await page.getByRole("button", { name: "Edit canvas depth and frame" }).click();
  await expect(page.getByRole("dialog", { name: "Edit canvas depth and frame" })).toBeVisible();
  await page.getByRole("button", { name: `1.5" Gallery Depth`, exact: true }).click();
  await page.getByRole("button", { name: "Black Frame", exact: true }).click();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("dialog", { name: "Edit canvas depth and frame" })).toHaveCount(0);

  // The label updated for real (not just closed the dialog) -- survives a reload too, proving it
  // actually persisted server-side rather than only in local React state.
  await expect(page.getByText(`1.5" Gallery Depth`)).toBeVisible();
  await expect(page.getByText("Black Frame")).toBeVisible();

  await page.reload();
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });
  // A fresh reload starts with nothing selected, so both TopBar and Inspector's "nothing selected"
  // fallback panel show colourName on desktop (the Inspector sidebar is always visible there,
  // unlike its mobile bottom-sheet form) -- .first() is correct here, not a workaround for a bug.
  await expect(page.getByText(`1.5" Gallery Depth`).first()).toBeVisible();
  await expect(page.getByText("Black Frame").first()).toBeVisible();

  // The existing text object was never touched by the config change.
  const isMobile = (page.viewportSize()?.width ?? 0) < 1024;
  if (isMobile) {
    await page.getByRole("button", { name: /Details/ }).click();
  }
  await page.getByRole("button", { name: "Layers" }).click();
  await expect(page.getByRole("button", { name: "Heading", exact: true })).toBeVisible();
});
