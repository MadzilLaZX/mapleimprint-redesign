import { test, expect } from "@playwright/test";
import { installStudioMocks } from "./studioMocks";
import { installSuccessfulCheckoutQuoteMock } from "./checkoutQuoteMocks";
import type { CartItem } from "@/components/cart/CartProvider";

/** Mirrors cartFreeShippingThreshold.spec.ts's seeding pattern -- same "mi-cart" key, written via
 *  addInitScript before navigation so CartProvider's one-time mount read picks it up. Used below
 *  to reach the cart/checkout surfaces the Final Completion Directive's Phase 8 visual sweep
 *  names ("Cart", "Checkout") with real content in them, not just their empty states. */
const CART_STORAGE_KEY = "mi-cart";
const SYNTHETIC_CART: CartItem[] = [
  {
    id: "visual-sweep-synthetic-item",
    name: "Visual Sweep Synthetic Test Item",
    image: "",
    categorySlug: "custom-apparel",
    categoryName: "Custom Apparel",
    quantity: 2,
    startingPrice: 24.99,
  },
];
async function seedCart(page: import("@playwright/test").Page) {
  await page.addInitScript(
    ([key, items]) => window.localStorage.setItem(key as string, JSON.stringify(items)),
    [CART_STORAGE_KEY, SYNTHETIC_CART],
  );
}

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
  /** Console error substrings this surface is known to produce ONLY in this unmocked CI/local-dev
   *  environment, never in Production — filtered out before the zero-console-errors assertion so
   *  one disclosed, pre-existing environment gap doesn't block every other defect this sweep is
   *  meant to catch. See the "checkout-with-items" entry below for the one real case. */
  allowedConsoleErrorSubstrings?: string[];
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
    name: "cart-with-items",
    path: "/cart",
    beforeGoto: seedCart,
    readySelector: async (page) => {
      await expect(page.getByText("Visual Sweep Synthetic Test Item")).toBeVisible({ timeout: 15_000 });
    },
  },
  {
    name: "checkout-with-items",
    path: "/checkout",
    // Round 6 Phase 1 fix: this surface used to hit the REAL, unmocked /api/checkout/quote, which
    // can never actually succeed in this workflow (no SUPABASE_SERVICE_ROLE_KEY configured here,
    // matching local dev -- e2e-playwright.yml's own header comment) -- it used to crash with an
    // unhandled 500, allow-listed below alongside an "eval()" message, both attributed to that one
    // crash. That underlying bug is now fixed (computeQuote()/the route both fail safely with a
    // structured 503 instead -- see src/lib/checkout/checkoutServiceError.ts), but this
    // environment still genuinely can't compute a real quote, so the RIGHT fix per the directive
    // is to exercise a genuinely FUNCTIONING quote path via an isolated mock
    // (checkoutQuoteMocks.ts, the same page.route()-at-the-network-layer pattern
    // studioMocks.ts/quoteMocks.ts already use) rather than tolerate a known-broken one.
    //
    // CORRECTED FINDING (confirmed by actually running this fix in CI, not just reasoning about
    // it): the "500"/"SUPABASE..." allow-list entries are gone for good -- a real success response
    // now produces zero console errors, proving the crash is genuinely fixed. The "eval()" entry
    // below, though, is NOT actually a side effect of that crash -- the old comment's causal theory
    // was wrong. Re-running this surface against the real, successful mocked quote (this version)
    // still logs the identical "eval() is not supported... React requires eval() in development
    // mode for various debugging features like reconstructing callstacks from a different
    // environment... React will never use eval() in production mode" message, proving it happens
    // regardless of the quote outcome. The real cause: next.config.ts's SQUARE_CSP applies a
    // `script-src` with no `unsafe-eval`, scoped to `/checkout/:path*` only (Square's own
    // requirement, deliberately not sitewide) -- every other surface in this sweep has no such
    // restriction, which is why only this one ever logs it. It's React dev-mode's own debug-only
    // stack-trace reconstruction being blocked by that CSP, confirmed by React's own message to
    // "never use eval() in production mode" -- inert, unrelated to checkout correctness, and
    // unaffected by whether the quote succeeds or fails. Allow-listed here, narrowly, for that
    // reason alone -- not to conceal a checkout failure, since none occurs on this path any more.
    allowedConsoleErrorSubstrings: ["eval() is not supported"],
    beforeGoto: async (page) => {
      await seedCart(page);
      await installSuccessfulCheckoutQuoteMock(page);
    },
    readySelector: async (page) => {
      await expect(page.getByRole("heading", { level: 1, name: "Checkout" })).toBeVisible({ timeout: 15_000 });
      // Below lg, OrderSummary (OrderSummary.tsx) only mounts its SummaryLines (the actual
      // Subtotal/$ breakdown) once its own collapsed accordion is expanded -- expand it first, on
      // every breakpoint this runs at, before looking for the real resolved subtotal below.
      const mobileToggle = page.getByRole("button", { name: /Order Summary/ });
      if (await mobileToggle.isVisible().catch(() => false)) await mobileToggle.click();
      // Confirms the mocked quote actually resolved and rendered, not just that the page shell
      // loaded -- the real subtotal for the seeded synthetic cart line (2 x $24.99).
      // filter({ visible: true }) -- the desktop panel's own copy of this text stays mounted
      // (CSS-hidden, not unmounted) below lg, same dual-mount caveat
      // checkoutOrderSummaryQuoteFailed.spec.ts documents for this same component.
      await expect(page.getByText("$49.98").filter({ visible: true }).first()).toBeVisible({ timeout: 15_000 });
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

        // Scroll the full page in viewport-height steps before screenshotting. Most marketing
        // sections on this site (src/components/home/*, etc.) are wrapped in <Reveal>
        // (src/components/ui/Reveal.tsx), which uses framer-motion's `whileInView` — invisible
        // (opacity: 0) until scrolled into the browser's actual viewport. A fullPage screenshot
        // taken from an unscrolled page captures those sections before that ever happens, which
        // looks exactly like a real "excess whitespace"/"missing photos" defect but isn't one —
        // confirmed by inspecting the first (pre-fix) run's screenshots, which showed ~2 empty
        // viewport-heights right after the homepage hero where ShopPreview/TrustStrip render
        // for a real scrolling visitor. `once: true` on every Reveal means one pass is enough;
        // no need to scroll back up before the final screenshot.
        const viewportHeight = page.viewportSize()?.height ?? 800;
        await page.evaluate(async (step) => {
          const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
          let scrolled = 0;
          const max = document.documentElement.scrollHeight;
          while (scrolled < max) {
            scrolled += step;
            window.scrollTo(0, scrolled);
            await sleep(150);
          }
        }, viewportHeight);
        // Reveal's transition is 700ms -- give the last-triggered section's animation time to
        // finish settling before the screenshot, on top of the 150ms already spent per scroll step.
        await page.waitForTimeout(700);

        // Scroll back to the top before screenshotting. Desktop's header is `position: fixed`
        // (confirmed by inspecting a first-draft run's screenshots: the full nav bar showed up
        // floating mid-page instead of at the top) -- a fullPage screenshot captures a fixed
        // element at wherever it was actually rendered at capture time, so ending scrolled at the
        // bottom put the header in the middle of the stitched image instead of y=0. `once: true`
        // on every Reveal (see above) means scrolling back up doesn't undo any of their triggers.
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.waitForTimeout(200);

        const overflowsHorizontally = await page.evaluate(() => {
          const doc = document.documentElement;
          // 1px tolerance for sub-pixel rounding, same margin Playwright itself uses internally.
          return doc.scrollWidth > doc.clientWidth + 1;
        });
        expect(overflowsHorizontally, `${surface.name} @ ${bp.width}px has horizontal overflow (scrollWidth > clientWidth) — a real mobile-overflow defect, not a false positive, since this checks the actual rendered DOM.`).toBe(false);

        const unexpectedConsoleErrors = consoleErrors.filter(
          (msg) => !(surface.allowedConsoleErrorSubstrings ?? []).some((allowed) => msg.includes(allowed)),
        );
        expect(unexpectedConsoleErrors, `${surface.name} @ ${bp.width}px logged browser console error(s): ${unexpectedConsoleErrors.join(" | ")}`).toEqual([]);
        expect(pageErrors, `${surface.name} @ ${bp.width}px threw unhandled page error(s): ${pageErrors.join(" | ")}`).toEqual([]);

        await page.screenshot({
          path: `test-results/visual-sweep/${surface.name}__${bp.width}px.png`,
          fullPage: true,
        });
      });
    }
  });
}
