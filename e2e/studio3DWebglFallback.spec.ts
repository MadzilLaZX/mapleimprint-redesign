import { test, expect } from "@playwright/test";

// Round 4B Phase 4/5, Priority 1: a real crash was reported on a WebGL-unavailable browser --
// @react-three/fiber's <Canvas> throws synchronously when THREE.WebGLRenderer can't create a
// context ("THREE.WebGLRenderer: Error creating WebGL context."), and with nothing local to catch
// it, that error bubbled all the way to Next's own global error overlay and killed the whole
// Studio session. Studio3DViewport now wraps every 3D preview mount (StudioClient, PreviewMode,
// ReviewPanel) in a capability probe + error boundary that falls back to the already-fully-
// functional 2D editor instead, preserving all design state and editing tools. Disabling WebGL at
// the browser level (same technique the ChatGPT-supplied package's own offline.test.cjs/
// boundary.test.cjs use) reproduces the original failure condition for real, rather than mocking it.
test.use({ launchOptions: { args: ["--disable-webgl", "--disable-webgl2", "--disable-gpu"] } });

test("Studio never crashes when WebGL is unavailable -- falls back to 2D with artwork and editing intact", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));

  await page.goto("/products/wall-arts/canvas-prints/custom-canvas-prints");
  await page.getByRole("button", { name: /Position Your Photo/ }).click();
  await page.waitForURL(/\/studio\//, { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });

  if ((page.viewportSize()?.width ?? 0) < 1024) {
    await page.getByRole("button", { name: "Close panel" }).click();
  }

  // Add a real piece of artwork before ever touching 3D, so a lost/never-preserved design would be
  // detectable afterward.
  await page.getByRole("button", { name: "Text" }).click();
  await page.getByRole("button", { name: /add heading/i }).click();
  await page.getByLabel("Edit text").press("Enter");
  await expect(page.getByRole("button", { name: "Layers" })).toBeVisible();

  // Adding text selects it, which opens InspectorDock's "Details" bottom sheet on mobile (same
  // bottom-sheet overlap precedent as canvasFrameDepthPreview.spec.ts) -- close it before reaching
  // for the floating 2D/3D toggle underneath.
  if ((page.viewportSize()?.width ?? 0) < 1024) {
    await page.getByRole("button", { name: "Close details" }).click();
  }
  await page.getByRole("button", { name: "3D", exact: true }).click();

  // The real failure mode: Next's global error overlay ("This page couldn't load") replacing the
  // whole app. Confirm the Studio shell is still there, not a crash screen.
  await expect(page.getByText("This page couldn't load")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible();

  // Automatically lands back in 2D (not stuck on a dead 3D panel) and disables the 3D toggle so the
  // customer isn't invited to retry the same failure.
  await expect(page.getByRole("button", { name: "2D", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "3D", exact: true })).toBeDisabled();

  // The artwork added before the failure is still there, and the editor is still fully usable.
  // On mobile, the "Heading" object is still selected (shown live on the 2D canvas, see the
  // selection handles), so the dock opens via its "Details" pill rather than a bottom-nav "Layers"
  // tab (that tab only appears once nothing is selected -- see canvasNonDestructiveOptionsEdit.spec.ts).
  if ((page.viewportSize()?.width ?? 0) < 1024) {
    await page.getByRole("button", { name: "Details" }).click();
  }
  await page.getByRole("button", { name: "Layers" }).click();
  await expect(page.getByRole("button", { name: "Heading", exact: true })).toBeVisible();

  // The WebGL failure itself is expected and already handled -- but nothing else should have thrown
  // an uncaught error to the page.
  const unexpected = pageErrors.filter((m) => !/webgl/i.test(m));
  expect(unexpected).toEqual([]);
});
