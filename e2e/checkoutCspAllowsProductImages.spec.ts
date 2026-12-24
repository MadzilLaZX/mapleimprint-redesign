import { test, expect } from "@playwright/test";

/** Round 3, Phase 4: regression test for a real bug found via a live dev-server + browser console
 *  check (not assumed) while reviewing the checkout page's visual polish. next.config.ts's
 *  SQUARE_CSP (scoped to /checkout only, added for Square's Web Payments SDK) had no `img-src`
 *  directive, so `default-src 'self'` silently blocked every Order Summary product thumbnail —
 *  both supplier CDN hosts (cdn.ssactivewear.com, media.sanmarcanada.com) are hotlinked directly,
 *  never proxied through same-origin /_next/image (images.unoptimized is set). Every checkout
 *  thumbnail rendered the "Image coming soon" fallback, on this page only -- nowhere else on the
 *  site, since this CSP is deliberately scoped to /checkout. Fixed by adding an explicit img-src
 *  allowing 'self' plus both hosts. This test checks the response header directly rather than the
 *  rendered image, since the real supplier CDN is unreachable from some CI/sandboxed network
 *  environments (a separate, pre-existing, already-documented issue -- see
 *  productImageFallback.ts's own header comment) and would make a real-image-load assertion
 *  environment-flaky for a reason unrelated to this fix. */

test("checkout's Content-Security-Policy allows product images from both supplier CDN hosts", async ({ page }) => {
  const response = await page.goto("/checkout");
  const csp = response?.headers()["content-security-policy"] ?? "";
  expect(csp).toContain("img-src");
  expect(csp).toContain("https://cdn.ssactivewear.com");
  expect(csp).toContain("https://media.sanmarcanada.com");
});
