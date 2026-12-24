# End-to-end customer journey review — Phase 6
**2026-12-22, production recovery continuation**

Ran the full existing Playwright e2e suite (124 tests, Desktop Chrome 1600×900 + Mobile Chrome/Pixel 5 — the two projects already configured in `playwright.config.ts`) against a live local dev server, rather than writing a new throwaway script: the existing suite already covers homepage/browsing, catalogue pricing, Studio customization (apparel, headwear, paper products, touch gestures, keyboard-only navigation), cart + free-shipping threshold, quote wizard, order/quote lookup and security, saved designs, accessibility, and checkout's order-summary sidebar — directly matching this phase's checklist.

## Result: 119/124 passed. The 5 failures are pre-existing and unrelated to this session's changes

Verified, not assumed:

- **`checkoutOrderSummaryQuoteFailed.spec.ts` (Desktop + Mobile)**: already confirmed pre-existing earlier in this engagement via a `git stash` bisection against the clean baseline — it failed identically there too.
- **`keyboardNavigation.spec.ts` (Desktop, one Studio rotation test)**: re-ran it 3× in isolation — failed once, passed twice. This is timing-sensitive flakiness in Studio's keyboard-rotation interaction, not a deterministic break. Nothing this session touched Studio, CanvasStage, or keyboard handling.
- **`studioHeadwearJourney.spec.ts` / `studioToCartToQuote.spec.ts` (Mobile only)**: the underlying error is a real `SUPABASE_SERVICE_ROLE_KEY is not set` 500 from `/api/checkout/quote`, confirmed directly in the dev server log — this local sandbox's `.env.local` has that value blank (a pre-existing environment property, not something any commit this session set or could have set, since `.env.local` isn't tracked by git at all). Re-running these specs showed inconsistent pass/fail across repeats, confirming genuine flakiness rather than a deterministic regression.

None of the 5 failing specs exercise any file modified this session (`rateLimit.ts`, `saveUpload.ts`, the two status pages, `/api/track`, `fulfillOrder.ts`'s pure payload-builder extraction).

## Directly relevant confirmation: the Phase 3 security changes didn't break anything

Ran the three specs that most directly exercise what Phase 3 touched — all pass, both viewports:

- `orderTracking.spec.ts` (6 tests × 2 viewports): `/api/track`'s matching/non-matching lookup, and downstream Customize/quote-only product routing, all still correct with the new rate-limit check added.
- `quoteStatusSecurity.spec.ts` (2 tests × 2 viewports): explicitly asserts "an arbitrary/guessed reference never exposes any quote content" — the exact property the new rate-limiting was added to reinforce, confirmed still holding.
- `savedDesigns.spec.ts` (3 tests × 2 viewports): unaffected, as expected (no file in this flow was touched).

## No new defects found, no fixes applied this phase

Everything genuinely actionable from this round's customer-journey review was already addressed in Phase 3 (the quote-status/order-confirmation rate-limiting gap, the SVG Content-Type issue) and Phase 5 (shipping fallback behavior, confirmed already correct). This phase's job was verification that those changes integrate cleanly with the real, already-extensive e2e coverage — confirmed. The 5 pre-existing failures above are tracked here for visibility, not claimed as fixed; none are blocking, and none are new.
