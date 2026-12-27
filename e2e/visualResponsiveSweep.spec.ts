import { test, expect } from "@playwright/test";
import { installStudioMocks } from "./studioMocks";

/** Round 4B Phase 10 — visual/responsive sweep across the 8 breakpoints the owner specified
 *  (375/390/430/768/1024/1366/1440/1920px) and a representative set of real, already-confirmed-
 *  working surfaces (every product URL here is reused verbatim from
 *  restoredCustomerJourneys20.spec.ts, which CI has already proven reachable).
 *
 *  Each (surface, breakpoint) pair gets a full-page screenshot (uploaded as a CI artifact for
 *  visual review) plus automated structural checks that catch the mechanically-detectable half
 *  of the owner's defect checklist: console/page errors, horizontal overflow (the #1 mobile
 *  symptom), and a page that actually rendered its primary content (not a blank/error shell).
 *  The other half of that checklist (misaligned controls, excess whitespace, price wrapping,
 *  animation glitches, visual overlap) needs an actual human or vision-model look at the
 *  screenshots themselves — this spec produces the evidence for that, it doesn't replace it.
 *
 *  Does NOT touch Studio's real backend: the one Studio surface below uses installStudioMocks,
 *  same as every other spec in this suite that enters Studio without needing a real design to
 *  persist across page loads. */

const BREAKPOINTS = [
  { width: 375, height: 812, label: "375 (iPhone SE/mini width)" },
  { width: 390, height: 844, label: "390 (iPhone 12/13/14 width)" },
  { width: 430, height: 932, label: "430 (iPhone Pro Max width)" },
  { width: 768, height: 1024, label: "768 (iPad portrait / small tablet)" },
  { width: 1024, height: 768, label: "1024 (iPad landscape / small laptop)" },
  { width: 1366, height: 768, label: "1366 (common laptop)" },
  { width: 1440, height: 900, label: "1440 (common desktop)" },
  { width: 1920, height: 1080, label: "1920 (full HD desktop)" },
];

interface Surface {
  name: string;
  path: string;
  /** Role/name of an element expected to be visible once the page has actually rendered its real
   *  content (not a blank shell or an error boundary) — checked instead of a fixed sleep. */
  readySelector: (page: import("@playwright/test").Page) => Promise<void>;
  /** Studio needs its backend mocked before navigation; every other surface is a plain page. */
  beforeGoto?: (page: import("@playwright/test").Page) => Promise<void>;
}

const SURFACES: Surface[] = [
  {
    name: "home",
    path: "/",
    readySelector: async (page) => {
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible({ timeout: 15_000 });
    },
  },
  {
    name: "category-listing-drinkware",
    path: "/products/drinkware",
    readySelector: async (page) => {
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 15_000 });
    },
  },
  {
    name: "subcategory-listing-mugs",
    path: "/products/drinkware/mugs",
    readySelector: async (page) => {
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 15_000 });
    },
  },
  {
    name: "product-mug-blank-and-studio-capable",
    path: "/products/drinkware/mugs/sublimation-mug-11oz-white-case-36",
    readySelector: async (page) => {
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 15_000 });
    },
  },
  {
    name: "product-tumbler",
    path: "/products/drinkware/tumblers/stainless-tumblers",
    readySelector: async (page) => {
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 15_000 });
    },
  },
  {
    name: "product-bag-quote-only",
    path: "/products/hats-accessories/bags/q-tees-34-6l-large-canvas-deluxe-tote",
    readySelector: async (page) => {
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 15_000 });
    },
  },
  {
    name: "product-engraving-passport-holder",
    path: "/products/personalized-engraving/business-gifts/engraving-leather-passport-holder-pack-5",
    readySelector: async (page) => {
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 15_000 });
    },
  },
  {
    name: "product-apparel-tshirt",
    path: "/products/custom-apparel/t-shirts/allpro-men-s-pro-lock-performance-t-shirt",
    readySelector: async (page) => {
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 15_000 });
    },
  },
  {
    name: "product-canvas-print-size-orientation-picker",
    path: "/products/wall-arts/canvas-prints/custom-canvas-prints",
    readySelector: async (page) => {
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 15_000 });
    },
  },
  {
    name: "cart-empty",
    path: "/cart",
    readySelector: async (page) => {
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 15_000 });
    },
  },
  {
    name: "contact-quote-wizard",
    path: "/contact?type=quote",
    readySelector: async (page) => {
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 15_000 });
    },
  },
  {
    name: "admin-login",
    path: "/admin/login",
    readySelector: async (page) => {
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 15_000 });
    },
  },
  {
    name: "studio-editor-mug",
    path: "/products/drinkware/mugs/sublimation-mug-11oz-white-case-36",
    beforeGoto: async (page) => {
      await installStudioMocks(page, {
        sideType: "mug-wrap",
        productSlug: "sublimation-mug-11oz-white-case-36",
        categorySlug: "drinkware",
        subcategorySlug: "mugs",
        productName: "11oz Sublimation White Mug",
      });
    },
    readySelector: async (page) => {
      await page.getByRole("button", { name: "Customize Your Product →" }).click();
      await page.waitForURL(/\/studio\//, { timeout: 15_000 });
      await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });
    },
  },
];

for (const bp of BREAKPOINTS) {
  test.describe(`${bp.width}px`, () => {
    test.use({ viewport: { width: bp.width, height: bp.height } });

    for (const surface of SURFACES) {
      test(`${surface.name} @ ${bp.width}px`, async ({ page }) => {
        const consoleErrors: string[] = [];
        page.on("console", (msg) => {
          if (msg.type() === "error") consoleErrors.push(msg.text());
        });
        const pageErrors: string[] = [];
        page.on("pageerror", (err) => pageErrors.push(err.message));

        if (surface.beforeGoto) await surface.beforeGoto(page);
        await page.goto(surface.path);
        await surface.readySelector(page);
        // Let layout/images/fonts settle before measuring overflow or screenshotting — a fixed,
        // short wait rather than networkidle, since Studio's canvas/WebGL keeps the network/RAF
        // loop busy indefinitely and would never reach "idle".
        await page.waitForTimeout(500);

        const overflowsHorizontally = await page.evaluate(() => {
          const doc = document.documentElement;
          // 1px tolerance for sub-pixel rounding, same margin Playwright itself uses internally.
          return doc.scrollWidth > doc.clientWidth + 1;
        });
        expect(overflowsHorizontally, `${surface.name} @ ${bp.width}px has horizontal overflow (scrollWidth > clientWidth) — a real mobile-overflow defect, not a false positive, since this checks the actual rendered DOM.`).toBe(false);

        expect(consoleErrors, `${surface.name} @ ${bp.width}px logged browser console error(s): ${consoleErrors.join(" | ")}`).toEqual([]);
        expect(pageErrors, `${surface.name} @ ${bp.width}px threw unhandled page error(s): ${pageErrors.join(" | ")}`).toEqual([]);

        await page.screenshot({
          path: `test-results/visual-sweep/${surface.name}__${bp.width}px.png`,
          fullPage: true,
        });
      });
    }
  });
}
