"use client";

import { useLayoutEffect, useState } from "react";
import { useReducedMotion as useFramerReducedMotion } from "framer-motion";

// React warns if useLayoutEffect runs during SSR ("does nothing on the server") -- this
// component tree IS server-rendered (Next.js server-renders "use client" components for the
// initial HTML too), so the effect itself must be a no-op server-side, same pattern as any other
// isomorphic-layout-effect helper.
const useIsomorphicLayoutEffect = typeof window === "undefined" ? () => {} : useLayoutEffect;

/**
 * Hydration-safe wrapper around framer-motion's own useReducedMotion(). Confirmed directly (not
 * assumed) that the framer-motion hook reads `window.matchMedia` SYNCHRONOUSLY during the client's
 * first render, not inside an effect (see node_modules/framer-motion/dist/es/utils/reduced-motion/
 * use-reduced-motion.mjs -- `useState(prefersReducedMotion.current)`, set by a call made directly
 * in the function body, not in a useEffect). The server has no media-query capability at all, so
 * for a visitor with OS-level reduced motion enabled, the client's very first render can
 * legitimately differ from what the server produced -- a real, reproducible hydration mismatch
 * (confirmed live via Playwright with a reduced-motion browser context), independent of anything
 * else in this codebase.
 *
 * This always returns `false` (matching the only value the server could ever produce) through the
 * client's first render and commit, then corrects to the real value via a layout effect -- the
 * standard safe-default-then-correct-after-mount pattern for any client-only media query value.
 * Using a LAYOUT effect (not a plain effect) applies the correction before the browser paints, so
 * there is no visible flash of the non-reduced animation for a reduced-motion visitor in practice.
 * Every initial/animate branch driven by this hook keeps working exactly as before; only the
 * hydration mismatch itself is fixed.
 */
export function useHydrationSafeReducedMotion(): boolean {
  const real = useFramerReducedMotion();
  const [safeValue, setSafeValue] = useState(false);

  useIsomorphicLayoutEffect(() => {
    if (real) setSafeValue(true);
  }, [real]);

  return safeValue;
}
