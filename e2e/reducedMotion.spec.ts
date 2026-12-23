import { test, expect } from "@playwright/test";

/** Dedicated development round, Part 7: `prefers-reduced-motion: reduce` must be honoured for a
 *  real customer who has it set, not just handled in code that never gets exercised. Reveal.tsx
 *  (useHydrationSafeReducedMotion) passes `initial={false}` when reduced motion is on, which skips
 *  the opacity:0 starting state entirely -- so a below-the-fold section should already be fully
 *  visible on load, without ever needing to scroll it into view to trigger the reveal. Confirmed
 *  against a real section ("Common questions", deep below the fold on the homepage) rather than
 *  asserting against Reveal's own internals.
 *
 *  Checks the heading's immediate parent, not the heading itself: Reveal applies Framer Motion's
 *  opacity to its own wrapping <div>, and CSS opacity is not reflected in a descendant element's
 *  own getComputedStyle() -- asserting on the <h2> directly would read "1" regardless of whether
 *  the real, visually-controlling ancestor is hidden or not. */

test("a below-the-fold section is immediately visible on load when prefers-reduced-motion is set, with no scroll required", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const wrapper = page.getByRole("heading", { name: "Common questions" }).locator("..");
  await expect(wrapper).toHaveCSS("opacity", "1", { timeout: 10_000 });
});

test("the same section genuinely defers its reveal when reduced motion is NOT set -- confirms the test above is a real difference, not always true", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  const heading = page.getByRole("heading", { name: "Common questions" });
  const wrapper = heading.locator("..");
  await expect(heading).toBeAttached();
  await expect(wrapper).not.toHaveCSS("opacity", "1");
  await heading.scrollIntoViewIfNeeded();
  await expect(wrapper).toHaveCSS("opacity", "1", { timeout: 10_000 });
});
