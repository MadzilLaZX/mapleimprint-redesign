import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { installStudioMocks } from "./studioMocks";
import { installQuoteMocks } from "./quoteMocks";

/** Real, tool-backed accessibility audit (axe-core via @axe-core/playwright) against representative
 *  rendered pages -- WCAG 2.0 A/AA, 2.1 AA, and 2.2 AA rules. This proves "no automated axe
 *  violation of the targeted rule set was found on this page in this state," NOT full WCAG
 *  compliance -- axe-core's own documentation is explicit that automated tools catch roughly
 *  30-50% of real accessibility issues; manual keyboard/screen-reader review (see
 *  docs/accessibility-audit-findings.md) covers what this can't. Every Supabase-backed call is
 *  mocked at the network layer, same convention as every other local spec -- LOCAL-MOCKED, not a
 *  staging/Production claim. */

const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];

async function auditPage(page: import("@playwright/test").Page, label: string) {
  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  const critical = results.violations.filter((v) => v.impact === "critical");
  const serious = results.violations.filter((v) => v.impact === "serious");
  if (results.violations.length > 0) {
    console.log(
      `[axe] ${label}: ${results.violations.length} violation(s) -- ${results.violations.map((v) => `${v.id} (${v.impact}, ${v.nodes.length} node(s))`).join(", ")}`,
    );
  }
  // Fails the test on critical/serious only -- moderate/minor are logged above for visibility,
  // not asserted on, so this suite stays a meaningful regression gate rather than something that
  // needs constant tuning for cosmetic contrast nits the design team may accept deliberately.
  expect(critical, `critical axe violations on ${label}: ${JSON.stringify(critical, null, 2)}`).toEqual([]);
  expect(serious, `serious axe violations on ${label}: ${JSON.stringify(serious, null, 2)}`).toEqual([]);
}

test("Homepage", async ({ page }) => {
  await page.goto("/");
  await auditPage(page, "Homepage (/)");
});

test("Product listing (category page)", async ({ page }) => {
  await page.goto("/products/custom-apparel/t-shirts");
  await auditPage(page, "Product listing (/products/custom-apparel/t-shirts)");
});

test("Product detail page", async ({ page }) => {
  await page.goto("/products/custom-apparel/t-shirts/allpro-men-s-pro-lock-performance-t-shirt");
  await auditPage(page, "Product detail page");
});

test("Custom Product Studio", async ({ page }) => {
  await installStudioMocks(page, {
    sideType: "front",
    productSlug: "allpro-men-s-pro-lock-performance-t-shirt",
    categorySlug: "custom-apparel",
    subcategorySlug: "t-shirts",
    productName: "AllPro Men's Pro Lock Performance T-Shirt",
  });
  await page.goto("/products/custom-apparel/t-shirts/allpro-men-s-pro-lock-performance-t-shirt");
  // ProductCustomizer gates "Customize This Product" on at least one sized quantity > 0.
  await page.getByRole("button", { name: /^Increase .* quantity$/ }).first().click();
  await page.getByRole("button", { name: "Customize This Product" }).click();
  await page.waitForURL(/\/studio\//);
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });
  // A brand-new (empty) project auto-opens the Designs/templates onboarding panel, which overlaps
  // the LocationSelector strip underneath it -- the real, root cause of an axe target-size
  // "partiallyObscured" false alarm against the "Front" pill (confirmed: that button's own real
  // bounding box is 67x28, nowhere near the 24x24 minimum on its own). Same close-panel pattern
  // e2e/studioTouchGestures.spec.ts already uses, so the audit reflects the real steady state.
  const closePanel = page.getByRole("button", { name: "Close panel" });
  if (!(await closePanel.isVisible().catch(() => false))) await page.waitForTimeout(300);
  if (await closePanel.isVisible().catch(() => false)) await closePanel.click();
  await auditPage(page, "Custom Product Studio");
});

test("Cart (with a real item added)", async ({ page }) => {
  await page.goto("/products/custom-apparel/t-shirts/allpro-men-s-pro-lock-performance-t-shirt");
  await page.getByRole("button", { name: /increase .* quantity/i }).first().click();
  await page.getByRole("button", { name: "Buy It Blank" }).click();
  await expect(page.getByRole("button", { name: "Added to cart" })).toBeVisible();
  await page.goto("/cart");
  await auditPage(page, "Cart (/cart)");
});

test("Checkout (with a real item in cart)", async ({ page }) => {
  await page.goto("/products/custom-apparel/t-shirts/allpro-men-s-pro-lock-performance-t-shirt");
  await page.getByRole("button", { name: /increase .* quantity/i }).first().click();
  await page.getByRole("button", { name: "Buy It Blank" }).click();
  await expect(page.getByRole("button", { name: "Added to cart" })).toBeVisible();
  await page.goto("/cart");
  await page.getByRole("link", { name: /checkout/i }).click();
  await page.waitForURL(/\/checkout/);
  await auditPage(page, "Checkout (/checkout)");
});

test("Quote request (/contact)", async ({ page }) => {
  await installQuoteMocks(page);
  await page.goto("/contact");
  await auditPage(page, "Quote request (/contact)");
});

test("Account / customer dashboard (/account)", async ({ page }) => {
  await page.goto("/account");
  await auditPage(page, "Account (/account)");
});

test("Order tracking (/account/orders)", async ({ page }) => {
  await page.goto("/account/orders");
  await auditPage(page, "Order tracking (/account/orders)");
});

test("Admin login (/admin/login)", async ({ page }) => {
  await page.goto("/admin/login");
  await auditPage(page, "Admin login (/admin/login)");
});

// Admin quote/order management pages are NOT auditable here: no ADMIN_PASSWORD is configured in
// this environment, so every /admin/* page beyond /admin/login redirects to login before
// rendering real content (confirmed by e2e/adminFulfillmentAuth.spec.ts) -- BLOCKED, not skipped
// silently. See docs/accessibility-audit-findings.md.
