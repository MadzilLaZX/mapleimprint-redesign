import { test, expect } from "@playwright/test";
import { installQuoteMocks } from "./quoteMocks";
import { completeQuoteWizard } from "./helpers";

// Round 4B Phase 4, priorities 9/10 (complete design persistence; design-to-quote artwork
// handoff), specifically re-verified for THIS round's new canvas collage feature (the generic
// DesignProjectRecord persistence/quote-handoff mechanism is already proven for other product
// types elsewhere -- this confirms it also holds for a multi-slot collage layout with unfilled
// placeholder slots, not just a single-photo design).

test("a multi-slot collage layout survives a reload and still reaches the real quote wizard", async ({ page }) => {
  await installQuoteMocks(page);

  await page.goto("/products/wall-arts/canvas-prints/custom-canvas-prints");
  await page.getByRole("button", { name: /Position Your Photo/ }).click();
  await page.waitForURL(/\/studio\//, { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });

  await page.getByRole("tab", { name: "Photo Collage", exact: false }).or(page.getByText("Photo Collage", { exact: true })).first().click();

  // --- Persistence setup: the real DesignProjectRecord autosave debounces (AUTOSAVE_DELAY_MS =
  // 900ms) and relies on a real `beforeunload` guard to protect a premature reload -- but
  // Playwright's reload() bypasses that native dialog entirely, so the test must itself wait for
  // the real autosave PATCH to land before reloading, the same way a real user's browser would
  // hold them on the page until it's safe. Set up the wait BEFORE the triggering click so it can't
  // miss a response that resolves quickly.
  const autosavePatch = page.waitForResponse((res) => res.url().includes("/api/studio/") && res.request().method() === "PATCH");
  await page.getByRole("button", { name: "Use Three Photos, Equal Columns template" }).click();

  const isMobile = (page.viewportSize()?.width ?? 0) < 1024;
  if (isMobile) {
    await page.getByRole("button", { name: "Details", exact: true }).click();
  }
  await page.getByRole("button", { name: "Layers" }).click();
  await expect(page.getByText("Photo slot 1").first()).toBeVisible();
  await expect(page.getByText("Photo slot 2").first()).toBeVisible();
  await expect(page.getByText("Photo slot 3").first()).toBeVisible();

  await autosavePatch;
  await page.reload();
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });
  if (isMobile) {
    await page.getByRole("button", { name: /Details/ }).click();
  }
  await page.getByRole("button", { name: "Layers" }).click();
  await expect(page.getByText("Photo slot 1").first()).toBeVisible();
  await expect(page.getByText("Photo slot 2").first()).toBeVisible();
  await expect(page.getByText("Photo slot 3").first()).toBeVisible();
  if (isMobile) {
    await page.getByRole("button", { name: "Close details" }).click();
  }

  // --- Design-to-quote handoff: Approve routes straight to the real quote wizard, same as the
  // single-photo canvas journey already proves (studioCanvasPrintJourney.spec.ts), now confirmed
  // for a reloaded, still-unfilled collage layout too. ---
  await page.getByRole("button", { name: "Review", exact: true }).click();
  await page.getByRole("button", { name: "Approve & Request a Quote" }).click();
  await expect(page).toHaveURL(/\/contact\?type=quote/, { timeout: 10_000 });

  await completeQuoteWizard(page, { projectType: "Custom apparel", expectPrefilledDescription: true });
});
