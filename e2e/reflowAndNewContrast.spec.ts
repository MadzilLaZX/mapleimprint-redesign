import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/** Dedicated Round 2 accessibility checks not covered by docs/accessibility-audit-findings.md's
 *  own prior round: WCAG 1.4.10 Reflow at 320px (the narrowest width WCAG AA requires, narrower
 *  than any viewport that prior audit tested) and contrast for this round's own new breadcrumb
 *  nav (Phase 8). */

test("320px reflow: homepage has no horizontal scroll and no axe violations at the narrowest WCAG-required width", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/");
  const hasHorizontalScroll = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  expect(hasHorizontalScroll, "no horizontal scroll at 320px (WCAG 1.4.10 Reflow)").toBe(false);
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 1)).toEqual([]);
});

test("320px reflow: product detail page (with the new breadcrumb) has no horizontal scroll", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/products/custom-apparel/t-shirts/allpro-men-s-pro-lock-performance-t-shirt");
  // Real root cause, found this round: every page is wrapped in PageTransition.tsx's framer-motion
  // fade-in (opacity 0 -> 1 over 240ms, see src/components/layout/PageTransition.tsx). Scanning
  // immediately after goto() can catch that fade mid-flight, compositing BackButton's translucent
  // text/background against the page's own background at a partial opacity and reporting a
  // contrast ratio that was never actually visible to anyone -- confirmed via the CI failure
  // screenshot, which shows normal, clearly legible contrast once rendered. 300ms safely clears
  // the 240ms animation, the same established pattern accessibilityAxeAudit.spec.ts already uses
  // for this exact class of transient-animation false positive.
  await page.waitForTimeout(300);
  const hasHorizontalScroll = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  expect(hasHorizontalScroll, "no horizontal scroll at 320px").toBe(false);
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 1)).toEqual([]);
});

test("breadcrumb link contrast passes at the dark header background", async ({ page }) => {
  await page.goto("/products/custom-apparel/t-shirts/allpro-men-s-pro-lock-performance-t-shirt");
  const results = await new AxeBuilder({ page }).include("nav[aria-label='Breadcrumb']").withTags(["wcag2aa"]).analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 1)).toEqual([]);
});
