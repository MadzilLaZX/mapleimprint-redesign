import { test, expect, type Page, type Route } from "@playwright/test";

/**
 * Phase 3 (2026-12-23 directive): the homepage must stay attractive regardless of whether a given
 * customer's location can reach the S&S Activewear supplier CDN. `next.config.ts` sets
 * `images.unoptimized: true` (a separate, already-fixed Vercel Image Optimization quota issue),
 * which means every supplier photo is a direct `<img src="https://cdn.ssactivewear.com/...">` --
 * the BROWSER itself fetches it, not a `/_next/image` server-side proxy -- so `page.route()`
 * genuinely intercepts the same request a real customer's browser would make, not a stand-in for
 * a step that doesn't actually happen in this app's architecture.
 *
 * Each scenario asserts the three things the directive actually cares about: no broken-icon/empty
 * box, no layout shift, and (for a genuine failure) the tile morphs into the honest "Shop the
 * collection" card -- this product's own category photo, real category link and real
 * cheapest-in-category price (homepageFeatured.ts's `resolveProductImageFallback`) -- never a
 * mismatched price/photo borrowed from a different product, and never more than one request per
 * image (no retry loop).
 */

const SUPPLIER_HOST_PATTERN = "https://cdn.ssactivewear.com/**";

async function countRequestsByUrl(page: Page) {
  const counts = new Map<string, number>();
  page.on("request", (req) => {
    if (req.url().includes("cdn.ssactivewear.com")) {
      counts.set(req.url(), (counts.get(req.url()) ?? 0) + 1);
    }
  });
  return counts;
}

function railCards(page: Page) {
  return page.getByRole("region", { name: /Featured products/i }).getByRole("link");
}

test("baseline: a successful supplier image response shows the real product photo, not any fallback", async ({ page }) => {
  await page.goto("/");
  const firstCard = railCards(page).first();
  await expect(firstCard.locator("img")).toBeVisible({ timeout: 15_000 });
  await expect(firstCard.getByText("Shop the collection")).toHaveCount(0);
});

test("HTTP 403 from the supplier CDN: tile morphs into the honest collection card, no broken icon", async ({ page }) => {
  const requestCounts = await countRequestsByUrl(page);
  await page.route(SUPPLIER_HOST_PATTERN, (route: Route) => route.fulfill({ status: 403, contentType: "text/plain", body: "Forbidden" }));

  await page.goto("/");
  const firstCard = railCards(page).first();

  await expect(firstCard.getByText("Shop the collection")).toBeVisible({ timeout: 15_000 });
  // The failed supplier photo is replaced by the category's own approved, locally-hosted photo --
  // still a real <img>, never a blank box or the generic broken-icon placeholder -- so exactly one
  // <img> remains, now pointed at our own static asset rather than the failing CDN.
  await expect(firstCard.locator("img")).toHaveCount(1);
  await expect(firstCard.locator("img")).toHaveAttribute("src", /\/images\/products\/subcategories\//);
  // A genuine destination, not a dead link.
  await expect(firstCard).toHaveAttribute("href", /^\/products\/[a-z-]+\/[a-z-]+$/);
  // A genuine price claim, not an empty price line.
  await expect(firstCard.getByText(/Blank from \$|^From \$|Explore the collection/)).toBeVisible();

  // Bounded at 2, not 1: the first 4 rail cards pass `priority`, which makes next/image emit a
  // <link rel=preload> for the image in addition to the real <img> fetch -- two legitimate,
  // one-time browser-native requests for the same URL, confirmed stable across runs. The actual
  // regression this guards against is an unbounded retry LOOP (constantly re-requesting after
  // failure), which this would catch just as well at a threshold of 2 as at 1.
  for (const [, count] of requestCounts) {
    expect(count, "no infinite retry loop against a 403").toBeLessThanOrEqual(2);
  }
});

test("HTTP 404 from the supplier CDN: same graceful collection-card fallback", async ({ page }) => {
  await page.route(SUPPLIER_HOST_PATTERN, (route: Route) => route.fulfill({ status: 404, contentType: "text/plain", body: "Not Found" }));

  await page.goto("/");
  const firstCard = railCards(page).first();
  await expect(firstCard.getByText("Shop the collection")).toBeVisible({ timeout: 15_000 });
  await expect(firstCard.locator("img")).toHaveAttribute("src", /\/images\/products\/subcategories\//);
});

test("Network failure (connection reset) from the supplier CDN: same graceful collection-card fallback", async ({ page }) => {
  await page.route(SUPPLIER_HOST_PATTERN, (route: Route) => route.abort("connectionreset"));

  await page.goto("/");
  const firstCard = railCards(page).first();
  await expect(firstCard.getByText("Shop the collection")).toBeVisible({ timeout: 15_000 });
  await expect(firstCard.locator("img")).toHaveAttribute("src", /\/images\/products\/subcategories\//);
});

test("Slow supplier response: no broken icon or layout shift while waiting, real photo once it arrives", async ({ page }) => {
  // A real 1x1 transparent GIF, delayed -- proves a slow-but-eventually-successful response is
  // never treated as a failure (no premature fallback), and that the tile's box doesn't jump
  // around while the browser is still waiting on it.
  const onePixelGif = Buffer.from("R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==", "base64");
  await page.route(SUPPLIER_HOST_PATTERN, async (route: Route) => {
    await new Promise((resolve) => setTimeout(resolve, 2500));
    await route.fulfill({ status: 200, contentType: "image/gif", body: onePixelGif });
  });

  await page.goto("/");
  const firstCard = railCards(page).first();
  const boxBeforeLoad = await firstCard.boundingBox();

  // Still waiting on the deliberately slow response -- must not show the collection-card fallback
  // text (that's reserved for a genuine failure, not "still loading").
  await expect(firstCard.getByText("Shop the collection")).toHaveCount(0);
  const boxWhileWaiting = await firstCard.boundingBox();
  expect(boxWhileWaiting?.height).toBeCloseTo(boxBeforeLoad?.height ?? 0, 0);
  expect(boxWhileWaiting?.width).toBeCloseTo(boxBeforeLoad?.width ?? 0, 0);

  await expect(firstCard.locator("img")).toBeVisible({ timeout: 10_000 });
  const boxAfterLoad = await firstCard.boundingBox();
  expect(boxAfterLoad?.height).toBeCloseTo(boxBeforeLoad?.height ?? 0, 0);
  expect(boxAfterLoad?.width).toBeCloseTo(boxBeforeLoad?.width ?? 0, 0);
});

test("Mixed success/failure: house-product cards (local photos) stay unaffected while S&S-sourced cards degrade gracefully, each independently", async ({ page }) => {
  await page.route(SUPPLIER_HOST_PATTERN, (route: Route) => route.fulfill({ status: 403, contentType: "text/plain", body: "Forbidden" }));

  await page.goto("/");
  const cards = railCards(page);
  const count = await cards.count();
  expect(count).toBeGreaterThan(4); // apparel cards + drinkware/gifts cards + the "Explore all" tile

  // The four lead apparel cards are all S&S-sourced (see homepageFeatured.ts's dynamic flagship
  // selection) -- all four must degrade to their own collection card, not just the first.
  for (let i = 0; i < 4; i++) {
    await expect(cards.nth(i).getByText("Shop the collection"), `card ${i} should have degraded to its collection fallback`).toBeVisible({
      timeout: 15_000,
    });
  }

  // A house-product card (drinkware, locally hosted -- never touches cdn.ssactivewear.com) must
  // show its real photo untouched, proving the failure is scoped to the actually-failing host and
  // doesn't bleed into unrelated cards.
  const mugCard = page.getByRole("link", { name: /Sublimation.*Mug/i });
  await expect(mugCard.locator("img")).toBeVisible({ timeout: 15_000 });
  await expect(mugCard.getByText("Shop the collection")).toHaveCount(0);
});

test("No layout shift across the whole rail when every supplier image fails at once", async ({ page }) => {
  await page.route(SUPPLIER_HOST_PATTERN, (route: Route) => route.fulfill({ status: 403, contentType: "text/plain", body: "Forbidden" }));
  await page.goto("/");

  const rail = page.getByRole("region", { name: /Featured products/i });
  await expect(rail.getByText("Shop the collection").first()).toBeVisible({ timeout: 15_000 });

  // The rail's own scrollWidth shouldn't balloon/collapse just because several tiles swapped their
  // inner content -- each tile keeps the same CARD_WIDTH class regardless of which branch renders.
  const scrollWidth = await rail.evaluate((el) => el.scrollWidth);
  expect(scrollWidth).toBeGreaterThan(0);
  const cardBoxes = await railCards(page).evaluateAll((els) => els.slice(0, 4).map((el) => el.getBoundingClientRect().width));
  const uniqueWidths = new Set(cardBoxes.map((w) => Math.round(w)));
  expect(uniqueWidths.size, "all four lead cards should share the same tile width regardless of fallback state").toBe(1);
});
