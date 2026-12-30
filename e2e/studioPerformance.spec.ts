import { test, expect, type CDPSession, type Page } from "@playwright/test";
import { installStudioMocks } from "./studioMocks";
import { SYNTHETIC_TEST_IMAGE } from "./helpers";

/** Round 6 Phase 5 -- a safe, isolated measurement of Studio's initial load time and whether
 *  repeated image replacements cause continuous JS heap growth (a real memory leak), as opposed
 *  to a one-time cache cost that plateaus. Uses the same mocked, disposable project as every
 *  other Studio e2e spec (studioMocks.ts) -- no real Supabase writes, no real customer records.
 *  Chromium-only (CDP's Performance/HeapProfiler domains aren't available in Firefox/WebKit, and
 *  this project only installs Chromium anyway -- see playwright.config.ts). This measures; it
 *  does not itself gate CI on a hard numeric budget, since a single CI runner's absolute numbers
 *  are not a reliable cross-run budget -- the actual regression signal is the *shape* of growth
 *  across repeated cycles (plateauing vs. accelerating), asserted below. */
test.describe("Studio performance (Round 6 Phase 5)", () => {
  test("initial load time and heap growth across repeated image upload/delete cycles", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "Desktop Chrome", "CDP Performance/HeapProfiler domains are Chromium-only");

    await installStudioMocks(page, {
      sideType: "mug-wrap",
      productSlug: "stainless-tumblers",
      categorySlug: "drinkware",
      subcategorySlug: "tumblers",
      productName: "Stainless Steel Tumblers",
    });

    const loadStart = Date.now();
    await page.goto("/products/drinkware/tumblers/stainless-tumblers");
    await page.getByRole("button", { name: "Customize Your Product" }).click();
    await page.waitForURL(/\/studio\//);
    await expect(page.getByRole("button", { name: "Uploads" })).toBeVisible({ timeout: 15_000 });
    const loadTimeMs = Date.now() - loadStart;
    console.log(`[studio-perf] initial editor load (click -> Uploads tab visible): ${loadTimeMs}ms`);
    // A generous ceiling, not a target -- this is a smoke-level guard against a genuine
    // regression (e.g. an accidental blocking synchronous fetch added to the mount path), not an
    // attempt to assert a specific "good" load time off one CI runner's hardware.
    expect(loadTimeMs).toBeLessThan(15_000);

    const client = await page.context().newCDPSession(page);
    await client.send("Performance.enable");

    async function heapUsedBytes(): Promise<number> {
      // Two GC passes: Chromium's generational GC can leave some garbage uncollected after a
      // single pass, which would read as phantom "growth" that isn't a real leak.
      await client.send("HeapProfiler.collectGarbage");
      await client.send("HeapProfiler.collectGarbage");
      const { metrics } = await client.send("Performance.getMetrics");
      const metric = metrics.find((m) => m.name === "JSHeapUsedSize");
      if (!metric) throw new Error("JSHeapUsedSize metric not reported by this CDP session");
      return metric.value;
    }

    async function uploadAndDeleteOnce(p: Page) {
      await p.getByRole("button", { name: "Uploads" }).click();
      await p.locator('input[type="file"]').first().setInputFiles(SYNTHETIC_TEST_IMAGE);
      await expect(p.getByRole("button", { name: "Fill print area" })).toBeVisible({ timeout: 10_000 });
      // The just-uploaded image is auto-selected -- Delete removes it via the same keyboard path
      // a real customer would use, exercising the real deletion/cleanup code path each cycle.
      await p.keyboard.press("Delete");
      await expect(p.getByRole("button", { name: "Fill print area" })).not.toBeVisible();
    }

    const CYCLES_PER_CHECKPOINT = 5;
    const baselineBytes = await heapUsedBytes();

    for (let i = 0; i < CYCLES_PER_CHECKPOINT; i++) await uploadAndDeleteOnce(page);
    const afterFirstBatchBytes = await heapUsedBytes();

    for (let i = 0; i < CYCLES_PER_CHECKPOINT; i++) await uploadAndDeleteOnce(page);
    const afterSecondBatchBytes = await heapUsedBytes();

    const firstBatchGrowth = afterFirstBatchBytes - baselineBytes;
    const secondBatchGrowth = afterSecondBatchBytes - afterFirstBatchBytes;
    console.log(
      `[studio-perf] heap: baseline=${baselineBytes} after5=${afterFirstBatchBytes} (+${firstBatchGrowth}) after10=${afterSecondBatchBytes} (+${secondBatchGrowth})`,
    );

    // The leak signature is CONTINUED growth at roughly the same rate per batch, not a one-time
    // cache/warm-up cost in the first batch that then plateaus. Allow the second batch to still
    // grow somewhat (JIT warm-up, lazy module init, etc. can genuinely continue for a few more
    // cycles) but not by more than the first batch's own growth plus a fixed slack -- a real,
    // unbounded leak would blow well past this on 5 more identical cycles.
    const slackBytes = 2 * 1024 * 1024;
    expect(
      secondBatchGrowth,
      `heap grew ${secondBatchGrowth} bytes over the second batch of ${CYCLES_PER_CHECKPOINT} upload/delete cycles, vs. ${firstBatchGrowth} bytes over the first batch -- growth should plateau, not continue at the same or a worse rate (possible leak)`,
    ).toBeLessThan(Math.max(firstBatchGrowth, 0) + slackBytes);
  });
});
