import { isKnownUnreliableImageHost } from "@/lib/shopQuery";

/**
 * The one piece of real decision logic behind ProductImage.tsx's "show the real photo, or the
 * styled fallback" behavior -- extracted into its own plain .ts module specifically so it has a
 * regression test at all. ProductImage.tsx itself is a .tsx file (real JSX), and this project's
 * test runner (plain `node --test` with a type-stripping-only loader, no JSX/bundler transform)
 * cannot load `.tsx` files under any circumstance -- confirmed directly (`ERR_UNKNOWN_FILE_EXTENSION`
 * for the extension itself, independent of whether the file contains JSX) -- so no `.tsx`
 * component in this codebase has ever had an automated test. This file exists so the actual
 * branching condition is still covered, even though the rendered markup itself isn't -- see
 * productImageFallback.test.ts, and ProductImage.tsx's own header for how this was manually
 * verified against a real dev server instead.
 *
 * ALSO proactively skips the real image attempt for a host with evidence of a geography-
 * INDEPENDENT block (shopQuery.ts's `isKnownUnreliableImageHost` -- same list
 * `sortByImageReliability` uses; see that list's own header for the full reasoning). As of
 * 2026-12-23 that's `media.sanmarcanada.com` only -- `cdn.ssactivewear.com` was removed after
 * discovering its "confirmed block" evidence was gathered entirely from non-Canadian testing
 * environments, and the specific error involved (Cloudflare 1009) is documented as a country/
 * region block, not a universal one. A real customer's browser now always attempts that host for
 * itself; the `onError` fallback below still degrades gracefully, per-request, for whichever
 * customers it genuinely fails for. Doesn't touch how the request is made for a host that IS on
 * the list, and the moment a host is resolved (removed from the list, or `resolveHostedImage()`
 * starts returning a real rehosted URL) it's indistinguishable from any other real photo again, no
 * code change needed here.
 */
export function shouldShowImageFallback(src: string | null | undefined, failed: boolean): boolean {
  return !src || failed || isKnownUnreliableImageHost(src);
}
