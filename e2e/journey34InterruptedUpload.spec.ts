import { test, expect } from "@playwright/test";
import { installStudioMocks } from "./studioMocks";
import { SYNTHETIC_TEST_IMAGE } from "./helpers";

/** Round 5C journey 34: "recover from an interrupted artwork upload" -- saveUpload.test.ts (Phase
 *  7) already covers the server-side upload path's own error handling at the unit level, but no
 *  e2e test drove an interrupted upload through the real Studio UI (confirmed by a real search
 *  across every e2e spec file: zero hits for a failing-upload scenario). This test proves
 *  StudioClient.tsx's real handleUploadFile() try/catch/finally: a failed upload shows a real,
 *  readable error (never a silent failure or a stuck spinner), the uploader stays usable, and
 *  immediately retrying with the SAME file succeeds -- genuine recovery, not just a graceful
 *  failure message with no way forward. */

test("JOURNEY 34 -- an interrupted artwork upload shows a real error and recovers on retry", async ({ page }) => {
  await installStudioMocks(page, {
    sideType: "front",
    productSlug: "allpro-men-s-pro-lock-performance-t-shirt",
    categorySlug: "custom-apparel",
    subcategorySlug: "t-shirts",
    productName: "Men's Pro-Lock Performance T-Shirt",
  });

  // Layered on top of installStudioMocks's own "**/api/studio/upload" success mock (most recently
  // registered route runs first) -- fails the FIRST upload attempt only, so the second (retry)
  // falls through via route.fallback() to the real success mock beneath, matching a genuine
  // "the connection hiccuped once, then recovered" scenario rather than a permanently broken one.
  let uploadAttempt = 0;
  await page.route("**/api/studio/upload", async (route) => {
    uploadAttempt += 1;
    if (uploadAttempt > 1) return route.fallback();
    await route.fulfill({ status: 500, json: { error: "Upload interrupted. Please try again." } });
  });

  await page.goto("/products/custom-apparel/t-shirts/allpro-men-s-pro-lock-performance-t-shirt");
  await page.getByRole("button", { name: /^Increase .* quantity$/ }).first().click();
  await page.getByRole("button", { name: "Customize This Product" }).click();
  await page.waitForURL(/\/studio\//);
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });

  // --- First attempt: the mocked failure ---
  // uploadError renders in two real places at once (the Uploads panel's own inline message, and
  // a toast over the canvas) -- both legitimate simultaneous surfaces, not a bug, so .first() avoids
  // a strict-mode violation without hiding either.
  const errorText = page.getByText("Upload interrupted. Please try again.").first();
  await page.getByRole("button", { name: "Uploads" }).click();
  await page.locator('input[type="file"]').first().setInputFiles(SYNTHETIC_TEST_IMAGE);
  await expect(errorText).toBeVisible({ timeout: 10_000 });
  // Never a stuck "Fill print area" control from a half-applied upload -- confirms the failed
  // attempt genuinely added nothing, not a partially-broken object.
  await expect(page.getByRole("button", { name: "Fill print area" })).not.toBeVisible();

  // --- Retry with the SAME file: real recovery, not a dead end ---
  await page.locator('input[type="file"]').first().setInputFiles(SYNTHETIC_TEST_IMAGE);
  await expect(page.getByRole("button", { name: "Fill print area" })).toBeVisible({ timeout: 10_000 });
  // The stale error from the first attempt must not linger once the retry succeeds.
  await expect(errorText).not.toBeVisible();
});
