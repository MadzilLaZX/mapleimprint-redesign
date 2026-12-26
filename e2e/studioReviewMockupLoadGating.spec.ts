import { test, expect, type Route } from "@playwright/test";
import { installStudioMocks } from "./studioMocks";

/**
 * Regression for a real gap found 2026-12-23: ReviewPanel's Approve button was gated only on
 * approveState (the add-to-cart submission itself), never on whether the product photo shown in
 * the review actually finished loading. A customer could approve a design while CanvasStage's own
 * MockupImageLayer was showing "We couldn't load the product photo" -- the exact "misled into
 * approving an incomplete product mockup" failure mode the Studio deep review was asked to check.
 *
 * Fix: CanvasStage now reports mockup load status upward (onMockupStatusChange); ReviewPanel
 * disables Approve and shows a clear message while any visible mockup has genuinely failed to
 * load. "No photo for this location by design" (a placement-preview silhouette) is NOT a failure
 * and must never block approval -- only a real load failure does.
 */

const REAL_FRONT_URL = "https://cdn.ssactivewear.com/Images/Color/115024_f_fm.jpg";
const REAL_BACK_URL = "https://cdn.ssactivewear.com/Images/Color/115024_b_fm.jpg";

async function reachReviewWithArt(page: import("@playwright/test").Page) {
  const projectId = await installStudioMocks(page, {
    sideType: "front",
    productSlug: "allpro-men-s-pro-lock-performance-t-shirt",
    categorySlug: "custom-apparel",
    subcategorySlug: "t-shirts",
    productName: "Men's Pro-Lock Performance T-Shirt",
    colourName: "Carolina Blue",
    mockupImages: { front: REAL_FRONT_URL, back: REAL_BACK_URL },
  });
  await page.goto(`/studio/${projectId}`);
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "Text" }).click();
  await page.getByRole("button", { name: /add heading/i }).click();
  await page.getByLabel("Edit text").press("Enter");
  await page.getByRole("button", { name: "Review", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Review your design" })).toBeVisible({ timeout: 10_000 });
}

test("Review: Approve is disabled and a clear warning shows while the product photo has genuinely failed to load", async ({ page }) => {
  await page.route("https://cdn.ssactivewear.com/**", (route: Route) => route.fulfill({ status: 403, contentType: "text/plain", body: "Forbidden" }));
  await reachReviewWithArt(page);

  await expect(page.getByText("One of your product photos didn't load.")).toBeVisible({ timeout: 15_000 });
  const approveButton = page.getByRole("button", { name: /Approve & add to cart/i });
  await expect(approveButton).toBeDisabled();
});

// A real, minimal, valid 1x1 JPEG -- used for the "unblocked" branch below instead of
// route.continue(). Found this round: route.continue() sends the request to the REAL
// cdn.ssactivewear.com, and that live CDN currently returns a genuine 403 for this exact legacy
// fixture path regardless of this test's own `blocked` flag (confirmed directly: `curl` against
// the real URL returns 403 unconditionally) -- an external dependency drift unrelated to any
// app code, but one that made this test's "recovery" case unwinnable no matter what the app
// does. Fulfilling a real decodable image here instead makes the test hermetic (matches every
// other Studio spec's convention of never depending on a live third-party CDN) and actually
// exercises what it claims to: that the app's own retry/reload path recovers once the network
// condition genuinely clears, not whether this one hardcoded supplier image happens to be live.
const TINY_VALID_JPEG_BASE64 =
  "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAj/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCdABmX/9k=";

test("Review: Approve becomes enabled once the retried photo actually loads", async ({ page }) => {
  let blocked = true;
  await page.route("https://cdn.ssactivewear.com/**", (route: Route) =>
    blocked
      ? route.fulfill({ status: 403, contentType: "text/plain", body: "Forbidden" })
      : route.fulfill({ status: 200, contentType: "image/jpeg", body: Buffer.from(TINY_VALID_JPEG_BASE64, "base64") }),
  );
  await reachReviewWithArt(page);

  await expect(page.getByText("One of your product photos didn't load.")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("button", { name: /Approve & add to cart/i })).toBeDisabled();

  // Recovery path: Review itself is read-only (no Retry button there by design -- the message
  // directs the customer back to Studio). Unblock the network, go back to the editor, retry the
  // photo there, then re-enter Review -- the real path a customer actually has, not a page reload
  // (which would lose the in-progress design's client-side Review/editor UI state entirely).
  blocked = false;
  await page.getByRole("button", { name: "Back to Studio" }).click();

  // The just-added Heading text object is still selected from reachReviewWithArt() -- InspectorDock
  // ("Details") opens on mobile whenever something is selected (InspectorDock.tsx), and deliberately
  // sits above the canvas (CanvasStage.tsx's own MockupImageLayer comment: "a customer closes the
  // panel to reach Retry underneath, exactly like reaching anything else behind an open bottom
  // sheet; that's correct, not a bug"). Mirrors that real step rather than fighting it.
  const closeDetails = page.getByRole("button", { name: "Close details" });
  if (await closeDetails.isVisible().catch(() => false)) await closeDetails.click();

  // Found this round: StudioClient's "edit" view (like "review") is only ever rendered via its own
  // mode-gated branch, so returning "Back to Studio" unmounts and freshly remounts the editor's own
  // CanvasStage too -- its MockupImageLayer gets a brand-new, un-cache-busted attempt immediately,
  // with `blocked` already false by this point. That fresh attempt may already succeed outright
  // (no Retry button ever appears), or it may still show the failed state from before remounting
  // finishes -- either is correct app behavior; only explicitly click Retry if it's actually shown.
  const retryButton = page.getByRole("button", { name: "Retry" });
  if (await retryButton.isVisible({ timeout: 15_000 }).catch(() => false)) {
    await retryButton.click();
  }
  await expect(page.getByText("We couldn't load the product photo.")).toHaveCount(0, { timeout: 15_000 });
  await page.getByRole("button", { name: "Review", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Review your design" })).toBeVisible({ timeout: 10_000 });

  await expect(page.getByText("One of your product photos didn't load.")).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByRole("button", { name: /Approve & add to cart/i })).toBeEnabled();
});

test("Review: a location with NO photo by design (placement preview) never blocks Approve", async ({ page }) => {
  // No route mocking at all here -- mockupImages intentionally omits a URL for this location
  // (installStudioMocks's own type only supports "front"/"mug-wrap"; using "front" with an empty
  // mockupImages map is the same "no per-location photo available" case -- a generic silhouette,
  // not a failure -- without needing broader harness support than this fixture already has).
  const projectId = await installStudioMocks(page, {
    sideType: "front",
    productSlug: "allpro-men-s-pro-lock-performance-t-shirt",
    categorySlug: "custom-apparel",
    subcategorySlug: "t-shirts",
    productName: "Men's Pro-Lock Performance T-Shirt",
    colourName: "Carolina Blue",
    mockupImages: {},
  });
  await page.goto(`/studio/${projectId}`);
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "Text" }).click();
  await page.getByRole("button", { name: /add heading/i }).click();
  await page.getByLabel("Edit text").press("Enter");
  await page.getByRole("button", { name: "Review", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Review your design" })).toBeVisible({ timeout: 10_000 });

  await expect(page.getByText("One of your product photos didn't load.")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Approve & add to cart/i })).toBeEnabled();
});
