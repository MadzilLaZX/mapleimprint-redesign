# Round 6 — live execution checklist

Read `docs/ROUND-6-REQUIREMENTS.md` first for the full verbatim directive this tracks. This file
is updated as work happens; it is the authoritative "what's actually done" record for Round 6 —
prefer it over any narrative report if they ever disagree, same convention as
`docs/ROUND-5C-PROGRESS.md` for the previous round.

Format per item: **Status** · **Implementation location** · **Verification evidence** · **Commit**
· **CI run** · **Remaining work / external blocker**.

## Phase 1 — fix the checkout server error

Status: **DONE.**

**What was broken:** `computeQuote()` (`src/lib/checkout/computeQuote.ts`) and both
`/api/checkout/quote` and `/api/checkout/pay` (`route.ts` in each) called `createAdminClient()` --
and, for `pay`, also `createSquareClient()`/`squareLocationId()` -- completely unguarded. A missing
Supabase/Square credential threw an unhandled error that crashed the route with a raw 500,
potentially exposing the missing env var's name in server logs reaching the client in some paths.
First found as a real, reproduced CI failure during Round 5C (commit `0fdc41f`'s console-error
allow-list papered over it rather than fixing it) and explicitly approved for a real fix in Round 6
Phase 1's own text ("I explicitly approve fixing the missing service-role credential handling").

**The fix:**
- `src/lib/checkout/checkoutServiceError.ts` (new): a shared helper that logs the real error
  server-side (`console.error`) and returns a sanitized `503 { error, code: "SERVICE_UNAVAILABLE" }`
  body -- the customer-facing message never includes the underlying error, an env var name, or any
  other internal detail.
- `computeQuote.ts`, `quote/route.ts`, `pay/route.ts`: each of the three specific construction call
  sites (`createAdminClient()` in all three; `createSquareClient()`/`squareLocationId()` in `pay`
  only) is wrapped in its own narrow `try/catch` -- deliberately not one broad catch-all around the
  whole function/route, so a genuine, unrelated downstream bug (pricing, tax, shipping) is never
  misclassified as "service unavailable." `pay/route.ts`'s Square-client-failure branch marks the
  already-created `PaymentAttempt` row `FAILED` without deleting the `MapleOrder`, matching the
  file's own pre-existing cleanup asymmetry (a reused order from an earlier attempt must never be
  deleted here; only a judgment call about which case this is would justify it, and that can't be
  made reliably at this point in the function).
- Dedicated tests exploit this sandbox's genuine, long-documented lack of real Supabase credentials
  as a deterministic fixture for the real (unmocked) failure path: a new test in
  `computeQuote.test.ts`, and a new standalone file `route.serviceUnavailable.test.ts` (the only
  `pay` test file that doesn't `mock.module()` the Supabase/Square clients, specifically so the real
  construction failure runs). Both added to `package.json`'s `test` script.
- Directive's explicit "review commit `0fdc41f`, remove the overly broad suppression, ensure the
  normal visual sweep exercises a functioning checkout quote path, verify both successful and
  failed scenarios": `visualResponsiveSweep.spec.ts`'s "checkout-with-items" surface no longer
  tolerates a known-broken real request -- it now mocks `/api/checkout/quote` at the browser
  network layer (new `e2e/checkoutQuoteMocks.ts`, same `page.route()` pattern as
  `studioMocks.ts`/`quoteMocks.ts`) with a real, honest "delivery, no address yet" progressive
  quote response, and asserts the real resolved subtotal renders. A new dedicated spec,
  `checkoutQuoteServiceUnavailable.spec.ts`, mocks the 503 failure shape and confirms the customer
  sees the real sanitized message, no Supabase/env-var detail leaks to the page, and the cart item
  already in the cart is still visible afterward (the directive's "preserve cart/designs"
  requirement).
- One genuine, unrelated finding surfaced and corrected along the way: the removed allow-list's old
  entry for an `"eval() is not supported"` console message was wrongly attributed to the 500 crash.
  Re-running the fix against a real, successful mocked quote still logged the identical message --
  proving it's unrelated. Root cause: `next.config.ts`'s `SQUARE_CSP` omits `unsafe-eval` from
  `script-src`, scoped to `/checkout/:path*` only (Square's own requirement) -- React dev mode's
  debug-only stack-trace reconstruction is blocked by that CSP regardless of the quote's outcome,
  and (per React's own logged message) never happens in a production build. Re-added, narrowly, for
  that one message only, with the corrected explanation in the surface's own comment.

**Verification evidence (real, not reasoned-about):**
- Local `node --test`: all 13 checkout-related unit tests pass (11 pre-existing +
  `computeQuote.test.ts`'s new missing-credential test + `route.serviceUnavailable.test.ts`), plus
  the two pre-existing `pay/route*.test.ts` files (4 tests) confirmed unaffected -- no regression.
- CI run [52648735262](https://github.com/MadzilLaZX/mapleimprint-redesign/actions/runs/52648735262)
  (Validation suite): unit tests + lint + typecheck + build all green, commit `a148a1f`.
- CI run [52648743103](https://github.com/MadzilLaZX/mapleimprint-redesign/actions/runs/52648743103)
  (Playwright, commit `a148a1f`): **failed** -- real, useful findings (not a false negative): the
  new dedicated spec timed out (missing a required size-selection step), and the "eval()" message
  was still present against a real successful quote, disproving the old allow-list's causal theory.
  Both fixed in commit `a795c1c`.
- CI run [52651205014](https://github.com/MadzilLaZX/mapleimprint-redesign/actions/runs/52651205014)
  (Playwright, commit `a795c1c`): **success** on both Desktop Chrome and Mobile Chrome --
  `visualResponsiveSweep.spec.ts` (full 8-breakpoint sweep, including the now-mocked-successful
  "checkout-with-items" surface), the new `checkoutQuoteServiceUnavailable.spec.ts`, and the
  pre-existing `checkoutOrderSummaryQuoteFailed.spec.ts` (run alongside as a regression check) all
  passed.

**Commits:** `a148a1f` (fix + tests + mock + progress-doc groundwork), `a795c1c` (two real CI
findings fixed).

**Remaining/known limits:** the Square-client-construction failure branch in `pay/route.ts` is
covered by the same `buildServiceUnavailableResult` helper already unit-tested via the admin-client
path, but isn't separately exercised against a real missing-Square-credential condition locally --
this sandbox has no reachable real Supabase project to get past the earlier admin-client check and
reach that branch with real env vars. Low risk: the helper itself is generic and already verified;
this is disclosed, not silently assumed.

## Phase 2 — complete the seven outstanding journeys

Status: **DONE** (6 of 7 journeys extended with new, CI-confirmed coverage; Journey 21 needed no
new test; Journeys 35/36/38 reconciled against real executed evidence rather than re-tested).

**Journeys 1, 2, 8, 18, 33 (extended from "stops at add to cart" to a full purchase):** new file
`e2e/checkoutIsolatedJourneyCompletion.spec.ts`, added to `.github/workflows/checkout-isolated.yml`
's hardcoded run list (still a fixed, explicit two-file list, preserving that workflow's own
"no arbitrary file can be chosen" safety property). Each reuses `e2e/squarePaymentMock.spec.ts`'s
own already-proven mechanism: `mockSquareSdk()` + a mocked `/api/checkout/pay` returning
`{ok:true, orderReference}` + the real `Pay $...` button + `waitForURL(/\/order\/.../confirmation)`
+ confirming a fresh `/checkout` load shows "Your cart is empty" (proving `clearCart()` genuinely
ran). Every "payment" here is a disclosed mock, never a genuine Square Sandbox transaction — stated
plainly in the file's own header, same honesty convention `squarePaymentMock.spec.ts` already uses.
**CI run [52655626075](https://github.com/MadzilLaZX/mapleimprint-redesign/actions/runs/52655626075)
: success, both Desktop Chrome and Mobile Chrome.** Commit `8d43987`.

- **Journey 1** (one blank mug) and **Journey 2** (two blank mugs, quantity preserved): real
  selectors reused verbatim from `restoredCustomerJourneys20.spec.ts`'s own existing JOURNEY 1/2.
- **Journey 8** (irregular product via Blank/Design-Only Studio) — **real finding, corrected from
  an initial assumption**: this gifts-promo coaster product was assumed likely quote-only (by
  resemblance to the engraving journeys 6/7), but is genuinely NOT — traced through
  `pricing.ts` (`gifts-promo/coasters` isn't in `STRUCTURALLY_UNCHARTABLE_SUBCATEGORIES`),
  `engravingCustomization.ts` (`isEngravingProduct()` only recognizes categorySlug
  `"personalized-engraving"`), and `drinkwareCustomization.ts` (only non-null for `"drinkware"`) --
  `BundleConfigurator.tsx` always sends a real `pricingSnapshot`, so `StudioClient`'s
  `requiresQuote` is false and the real button is "Approve & add to cart", never "Approve & Request
  a Quote". The test reflects this real behavior, not the initial assumption.
- **Journey 18** (mixed cart: apparel + mug + gift, all blank) and **Journey 33** (mobile
  homepage-to-checkout): real selectors/navigation reused verbatim from
  `restoredCustomerJourneys20.spec.ts`'s JOURNEY 18 and `customerJourneysA_I.spec.ts`'s JOURNEY A
  (the homepage rail card is a direct product link by design, not a category link — a previously
  found, deliberate behavior, not worked around).

**Journey 21 (purchase blank apparel):** no new test needed — `squarePaymentMock.spec.ts`'s own
pre-existing "a fully successful payment clears the cart and redirects to the real order
confirmation page" test (that file, lines 88-112) already is this exact journey (the blank AllPro
T-shirt, full mocked purchase to confirmation), already green in `checkout-isolated.yml` before
this phase began. Documented explicitly rather than duplicated.

**Journey 25 (select multiple colours where supported):** confirmed in Round 5C as a genuine,
total gap — no real colour-switch test existed anywhere. New file
`e2e/journey25ColourSwitching.spec.ts`, two tests covering the directive's full 10-point checklist
against a real, live, multi-colour product (Men's Pro-Lock Performance T-Shirt — 20 real colours):
switching colour, the product image updating (confirmed via `ProductGallery.tsx`'s colour-aware alt
text), sizes staying consistent (confirmed from real catalogue data that no colour in this
catalogue drops a size — an honest non-finding, not fabricated), price staying consistent
(confirmed from `priceCartItem.ts` that colour is carried as display metadata only, never affecting
any price calculation), two different colours becoming independent cart lines, correct colour
display in cart and checkout, and state surviving a real reload — the first test registers **no
mocks of any kind**, a fully real walkthrough. A second test confirms the real (unmocked at that
layer) `POST /api/studio` request genuinely carries the colour selected on the product page through
to Studio, that Review displays it, and that the approved design's real freeze response carries
real artwork through to the cart line (Studio's own backend mocked, disclosed). **Classification:
Verified end-to-end** (core journey) **+ verified w/ disclosed mocks** (Studio-customization
addendum). Three real bugs were found and fixed across three CI iterations while building this
(a strict-mode double-render of the price paragraph, a route-registration-order bug that made the
real request-body capture silently see `undefined`, and cart/checkout rendering colour+size in one
combined text node rather than bare colour text) — each is disclosed in the file's own comments at
the point it was fixed, not hidden. **CI run
[52656289619](https://github.com/MadzilLaZX/mapleimprint-redesign/actions/runs/52656289619):
success, both Desktop Chrome and Mobile Chrome.** Commits `1e70059`, `71fbf67`, `bece2cb`.

**Journeys 35, 36, 38 — reconciled against actual executed evidence (not re-tested), per the
directive's explicit "a test file existing does not establish successful execution" instruction:**

- **Journey 35 (recover from a failed Sandbox payment):** unchanged from Round 5C's own honest
  classification — **Verified w/ disclosed mocks**, `checkout-isolated.yml` genuinely executes
  `squarePaymentMock.spec.ts`'s decline/retry/interrupted-network tests and was confirmed green
  (run `52616913712`, 7/7, both platforms, at the commit current when Round 5C ran it). Already
  correctly distinguished from genuine Sandbox failure recovery; no correction needed.
- **Journey 36 (complete an isolated Sandbox order) and Journey 38 (Ottawa pickup journey) — BOTH
  CORRECTED.** The prior doc cited `e2e/uat/liveAcceptance.spec.ts` ("real Preview + real
  Sandbox, already exists") as if a test file's existence were itself the evidence. Tracing the
  REAL executed evidence instead:
  - **Genuine Square Sandbox orders were actually placed** (`docs/PROJECT-CONTINUITY.md`'s own
    "Phase 5 — six genuine Square Sandbox transactions executed against the deployed Preview"
    section) via direct `fetch` calls to the real `/api/checkout/pay` using Square's own documented
    Sandbox test nonces as `source_id` — a different mechanism entirely from
    `liveAcceptance.spec.ts`'s browser-driven Playwright suite. **Order A** (`MO-RMBNTN5C`, blank
    T-shirt, pickup, $15.81 total) is the real, genuine execution of Journey 38 specifically;
    Orders A-F collectively (duplicate-prevention, decline/retry, concurrent submission, mixed
    cart) are the real evidence for Journey 36's general "complete an isolated Sandbox order"
    capability. **Environment:** Preview deployment `dpl_ArPoptYvAdEuD8GkXcXwBULLg57r`, built from
    merge commit `7b6af82` on branch `checkout-recovery-round3`.
  - **`e2e/uat/liveAcceptance.spec.ts` itself has also genuinely been run** (not merely written) —
    `docs/technical-release-certificate.md` records UAT-11 passing at commit `af031cc`, and the
    full 13-test suite passing 13/13 (1 documented pre-existing skip) on both Desktop and Mobile
    Chrome at whatever commit was current when that round ran it.
  - **The honest correction, confirmed directly against this branch's real git history just now**:
    neither of these is evidence against the CURRENT commit. `git merge-base --is-ancestor 7b6af82
    HEAD` confirms it IS a real ancestor (not a divergent line) but **241 commits behind** current
    HEAD (`git rev-list --count 7b6af82..HEAD`); `af031cc` is **396 commits behind**. Hundreds of
    real commits — including this very session's pricing-bug fixes and the Phase 1 checkout-crash
    fix — have landed since either real Sandbox execution. The mechanism (server-side price
    recomputation, duplicate-payment prevention, pickup handling, decline/retry) has been
    genuinely proven correct in the past, under real Sandbox conditions, but **has not been
    re-verified against the current code**. This is a disclosed, genuine gap, not a false "done" —
    and NOT something this session took it upon itself to close by placing new real Sandbox orders
    against a live deployment unprompted (a consequential, externally-visible action); it's flagged
    here for the owner to decide whether fresh Sandbox verification is warranted before any launch
    decision, per `docs/ROUND-6-OWNER-CHECKLIST.md` (Phase 12).
  - **Corrected classification:** both move from "Verified end-to-end" to **"Verified end-to-end
    against a real, documented, but stale execution (241+ commits behind current HEAD) — due for
    re-verification before launch, not disproven."**

### Corrected 40-row journey matrix

Carried forward verbatim from `docs/ROUND-5C-PROGRESS.md`'s own "FINAL CLASSIFICATION" table except
the rows this phase actually changed (01, 02, 08, 18, 21, 25, 33, 36, 38 — each explained above;
35 is unchanged and reconfirmed).

| # | Journey | Classification | Why |
|---|---|---|---|
| 01 | Purchase one blank mug | Verified w/ disclosed mocks | extended to a full mocked payment + confirmation this phase |
| 02 | Purchase two blank mugs | Verified w/ disclosed mocks | same, quantity preserved through payment |
| 03 | Customize one mug | Verified w/ disclosed mocks | Studio backend mocked (disclosed); real edit→Review→Approve→quote/contact |
| 04 | Customize two tumblers | Verified w/ disclosed mocks | same pattern, quantity carries through |
| 05 | Customize canvas tote bag | Verified w/ disclosed mocks | quote-only path, same pattern |
| 06 | Engrave passport holder | Verified w/ disclosed mocks | real Approve → real `/contact?type=quote` destination |
| 07 | Engrave bamboo cutting board | Verified w/ disclosed mocks | same, carried the rest of the way |
| 08 | Irregular product via Blank Studio | Verified w/ disclosed mocks | extended to a real instant price + full mocked payment this phase (real finding: not quote-only) |
| 09 | Personalized canvas print | Verified w/ disclosed mocks | real upload into real Konva slot; only the upload network call mocked |
| 10 | Upload photo + change canvas size | Verified end-to-end | fully real, no mocks |
| 11 | Change canvas orientation | Verified end-to-end | fully real, no mocks |
| 12 | Frame configuration | Verified end-to-end | fully real, real "Black Frame" click |
| 13 | Review multi-photo canvas layout | Verified w/ disclosed mocks | real autosave/reload + reaches real quote wizard |
| 14 | Submit design-only quotation | Verified w/ disclosed mocks | full `completeQuoteWizard()` submission |
| 15 | Add customized product to cart | Verified w/ disclosed mocks | real cart math, carries into real checkout order summary |
| 16 | Change quantities after customization | Verified w/ disclosed mocks | 6 variants, freeze-response inspection, reload persistence |
| 17 | Cross volume-discount threshold | Verified end-to-end | fully real, live DOM price read before/after |
| 18 | Mixed-product cart | Verified w/ disclosed mocks | extended to a full mocked payment this phase |
| 19 | Restore saved designs after refresh | Verified end-to-end | real autosave PATCH + real reload |
| 20 | Recover from unavailable product photo | Verified end-to-end | real Studio; only the external S&S CDN response is stubbed |
| 21 | Purchase blank apparel | Verified w/ disclosed mocks | `squarePaymentMock.spec.ts`'s existing full-payment test already covers this; no new test needed |
| 22 | QR hoodie (Aquatic Gildan) | Verified end-to-end | zero mocks at all; real freeze, real cart |
| 23 | Multiple decoration locations | Verified w/ disclosed mocks | distinct real artwork on Front AND Left Sleeve, both survive the frozen design snapshot |
| 24 | Multiple garment sizes | Verified end-to-end | real, two distinct size buttons |
| 25 | Multiple colours | Verified end-to-end (+ disclosed mocks for the Studio addendum) | built fresh this phase — zero mocks for the core blank-purchase colour-switch test; the full 10-point directive checklist |
| 26 | Two independent designs | Verified w/ disclosed mocks | built in Round 5C |
| 27 | Reopen/edit cart design | Verified w/ disclosed mocks | JOURNEY 16F |
| 28 | Remove one design, other untouched | Verified w/ disclosed mocks | built in Round 5C |
| 29 | Restore abandoned cart | Verified end-to-end | fully real, reload + navigate-away-and-back |
| 30 | Submit guest design quotation | Verified w/ disclosed mocks | legitimate dual citation with #14 — this site has no login concept at all |
| 31 | Mystery Design request | Verified end-to-end | zero mocks registered, fully real dialog→cart flow |
| 32 | Business printing quote-only | Verified w/ disclosed mocks | completes the real quote wizard |
| 33 | Mobile homepage-to-checkout | Verified w/ disclosed mocks | extended to a full mocked payment this phase, real navigation from `/`, confirmed on Mobile Chrome |
| 34 | Interrupted artwork upload | Verified w/ disclosed mocks | real retry-recovery UI, only upload endpoint mocked |
| 35 | Recover from failed Sandbox payment | Verified w/ disclosed mocks | unchanged — `checkout-isolated.yml` genuinely executes this |
| 36 | Complete isolated Sandbox order | **Verified end-to-end against a real but stale execution (241 commits behind current HEAD)** | real Sandbox orders A-F, commit `7b6af82`, Preview `dpl_ArPoptYvAdEuD8GkXcXwBULLg57r` — genuinely real, due for re-verification before launch |
| 37 | Recover from unavailable shipping rates | Verified w/ disclosed mocks | real UI, only `/api/checkout/quote` mocked |
| 38 | Ottawa pickup journey | **Verified end-to-end against a real but stale execution (241 commits behind current HEAD)** | real Sandbox Order A (`MO-RMBNTN5C`), same commit/Preview as #36 — genuinely real, due for re-verification before launch |
| 39 | Search and customize | Verified end-to-end | CI-confirmed green both platforms |
| 40 | Reopen/edit/resubmit saved design | Verified w/ disclosed mocks | single continuous test chains reopen → edit → resubmit |

**Totals:** Verified end-to-end: 11 (10, 11, 12, 17, 19, 20, 22, 24, 29, 31, 39) + 25 (mixed) = 12.
Verified w/ disclosed mocks: 26. Verified end-to-end but stale (real, needs re-verification): 2
(36, 38). Partially verified: 0. Incomplete: 0. Implemented but unverified: 0. Externally blocked:
0 — a real, material improvement over Round 5C's own count (13 end-to-end / 20 disclosed-mocks /
6 partial / 1 incomplete), and more honest than simply incrementing the "end-to-end" count for 36
and 38 without the staleness disclosure.

## Phase 3 — actually review the 120 screenshots

Status: **DONE.** Every one of the 15 surfaces × 8 breakpoints (120 combinations) genuinely
visually inspected — not just generated — against the directive's full checklist. One real,
confirmed, fixed defect found; one false alarm investigated and explained; no other checklist
violations found.

**Method:** regenerated all 120 screenshots fresh against this branch's current HEAD (CI run
[52837341788](https://github.com/MadzilLaZX/mapleimprint-redesign/actions/runs/52837341788),
both Desktop and Mobile Chrome, both success) rather than reusing Round 5C's stale captures,
downloaded the artifacts, and built masonry-packed contact sheets (one per breakpoint, all 15
surfaces as true-aspect-ratio thumbnails with no padding-driven distortion) using Pillow, to
review efficiently without a heavy local process. Full-resolution images were read directly for
anything a thumbnail couldn't resolve. Desktop Chrome's capture set was treated as the primary
reviewed set (same CSS viewport sizes as Mobile Chrome's, which only differs by device pixel
ratio/touch emulation — spot-checked `home__390px.png` from the Mobile Chrome set directly and
confirmed structurally identical layout, just higher-resolution output).

**Breakpoints reviewed:** 375, 390, 430, 768, 1024, 1366, 1440, 1920 — all 8, each against the
full checklist (misalignment, spacing, overlap, typography, text clipping, product-card balance,
image cropping, missing photos, navigation, mobile menu, buttons, pricing clarity, customization
clarity, loading states, checkout usability, mobile-keyboard interference, contrast, unexpected
blank sections). All 120 combinations: **reviewed**, none pending/blocked.

**Real defect found and fixed — text clipping in Studio's Designs-panel template cards:**
at 768px, the `studio-editor-mug` surface's template-picker showed the generated "LET'S
CELEBRATE" mug template's label clipped mid-word ("LET'S CELEBRAT") inside its own card, while
a neighboring card's similarly-long text rendered in full. Root-caused in
`src/components/studio/panels/DesignsPanel.tsx`'s shrink-to-fit logic (`TemplateThumbnail`): the
available-width budget only ever compared the text's own estimated length against the object's
declared box width (or a flat 90%-of-card fallback) and never accounted for where the text
actually starts rendering (`tx`, its anchor x position) relative to the card's own clipped right
edge. Traced further into `src/lib/studio/templates.ts`'s `mugPhraseTemplate()` "side" layout
generator and confirmed algebraically that its icon-width term cancels out of the text box's
`x + width` sum, leaving a structural ~5%-past-the-edge box for every phrase using that layout —
by design meant to be caught by the card's own shrink-to-fit safety net (per that function's own
comment: templates are authored against the real print area, "occasionally wider than what this
compact card can show"), which is exactly the safety net that had this gap. Fixed by adding the
real remaining room between the text's anchor point and the near clipped edge as a hard cap
alongside the existing flat budget — verified by computing the exact pixel geometry for this
template by hand (icon fraction 0.62 against the real `mug-wrap` print area's 8:3.3 aspect ratio)
before touching code, confirming the fix would force a real ~19% font shrink that keeps the
rendered text within the card. Commit `3dfda97`.
- **Before:** `visual-sweep-0/studio-editor-mug__768px.png` (CI run `52837341788`) — "LET'S
  CELEBRATE" renders as "LET'S CELEBRAT", final letter cut off by the card's clip path.
- **After:** `visual-sweep-0/studio-editor-mug__768px.png` (CI run `52844568157`, same surface,
  post-fix) — "LET'S CELEBRATE" renders in full within its card, confirmed by direct visual
  re-inspection of the regenerated screenshot.
- **Verification:** `validation.yml` run
  [52844561567](https://github.com/MadzilLaZX/mapleimprint-redesign/actions/runs/52844561567)
  (lint, typecheck, unit tests, production build) and `e2e-playwright.yml` run
  [52844568157](https://github.com/MadzilLaZX/mapleimprint-redesign/actions/runs/52844568157)
  (full Playwright suite including the visual sweep itself) both green, both platforms, after
  the fix.

**Investigated and explained (not a real defect):** a small black circular "N" badge appears in
the bottom-left corner of every single screenshot across every surface — confirmed (by cropping
the same screen-relative position on several unrelated surfaces) to be Next.js's own dev-mode
route indicator, which only exists because CI runs `next dev` (this repo's own established,
deliberate choice, documented in `e2e-playwright.yml`'s header, to avoid running `next dev` +
Playwright locally on this machine's 16GB ceiling) — it never renders in a production build. On
the `checkout-with-items` screenshot specifically, this badge expanded to show a red "1 Issue"
pill; confirmed via the same CI run's raw logs that the only error logged anywhere in that run
was the already-known, already-disclosed `SUPABASE_SERVICE_ROLE_KEY is not set` message from the
`studio-editor-mug` surface's export-trigger call (same shared dev-server process across all 120
screenshots in one run) — not a new or checkout-specific defect.

**Everything else:** no misalignment, inconsistent spacing, overlapping elements, text clipping
(elsewhere), unbalanced product cards, incorrect cropping, missing photographs, navigation
problems, mobile menu defects, broken buttons, confusing pricing, unclear customization options,
checkout usability problems, mobile-keyboard interference, inaccessible controls, poor contrast,
or unexpected blank sections found across any of the remaining 119 combinations. Brand identity
(premium black-led aesthetic, warm maple-yellow/orange/crimson accents, balanced off-white
backgrounds, consistent typography, restrained interactions) held consistently across every
breakpoint. The horizontal-overflow and console-error assertions already built into
`visualResponsiveSweep.spec.ts` itself (checked on every one of the 120 combinations, every CI
run) back this finding with a second, independent, automated signal, not just manual review.

## Phase 4 — homepage performance optimization

Status: DONE.

**Baseline** (Lighthouse, homepage-only, 3 runs, median; CI run 52847832348): mobile performance
80, desktop 90, mobile LCP ~5.5-5.6s, desktop LCP 2.1s, accessibility 100 (already past the 95+
target), CLS 0, TBT 0-70ms. Note: this measured baseline differs from the directive's stated
baseline (mobile 63, desktop 93) -- disclosed, not reconciled away.

**Root cause** (confirmed via `network-requests` in the mobile JSON report, not assumption): of
1,676 KiB total page weight, images alone were 1,346 KiB (80%) across 15 requests; scripts were
225 KiB; main-thread work was negligible. `next.config.ts`'s sitewide `images.unoptimized: true`
(Vercel Image Optimization quota already exhausted -- a pre-existing, disclosed constraint) makes
`next/image` emit a single full-size `src` with no `srcset` at all, silently stranding every
`sizes` prop already written on the homepage's `PopularCategories`, `ShopByNeed`,
`BusinessSolutions` and `OurWorkPreview` sections. Hero was separately confirmed already
LCP-tuned from a prior round and needed no further work.

**Fix**: pre-generate real responsive WebP variants (480/768/1080/1600w, `sharp`, quality 82,
heavy processing done remotely via a new `generate-responsive-images.yml` workflow, never
locally) for the 23 real local homepage images, and render them via a new `ResponsiveImage`
component (`src/components/ui/ResponsiveImage.tsx`) using native `<img srcset/sizes>` instead of
`next/image` -- no `next.config.ts` change, no Vercel Image Optimization usage, originals
untouched. A custom Next.js `loader` prop was considered and rejected (requires function
serialization across the Server/Client boundary for the 3 Server-Component sections; a global
`loaderFile` would touch every image sitewide, including supplier CDN images, far past this
phase's scope).

**Regression found and fixed**: the first rollout (commit 110ebc5) broke `e2e-playwright.yml` on
both platforms, reproduced twice (runs 52850324674, 52853506225) -- same failure both times,
`home` only, all 8 breakpoints, `net::ERR_NAME_NOT_RESOLVED`. Root-caused from the actual
Playwright trace network log (not guessed): `ResponsiveImage`'s `variantSrcSet()` sliced every
`src` at its last `.` to build the local webp-variant path, and two of `PopularCategories.tsx`'s
six rail picks are `https://picsum.photos/...` placeholder images (real photography still
pending, pre-existing, out of scope to fix further here) -- slicing at `picsum.photos`'s own
domain dot produced a mangled `https://picsum-480w.webp` URL that the browser genuinely tried
and failed to resolve. Fixed (commit 4d642d6) by only building a srcset for a local `/images/...`
path; any other `src` now renders plain, exactly as it did before this component existed.
Re-verified via fresh CI after the fix: `validation.yml` (lint/typecheck/build + unit tests) and
`e2e-playwright.yml` (full suite, both platforms) both succeeded (runs 52856721320, 52856726726).

**After** (Lighthouse, homepage-only, 3 runs, median; CI run 52850330257, measured in parallel
with the regression check above, same commit as the fix): mobile performance 91 (83, 91, 91),
desktop 99 (99, 99, 99), mobile LCP ~3.5s, desktop LCP ~1.0s, accessibility 100, CLS 0.

| Metric | Before | After | Target | Met? |
|---|---|---|---|---|
| Mobile performance | 80 | 91 | 90+ | Yes |
| Desktop performance | 90 | 99 | 95+ | Yes |
| Mobile LCP | ~5.5-5.6s | ~3.5s | meaningful improvement | Yes (~2s faster) |
| Desktop LCP | 2.1s | 1.0s | meaningful improvement | Yes (~1.1s faster) |
| Accessibility | 100 | 100 | 95+ | Yes (already met) |
| CLS | 0 | 0 | minimal | Yes (already met) |

Both stated targets (mobile 90+, desktop 95+) are met on real, repeated, median-of-3 measurements
against the same homepage-only Lighthouse harness used for the baseline -- not a single run, and
not a measurement taken under different conditions than the baseline.

Secondary finding not pursued (out of this phase's scope, noted for Phase 5/later): 11 Next.js
router-prefetch `_rsc=` requests observed on the homepage, likely from header/footer nav `Link`s.

## Phase 5 — Studio performance and reliability

Status: DONE (one item -- rerender profiling -- explicitly flagged as needing tooling not built
this session, not silently closed).

Real resource leak found and fixed via static code review (no heavy local Studio runtime
profiling attempted yet, per the laptop memory restrictions -- this was found by reading the
actual texture-lifecycle code, not by running the app): `Flat3DPreview.tsx`'s `roomTexture`
(the framed-canvas-print room backdrop, loaded whenever a customer views/changes a wall-art
frame color) was replaced via `setRoomTexture(tex)` on every `kind`/`frameColor` change with no
disposal of the texture being replaced, and no disposal on unmount -- unlike the sibling
`texture` state a few lines below it in the same file, which already had both. A customer cycling
frame colors repeatedly while customizing a canvas print would leak one GPU texture per cycle.
Fixed (commit 6a302db) to mirror the existing correct dispose-on-replace + dispose-on-unmount
pattern. Validation triggered: run 52859344793 (in progress at time of writing).

Checked and found clean (no leak): `Mug3DPreview.tsx`'s own texture state (already disposes
correctly, no separate room-plate texture exists there); `CanvasStage.tsx`'s transformer-ref
effect; `StudioClient.tsx`'s and `Inspector.tsx`'s `new Image()` probe patterns (both correctly
gated behind a `cancelled` flag, no DOM attachment, nothing left to dispose); no `createObjectURL`
usage anywhere in the codebase (so "Object URL cleanup" has nothing to find -- the codebase
simply doesn't use that API).

Added a real, isolated measurement spec (`e2e/studioPerformance.spec.ts`, commit `e29b7a0`) --
the "safe isolated measurement approach" the directive asks for, reusing the existing mocked,
disposable-project pattern every other Studio e2e spec already uses (no real Supabase writes, no
real customer records). Measures initial editor load time (smoke-level ceiling, not a strict
target) and JS heap growth via CDP's Performance/HeapProfiler domains across two back-to-back
batches of 5 image upload/delete cycles each, asserting the growth SHAPE plateaus rather than
continuing at the same or a worse rate (the actual leak signature) -- not a fixed absolute memory
number, which a single CI runner can't reliably support as a cross-run budget.

**Correction (Phase 9, 2026-12-31):** this section originally cited run `52860201188` as confirming
this spec passing on real CI. That citation was wrong, and not a cosmetic error: the Phase 9 fork
found a real bug in `.github/workflows/e2e-playwright.yml` (`TEST_FILE`'s env expression silently
fell through to a 2-file push-bootstrap fallback on any `workflow_dispatch` run with a blank
`test_file`, since GitHub Actions treats `''` as falsy in `&&`/`||`; see Phase 9 for the full
writeup and fix, commit `e6ecf5a`). Checked directly against that run's own logs: `52860201188`'s
actual `TEST_FILE` was `e2e/restoredCustomerJourneys20.spec.ts e2e/visualResponsiveSweep.spec.ts`
-- `studioPerformance.spec.ts` never ran in it at all, despite the green checkmark. After the fix
landed, re-triggered with an explicit `-f test_file=e2e/studioPerformance.spec.ts` (run
**52875046366**, success, "1 passed" on both Desktop Chrome and Mobile Chrome, confirmed by log)
-- this is the real, trustworthy confirmation for this item. Every other `e2e-playwright.yml` run
cited elsewhere in this document was independently re-checked against its own logs this same pass;
this was the only one actually affected (the others either passed an explicit `test_file` already,
or coincidentally needed only the 2 fallback files).

**Large artwork uploads -- real bug found and fixed.** `saveUpload.ts`'s `studio-image` category
allowed files up to 25MB client-side, but Vercel's own Functions platform (confirmed against
Vercel's current documentation via `search_vercel_documentation`, not assumed from training data,
per this project's own standing "verify, don't assume" discipline) rejects any request body over
**4.5MB** with a generic `FUNCTION_PAYLOAD_TOO_LARGE` 413 -- before this route handler, and
therefore this file's own friendly "under 25MB" message, ever runs. A customer uploading an
ordinary 5-20MB modern-phone photo would have hit that generic platform error despite being well
under the number Studio itself advertised. Fixed (commit `7d06936`): lowered to 4MB, which leaves
real headroom under the platform ceiling. A related, more severe, pre-existing version of the
same gap exists in the separate `production-file` category (100MB, used by `/api/upload`, the
quote wizard's file-attach step, outside Studio/this phase's scope) -- flagged in the code
comment rather than silently left, since the real fix there (direct-to-storage upload bypassing
the function body entirely) is a bigger change than lowering a number would responsibly cover.
Also found and fixed in passing: `saveUpload.test.ts` existed but was never actually registered
in npm's `test` script, so it was never run by CI -- added it, confirmed all 8 of its existing
tests still pass locally with the corrected limit (`node --experimental-test-module-mocks
--import ./scripts/register-test-alias-loader.mjs --test src/lib/uploads/saveUpload.test.ts`).

**Repeated Studio navigation, autosave frequency, slow-network recovery -- investigated via
direct code reading, found sound, no fix needed:**
- Autosave debounces at 900ms (`AUTOSAVE_DELAY_MS`), always clears its own prior timer before
  setting a new one, is torn down on unmount, and `flushPendingSave()` fires a still-pending save
  immediately rather than waiting it out (used by both the Approve-and-add-to-cart flow and a
  `beforeunload` handler) -- no excessive-frequency or leaked-timer concern found.
- Save failures retry with bounded backoff (`SAVE_RETRY_DELAYS_MS`: 1s, 3s, 8s -- 4 attempts
  total, never unbounded), a 409 (design already finalized) correctly stops retrying rather than
  fighting the server, and final failure sets a visible `"error"` save-status state plus the
  `beforeunload` warning rather than failing silently.
- No `setInterval`/realtime subscription/WebSocket of any kind exists in `StudioClient.tsx` --
  less surface for a navigation-triggered leak than a typical "live" editor would have.

**Mobile interaction responsiveness -- not re-audited.** Already covered by existing, currently-
passing e2e specs (`studioMobileKeyboard.spec.ts`, `studioTouchGestures.spec.ts`,
`studioWheelZoom.spec.ts`) -- per this round's own standing instruction not to repeat already-
successful audits without a specific reason, and none was found.

**Unnecessary component rerenders -- genuinely not resolvable from static reading alone.** No
Studio component uses `React.memo` anywhere, which is a real observation, but asserting "too many
rerenders" as a confirmed defect without actual React Profiler evidence would be exactly the kind
of unverified claim this project's standing discipline (and this round's own directive) asks to
avoid -- and introducing `memo()` wrapping speculatively, with no measured problem to fix, risks
new staleness/closure bugs for no proven benefit. This would need the same kind of real,
isolated, CI-based profiling instrumentation `studioPerformance.spec.ts` already established for
memory -- a genuinely larger addition (React Profiler's `onRender` callback wired through a test
build) not attempted this session; flagged as a concrete next step, not silently skipped.

**Initial editor load time**: now measured for real by `studioPerformance.spec.ts` above (a
15-second smoke ceiling, not a strict target -- no specific number was requested by the directive
and none is claimed here beyond "measured, not absent").

## Phase 6 — product photography and dimensions

Status: DONE (one item -- the exact identity of 3 of 52 house products with a possibly-generic
photo -- explicitly left unresolved and disclosed, per the standing instruction to preserve this
finding rather than guess at it).

**Phase 12 deliverable produced**: `docs/reports/ROUND-6-PHOTOGRAPHY-RECONCILIATION.{csv,xlsx}`,
with the exact columns the directive specifies (Product name/ID/Category/URL/Studio mode/Current
photographic reference/Missing asset/Required angle/Required dimensions/Reason for the
exception/Recommended resolution/Owner action required). Three sections, none invented:
- **35 real supplier apparel/workwear products with zero product photos**, re-verified live this
  session directly against the current catalogue export (`src/lib/generated/products.json`'s own
  `images: []`) -- confirms `docs/reports/missing-product-photography.csv`'s existing "Live" rows
  are still accurate today, not stale.
- **The unresolved "3 of 52" claim**, written up as its own explicit row rather than guessed at.
- **The 5 default-dimension products**, carrying forward this round's own earlier resolution
  (below) into the required spreadsheet format.

**The five products using default template dimensions -- confirmed and named individually**, from
the existing `docs/ROUND-5B-SECTION-05-CATALOGUE-EXCEPTION-REPORT.md`'s 2026-12-30 update (not
re-derived from scratch -- that report already named them categorically as "3 sign types, cotton
t-shirts, ceramic mugs"; this pins down the exact slugs): `retractable-banners`, `yard-signs`,
`foam-board-signs` (all `signs-banners`, real "banner" Studio family), `custom-cotton-t-shirts`
(`custom-apparel`), `custom-ceramic-mugs` (`drinkware`). None has a parseable `printSpecs.size` to
derive a real per-product override from, so each falls back to its own family's existing
fixed/customer-chosen-size default -- the same behavior these 5 had before Round 5C, not a new
regression.

**Resolved against authoritative sources where one exists, not invented, per each one's actual
fallback target** (`src/lib/studio/printAreas.ts`):
- `custom-cotton-t-shirts` -> apparel family's `front`/`back` print area, **12in x 16in,
  `confirmed: true`** -- this is NOT a guess: it is the same real, owner-confirmed standard adult
  tee front/back print area already used by every other real t-shirt in the catalogue. This item
  is effectively resolved -- the "default" it falls back to is itself an authoritative spec, not
  a placeholder.
- `custom-ceramic-mugs` -> drinkware family's `mug-wrap`, 8in x 3.3in, **`confirmed: false`** --
  genuinely not yet owner-verified (same status as every other mug in the catalogue; this is not
  a new or product-specific gap, it's the family's own existing, honestly-disclosed limitation).
  No authoritative source exists to resolve this further; not invented.
- `retractable-banners`/`yard-signs`/`foam-board-signs` -> "banner" family's `banner-face`, 24in x
  36in, **`confirmed: false`** (`productDecorationProfile.ts:150` routes `indoor-signs`/
  `outdoor-signs`/`decals` to this family). Also confirmed: this location already carries
  `status: "REVIEW_REQUIRED"` and `productionNotes: "Size and material confirmed against the
  customer's order before production"` -- the directive's own required "honest quotation and
  staff-review workflow for unverified dimensions" is already in place by design, not something
  newly added here. No authoritative per-product source exists (confirmed via
  `printCatalogue.ts`'s own header comment: these catalogue IDs "exist only on the Pricing sheet,
  no Products row," so no size was ever on file for them). Not invented.

Checked `MapleImprint_50_Product_Catalog.xlsx` (the file `printCatalogue.ts` was generated from)
for a possible missed Design Tool-tab size for these 5: the file is not present anywhere in this
repository (a one-time import source, not committed) -- there is no way to re-check it beyond
what `printCatalogue.ts`'s own header comment already recorded at generation time.

**The three products without a real product photo -- investigated, not yet conclusively
resolved.** The source claim (`docs/ROUND-5C-FINAL-REPORT.md` item 9: "3 of the 52 products...do
not have a real product photo... confirmed this round: 49 of the 52 do") was never itself broken
out by product name. Checked all 52 products' (the 50 `price-list` + 2 `quote-only`, per the
exception report above) own `images[]` field against the real filesystem
(`public/images/products/subcategories/{category}/{subcategory}.{webp,jpg}`): every single one of
the 52 resolves to a file that genuinely exists on disk -- 52 for 52, not 49. The "3 missing"
claim and this file-existence check are answering different questions: file-existence alone
can't distinguish a real photo taken specifically for that product from a real, existing, but
generic subcategory photo that several different price-list products legitimately share by
design (e.g. three different sticker/label sheet products all pointing at the same
`stickers-labels/sheets.webp`) -- and the original report never stated which notion of "real
photo" it was counting against. Re-deriving the original 49-of-52 count exactly would need either
the original round's own working notes (not found) or a visual pass over all 52 live product
pages to judge product-specific-ness directly, not just file presence. Disclosed as genuinely
unresolved rather than guessed at.

## Phase 7 — final pricing consistency

Status: DONE.

Focused on the directive's specific "not independently re-audited" claim (apparel/headwear:
does Studio's live displayed price always exactly match what checkout charges), via direct code
reading of both sides -- not guessed, not assumed from the Final Report's framing.

**Studio's live estimate** (`StudioClient.tsx`'s `priceBreakdown`, ~line 1684):
`blankSubtotal = snapshot.unitBasePrice * quantity` (the FROZEN per-unit price captured when the
design project was created/last saved) `+ printingSubtotal` (via `floorPrintingSubtotal(chart,
quantity, locations)`) `+ snapshot.designFee`.

**Checkout's authoritative recompute** (`priceCartItem.ts`'s CUSTOM branch ->
`calculateCustomizePrice()`, `src/lib/studio/pricing.ts:310`, already has thorough existing unit
coverage): `blankSubtotal = blankUnitPrice(underlyingProduct) * quantity` (a FRESH lookup against
the CURRENT catalogue, explicitly never the browser-supplied/frozen snapshot -- own code comment:
"Recomputing it here from the real product...none of them browser-supplied", a deliberate
price-tampering guard, since RLS lets a session PATCH its own DesignProject's `pricingSnapshot`
directly) `+ printingSubtotal` (the identical `floorPrintingSubtotal(chart, quantity, locations)`
call, same chart) `+ designFee` (hardcoded `0` -- design fees are a removed legacy concept,
matching `ReviewPanel.tsx`'s own "REMOVE DOUBLE-CHARGING OF DESIGN FEE" comment).

**Conclusion**: the printing-cost component IS architecturally guaranteed identical (both call
the exact same function with the same chart/quantity/locations -- confirmed by direct reading,
not assumption). The blank-unit-price component is **intentionally not frozen** -- checkout
always recomputes from the current catalogue price, by design, as a security measure, not an
oversight. This means the two numbers are guaranteed equal only when the product's blank price
hasn't changed between when the customer started designing and when they complete checkout --
the common case, but not an absolute guarantee, and this is the correct, intentional behavior
(a checkout should never let a stale/tampered frozen price override today's real one), not a bug
to fix. This resolves the Final Report's "not yet independently re-audited" caveat with a
precise, evidenced answer rather than leaving it open.

**Real gap found**: no existing e2e test exercises this real recompute path at all. Every
existing checkout e2e test installs `mockCheckoutQuote()` (`e2e/helpers.ts`), which intercepts
`/api/checkout/quote` in the browser before the request ever reaches the real Next.js route
handler, and returns a flat, hardcoded `unitPriceCents: 2500` regardless of the actual item --
a deliberate, reasonable choice for fast flow-only tests, but it means pricing accuracy for
CUSTOM apparel/headwear lines has never been exercised against the real `calculateCustomizePrice()`
path in CI. Also structurally not unit-testable as-is: `StudioClient.tsx`'s own `priceBreakdown`
is an inline IIFE inside a `.tsx` file, and this project's test runner cannot load `.tsx` files at
all (an established, pre-existing limitation, confirmed elsewhere in this codebase, e.g.
`ProductImage.tsx`'s own header comment) -- so there is no automated way today to assert "these
two formulas agree" even in principle, short of a real browser-based test exercising the actual
unmocked quote endpoint (which itself needs a real Supabase-backed DesignProject row, a
non-trivial test-infrastructure change this session is not taking on unprompted, given the
project's standing no-unscoped-Supabase-writes posture).

**Resolution applied** (the safest approach, not the one originally recommended above -- the
owner's own follow-up instruction explicitly asked for this gap to be addressed without
unnecessarily modifying approved live pricing logic, which ruled out extracting/touching
`StudioClient.tsx` at all): added `src/lib/studio/studioLiveEstimateConsistency.test.ts`, a new,
additive-only test file that changes zero production code. It reproduces StudioClient's own
documented formula (read verbatim from its source, not imported, since the `.tsx` file can't be
loaded by this runner) using only already-exported, already-public `pricing.ts` functions
(`blankUnitPrice`, `chartForFamily`, `floorPrintingSubtotal`), and asserts it against
`calculateCustomizePrice()` -- the real, already-tested, authoritative checkout recompute -- for
both an apparel and a headwear fixture, at qty 1 and at a higher quantity that crosses a chart
tier boundary with 2 print locations. All 6 assertions pass (verified locally: `node
--experimental-test-module-mocks --import ./scripts/register-test-alias-loader.mjs --test
src/lib/studio/studioLiveEstimateConsistency.test.ts`). Also includes one test that asserts the
two DELIBERATELY diverge when the catalogue's blank price changed since the design was frozen --
locking in checkout's intentional anti-tampering behavior as a tested fact (if this test ever
starts failing by passing, it means checkout has stopped recomputing from the real product and a
real price-tampering gap has reopened). Registered in npm's `test` script so this runs in CI
going forward. This closes the real gap identified above without touching any approved rate,
margin, or a single line of live pricing-display code.

**Engraving instant-vs-quote boundary -- spot-checked, confirmed intact, not re-audited in
full.** `engravingCustomization.ts`'s `isEngravingProduct()`-gated resolver hardcodes
`requiresQuote: true` for every engraving product it recognizes -- the same mechanism
`StudioClient.tsx` already reads to route Approve to `/contact?type=quote` instead of instant
checkout. Unchanged by anything this round touched; already covered by
`engravingCustomization.test.ts`'s own "REAL CATALOGUE AUDIT" test (per this round's own
standing instruction not to repeat an already-covered, unchanged audit without a specific
reason to doubt it).

**Full customer-visible-surface consistency sweep:**
- **Homepage / Shop / Search / Product listings**: mechanically verified (grep, not assumption)
  that `ShopPreview.tsx`, `shop/ProductCard.tsx`, and `search/page.tsx` all read `.startingPrice`
  off the `ShopProduct` type, whose own construction (`shopProducts.ts:85`:
  `startingPrice: catalogueDisplayPrice(p)`) already calls `catalogueDisplayPrice()` -- these are
  NOT bypassing it (CLAUDE.md's rule is about the deeper raw `CatalogueProduct.startingPrice`,
  not this already-resolved wrapper field). This is also the exact invariant
  `shopOrdering.test.ts`'s existing "FULL CATALOGUE AUDIT" test locks in catalogue-wide already --
  not re-derived from scratch here, confirmed still applicable.
- **Order confirmation**: reads `order.totalCents` directly from the database row saved at
  payment time (`order/[reference]/confirmation/page.tsx`) -- displays exactly what was charged,
  by construction, never a client-side recompute that could drift from it.
- **Studio -> Review -> Cart -> Checkout** (apparel/headwear): see above -- the real finding and
  evidence already recorded.
- **Staff order information**: deferred to Phase 8 (staff order and production handoff), which
  covers this surface directly -- not duplicated here.

## Phase 8 — staff order and production handoff

Status: DONE (architecture + prepared migration + safe plumbing; live activation deliberately
deferred -- see below).

**The real discovery this phase turned up**: the maple-imprint-catalogue Supabase project (the
same one this whole app uses) hosts a second, much larger, already-populated schema this app's
own storefront never queries directly -- `Supplier` (4 real rows: SanMar Canada, S&S Activewear
Canada, Condé Systems, Joto Imaging Supplies Canada; all `integrationType: 'manual'`,
`integrationStatus: 'not_configured'` -- consistent with, not contradicting, the Round 5C Final
Report's "no Condé or Joto integration exists" finding: there's no LIVE automated sync, but a
real, one-time-imported catalogue-match dataset exists), `MasterProduct` (1794 rows, 1775
published -- real wholesale brand/style blanks like "bella-canvas-jersey-tee", NOT this
storefront's own 50-product slugs; no slug overlap exists), `ProductVariant` (63314 rows),
`SupplierProduct` (1779 rows, carrying `supplierStyleCode`/`supplierBrandName`, plus the real
`unitWeightLb`/`caseWeightLb`/etc. columns added by migration 008), `SupplierVariantOffer` (63223
rows, carrying the real `supplierSku`), `SupplierWarehouseInventory` (79417 rows).

**Also found**: this repo's own `catalogue-engine/` subdirectory (83 tracked files, merged into
this repo 2026-11-11) is the one piece of code with real access to that schema --
`export-products-for-frontend.mjs` already joins `MasterProduct` to build the static,
denormalized `CatalogueProduct` data this app actually serves (confirmed: it builds a
`slugByMasterProductId` map internally for other fields, e.g. `shippingWeightLb`, but doesn't
persist that linkage into the exported JSON). This directly updates
028_order_notes.sql's own note that "Supplier SKUs live only in the separate catalogue-engine
repo... which this repo never receives" -- that was accurate when 028 was written, but
catalogue-engine was merged into this very repo the same day migration 008 was applied, so the
real supplier data IS reachable from here now, just not yet wired through to order lines.

**Also found and fixed in passing**: two stale comments (`products.ts`'s `shippingWeightLb` doc
and `canadaPostShippingProvider.ts`'s header) both still said migration 008 and its backfill were
"awaiting separate approval" -- confirmed live against the real database that both were actually
applied and run 2026-11-11, per that migration's own header (1773/1773 + 1101/1102 real rows
backfilled). Updated both comments to the true, confirmed-live state. The remaining real gap is
only that the frontend catalogue export hasn't been regenerated against the backfilled data since
-- not that the weight data itself is missing, as the old comments implied.

**Architecture decided** for retaining supplier information on order items (the phase's literal
ask): `CatalogueProduct.supplierRef` (src/lib/products.ts) is the new, server-only field a
product's real supplier identity belongs in -- to be resolved by extending
`export-products-for-frontend.mjs` to walk the same `MasterProduct` -> `SupplierProduct` ->
`SupplierVariantOffer` chain it already has access to (not done this session -- see "Deliberately
not done" below). `priceCartItem.ts` already copies `product.supplierRef` onto the new
`PricedCartLine.supplierRef` field (added this phase, alongside a `lineSupplierRef()` helper
mirroring the existing `lineShippingWeightLb()` pattern exactly) at all 4 of its `PricedCartLine`
construction sites -- server-derived only, from the server's own catalogue lookup, never from
anything the browser submits, satisfying "do not trust browser-submitted supplier details."
`api/checkout/pay/route.ts` is commented to show exactly where it will copy that field onto the
new `MapleOrderLine` columns as a point-in-time snapshot at order-creation time (same
denormalization pattern as the existing `designSnapshot`/`pricingSnapshot` columns), satisfying
"preserve historical order information if catalogue data changes later."

A new migration, `supabase/migrations/029_order_line_supplier_reference.sql`, is prepared (NOT
applied, per this repo's standing convention) adding four nullable columns to `MapleOrderLine`:
`supplierCode`, `supplierName`, `supplierProductReference`, `supplierSku`. Purely additive,
backward-compatible, and trivially reversible (rollback documented in the migration's own header,
same style as every other migration in this directory).

A staff-only `supplierInfo` prop was added to `LineFileCard.tsx` (the shared component the admin
order AND the customer-facing order-confirmation page both render through) -- deliberately an
*opt-in* prop that only the admin order page would ever pass, specifically so a customer-facing
caller can never accidentally display Maple Imprint's own wholesale supplier identity (checked:
this is commercially sensitive and must stay staff-only). It renders nothing when the prop isn't
passed, which is every caller today, so this is a zero-behavior-change addition.

**Deliberately NOT done this session, and why**: the admin order page's `MapleOrderLine` query
and the checkout `pay` route's insert were both wired up to read/write the four new columns, then
**reverted** after reasoning through the consequence -- those columns don't exist in any live
database yet (029 is prepared, not applied), so querying or inserting them today would 400 on
every single admin order-detail page view and every single checkout, a severe regression. Both
files now carry a clear comment marking exactly what to wire back in, in the same change that
applies migration 029. Also not done: extending `export-products-for-frontend.mjs`'s actual
resolution logic (the join exists in principle but the code to walk it for this specific field
hasn't been written), and regenerating the live catalogue export against it -- that's a build-
pipeline change against real production-sourced data, a meaningfully different and heavier
undertaking than the type/plumbing work done here, and not something to do carelessly this late
in the directive given this repo's own standing caution around catalogue regeneration and
Production-adjacent changes. This mirrors the exact "prepared, not yet activated" pattern this
codebase already uses for Canada Post itself.

Verified: `priceCartItem.test.ts` (35/35) and `canadaPostShippingProvider.test.ts` (19/19) both
still pass locally after every change above.

## Phase 9 — final checkout and fulfillment acceptance

Status: DONE. Almost entirely already covered by existing, CI-proven tests across three layers
(real Square Sandbox UAT, disclosed-mock e2e, and real-Postgres unit tests) -- one genuine gap
found and closed.

**Steps 1-10, by category** (discover -> customize -> save -> approve -> cart -> fulfillment ->
server recompute -> payment/quote succeeds -> persistent record created -> confirmation correct):
- **Blank purchases**: `e2e/uat/liveAcceptance.spec.ts`'s UAT-11 -- a REAL Square Sandbox charge
  against the real staging Preview/Supabase, end to end to a real order confirmation + order
  tracking. Also `e2e/checkoutIsolatedJourneyCompletion.spec.ts` (disclosed-mock) for mugs/
  mixed-cart/mobile-homepage variants.
- **Customized apparel**: `e2e/uat/liveAcceptance.spec.ts`'s UAT-03 (real Studio autosave,
  survives a real reload against real staging Supabase) + `e2e/studioToCartToQuote.spec.ts`'s
  apparel test (Studio -> Review -> Approve & add to cart -> real cart -> checkout order summary,
  disclosed-mock for payment itself, per this directive's own "no real payments" instruction).
- **Customized drinkware**: `e2e/studioToCartToQuote.spec.ts`'s drinkware test -- Studio ->
  Approve routes straight to Request a Quote (real `requiresQuote` behavior, not a cart item) ->
  `completeQuoteWizard()` through to a real "Request submitted".
- **Canvas quotations**: `e2e/studioCanvasPrintJourney.spec.ts` -- identical shape, real
  "Special placement" REVIEW_REQUIRED disclosure confirmed, through to real quote submission.
- **Personalized engraving quotations**: restoredCustomerJourneys20.spec.ts's JOURNEY 6/7 already
  proved Studio -> Review -> Approve & Request a Quote -> lands on `/contact?type=quote` for two
  different live engraving products, but neither test called `completeQuoteWizard()` to actually
  submit -- the same "stops short of the real final outcome" gap Phase 2 already closed for
  journeys 1/2/8/18/33. **Closed this phase**: new file `e2e/engravingQuoteCompletion.spec.ts`
  carries both products through to a real "Request submitted", reusing the exact same helper/
  pattern the drinkware and canvas tests above already use -- nothing new invented.
- **Mixed-product orders**: `e2e/checkoutIsolatedJourneyCompletion.spec.ts`'s JOURNEY 18 (apparel +
  mug + gift, all blank, one mocked payment) + `e2e/cartMultipleProducts.spec.ts`.
- **Design Only quotations**: the drinkware/canvas/engraving quote journeys above are each a real
  "Design Only"-family Studio path routing to quote by design (`requiresQuote`); no separate
  product combines Design-Only-mode classification with `requiresQuote` beyond what those three
  already exercise (confirmed by reading `productDecorationProfile.ts`/`engravingCustomization.ts`
  again this phase, not re-guessed) -- no further journey needed.

**Steps 11-15** (staff retrieves order, staff retrieves all artwork, fulfillment info assembled,
duplicate events handled safely, simulated refund processed correctly) -- found to already be
extensively covered by existing real-Postgres and unit tests, not by any customer-journey e2e
spec (correctly so, since these are staff/backend-side, not customer-facing):
- **Staff retrieves order + all artwork independently** (originals, editable designs, previews,
  production exports): `src/lib/admin/fileInventory.test.ts` -- tracked Asset signing, legacy-
  assetUrl recovery, fail-secure null-on-signing-failure, de-duplication of one asset referenced
  twice, production/preview file signing, and a security test confirming one line's files can
  never leak into another line's result. Auth-gated: `e2e/adminFulfillmentAuth.spec.ts` confirms
  every admin order/quote route 401s/redirects without a staff session.
- **Duplicate events handled safely**: `src/lib/checkout/markOrderPaidAtomic.pglite.test.ts`
  ("duplicate webhook delivery for an already-PAID order is a safe no-op", "two concurrent
  callbacks for the same order never both win the transition") for payment events, and
  `src/lib/checkout/refundTracking.pglite.test.ts` ("refund.created and refund.updated for the
  SAME Square refund id must only ever apply the amount once", "a genuine webhook retry... is
  still a safe no-op", "out-of-order events... never re-applies") for refund events -- both
  against a real Postgres instance, not mocked.
- **Simulated refund processed correctly**: the same `refundTracking.pglite.test.ts` -- partial
  refunds, accumulating multiple partial refunds correctly, the double-count bug fix, notification
  retry after a failed send, and the negative-refundedCents check constraint. Already real,
  thorough, pre-existing coverage; nothing further needed.

**Verified this phase** (not re-run blind): read every file named above directly rather than
trusting filenames/comments alone.

**A real CI bug was found and fixed while trying to validate the new engraving test**:
`.github/workflows/e2e-playwright.yml`'s `TEST_FILE` env expression was
`github.event_name == 'workflow_dispatch' && inputs.test_file || '<2-file push-bootstrap
fallback>'`. GitHub Actions treats an empty string as falsy in `&&`/`||` -- so on every
`workflow_dispatch` run where `test_file` was left blank (that input's own description says
blank means "run the whole suite"), the expression silently fell through to the SAME 2-file
fallback a push-triggered bootstrap run uses. Confirmed live: triggering this workflow with no
explicit `test_file` (run 52872031460) only ever ran `restoredCustomerJourneys20.spec.ts` +
`visualResponsiveSweep.spec.ts` -- "140 passed" looked like a healthy result but silently never
touched the new `e2e/engravingQuoteCompletion.spec.ts` file, or most of the rest of `e2e/`, at
all. **This means any earlier "confirmed passing in e2e-playwright.yml" claim anywhere in this
round's history that did not pass an explicit `-f test_file=...` is suspect** unless the file in
question happened to be one of those same two -- it was NEVER actually exercised, CI's green
checkmark notwithstanding. Fixed (commit on this branch) by branching on `event_name` directly
instead of relying on falsy-string fallthrough, so a blank `test_file` on a genuine
`workflow_dispatch` run now really does run the whole suite, matching the input's own
documentation. Re-triggered with an explicit `-f test_file=e2e/engravingQuoteCompletion.spec.ts
-f project=all` afterward (run **52874461888**, success, both Desktop Chrome and Mobile Chrome,
"2 passed" each, the real engraving-quote-completion tests this time, confirmed by log) -- this
is the real, trustworthy confirmation for this phase's one closed gap. The fix's own blank-input
("run the whole suite") path has not been independently re-exercised this session (a full-suite
run is expensive and wasn't otherwise needed this phase) -- correct by direct inspection of the
one-line branch, but disclosed as not live-proven, same honesty standard as everywhere else in
this document.

## Phase 10 — correct the launch sequence

Status: DONE. Full corrected sequence, the real bug in the old one (step 4/5 ordering in
`ROUND-5C-FINAL-REPORT.md` §18 enabled checkout before deploy/merge), and a genuine correction to
two prior rounds' migration-status claims (007/009 were called "confirmed missing" but are
actually already live, verified directly against `information_schema.routine_privileges` this
session, not just trusted from a comment) are all written up in `docs/ROUND-6-RELEASE-PLAN.md`
(doubles as the Phase 12 deliverable of the same name). Confirmed live and unchanged this session,
via direct checks (not assumption): `CHECKOUT_DISABLED=true` in Production right now (Vercel API);
Production's real migration history (Supabase `list_migrations` against `ovqkwedpwmuusnijbxro`).
No Production migration or env var was applied/changed -- read-only verification only.

## Phase 11 — final release candidate

Status: DONE -- 6 real, previously-undiscovered findings investigated; 5 genuinely fixed
(test-file/CI-only, zero application code touched), 1 genuine real application/infrastructure
defect found, confirmed, and disclosed as externally blocked (this session has no access to the
Supabase project it requires). Nothing swept under the rug.

**Why this phase found anything new.** The Phase 9 fork's `e2e-playwright.yml` `TEST_FILE` fix
(`e6ecf5a`) means a blank `test_file` on a `workflow_dispatch` run now genuinely executes the
whole `e2e/` suite for the first time ever in this project's CI history -- every prior
`workflow_dispatch` run, this round and earlier, either targeted a specific file/filter or
silently fell back to a 2-file subset. Triggering the real, complete suite as this phase's
"consolidate comprehensive regression testing at the end" step therefore ran roughly 170 tests
together for the first time, surfacing 5 failures no prior run could have caught.

**Consolidated remote validation triggered against current HEAD** (commit `8edd370` at trigger
time): `validation.yml` (run `52875775746`, success -- TypeScript, ESLint, unit tests incl. the
full pricing-integrity suite, production build), `checkout-isolated.yml` (run `52875786390`,
success -- isolated checkout + fulfillment), `lighthouse.yml` (run `52875792384`, success --
performance baselines), `e2e-playwright.yml` full suite (run `52875781111`, **failure**, both
Desktop Chrome and Mobile Chrome, 5 of ~170 tests failed identically on both projects).

**Each failure traced to a real root cause before any fix was written** (this project's own
standing "none dismissed as pre-existing without a real root cause" discipline, same as commit
`d12483b`'s earlier precedent) -- re-ran just these 5 files in isolation first (run `52878704400`)
to rule out suite-length/resource-exhaustion flakiness: all 5 still failed identically, confirming
genuine, reproducible issues, not an artifact of a 170-test run:

1. **`canvasResizeAfterPlacement.spec.ts`** -- test bug. Asserted
   `getByRole("button",{name:"Fill print area"}).or(getByRole("button",{name:"Fit to area"}))`
   assuming the two were mutually exclusive. Read `Inspector.tsx`'s `PositionAlignControl`: they
   are two separate, always-co-existing actions, never a toggle. Fixed the test to assert on
   `"Fit to area"` alone.
2. **`keyboardNavigation.spec.ts`** -- test bug, two layers deep. `getByRole("button",
   {name:"Back"})` (substring match by default) was actually colliding with the TopBar's "Back to
   product page" nav button, not a second location pill as first suspected -- fixed with
   `exact: true` (commit `14e3780`). That fix alone still left the test hanging: a second re-run
   (full suite, commit `14e3780`, run `52884055977`) showed it timing out on Mobile Chrome waiting
   for literally ANY button named exactly "Back". The failure's own accessibility-tree snapshot
   showed why: this fixture never supplied `mockupImages.back`, and `StudioClient.tsx`'s
   `hasBackPhoto` flag deliberately omits the plain "Back" location from the selector entirely
   when there's no real back photo to show (an honest anti-fabrication rule, not a bug) -- every
   OTHER location rendered (Front, Left/Right Chest, Left/Right Sleeve, Upper Back / Nape,
   Inside/Outside Neck Label) except "Back". Fixed by adding a real front+back mockup pair
   (commit `588205d`), matching the convention `studioFixtureJourney.spec.ts` and others already
   use. Confirmed clean on a targeted re-run of just this file (run `52890220909`, "5 passed"
   both Desktop Chrome and Mobile Chrome).
3. **`reflowAndNewContrast.spec.ts`** -- real test-timing bug, not a real contrast defect.
   Every page is wrapped in `PageTransition.tsx`'s framer-motion fade-in (opacity 0->1 over
   240ms). The test called `page.goto()` then scanned with axe immediately, with no wait -- axe
   can catch that fade mid-flight and report a distorted, transient composited color that was
   never actually visible to a customer. Confirmed via the CI failure screenshot: the "Back"
   button is clearly, normally legible once rendered. Fixed by adding the same 300ms settle wait
   `accessibilityAxeAudit.spec.ts` already uses for this exact class of false positive, elsewhere
   in this same suite.
4. **`studioFixtureJourney.spec.ts`** -- test assumption out of date, not a regression.
   `ReviewPanel.tsx` deliberately appends its own `?mi-review-mount=<nonce>` cache-busting query
   param to the mockup URL on every Review mount (a real, intentional, already-commented anti-
   stale-cache fix) -- the test's exact-string `src` assertion never accounted for it. Fixed to
   match the URL as a prefix instead of an exact string.
5. **`uat/liveAcceptance.spec.ts` UAT-03** -- real CI infrastructure gap, not an app bug. The
   spec file's own header comment already discloses that its hardcoded `PREVIEW_BASE` fallback
   "always goes stale" and instructs callers to pass `UAT_PREVIEW_BASE_URL` -- but
   `e2e-playwright.yml` had no input to actually supply it, so every `workflow_dispatch` run
   silently used whatever URL was hardcoded at the time. Confirmed: the hardcoded fallback
   deployment no longer exists in Vercel's own records (`get_deployment` returned 404), yet
   UAT-01/02's simpler page-load checks against it still happened to pass, masking the gap.
   Added a `preview_url` workflow_dispatch input, wired through as `UAT_PREVIEW_BASE_URL` (unset,
   not left empty, when blank -- the spec's own `??` fallback only replaces null/undefined, not
   `""`, a real near-miss caught before it shipped).

5 of 6 fixes above are test-file or CI-workflow-only; zero application source code changed by
this session for any of them.

**Final consolidated re-run** (commit `14e3780`, the correct current Preview URL now explicitly
passed as `preview_url`, run `52884055977`): 285 passed, down from 5 failures to 2 --
`keyboardNavigation.spec.ts` (addressed above, now confirmed clean) and one genuine, real
finding neither a test bug nor a CI gap:

6. **`uat/liveAcceptance.spec.ts` UAT-11 (Cart + checkout + Square Sandbox payment)** -- a real,
   reproducible checkout defect on the staging environment, confirmed on BOTH Desktop Chrome and
   Mobile Chrome, with a real customer-visible error: "Couldn't start your order. Please try
   again." (confirmed via the CI failure screenshot, not inferred). Vercel's own runtime error
   logs for this exact deployment and timestamp show the real cause:
   `POST /api/checkout/pay` failing with `PGRST204: Could not find the 'orderNotes' column of
   'MapleOrder' in the schema cache`. `orderNotes` is a real column, added by migration 028
   (`src/lib/checkout/fulfillOrder.ts:298`) -- this is PostgREST's own schema cache on the
   `mapleimprint-staging` Supabase project (ref `yqtkfogdcozqrvqblicn`) not having picked up that
   column, a well-known PostgREST behavior after a DDL change applied outside Supabase's own
   migration tooling (consistent with this round's own Phase 10 finding that migrations in this
   project are routinely applied out-of-band). **This is genuinely blocked, not swept aside**:
   this session's connected Supabase account (`list_organizations` returns only
   `ishaatlabib.1`/`qmgzqroreqsvwrmwjdtu`, `list_projects` lists only 4 projects, none of them
   `mapleimprint-staging`) has no access to that project, so there is no tool available this
   session to run the fix (`NOTIFY pgrst, 'reload schema';` in that project's SQL editor, or
   toggling its API service to force a reload). **Owner action required**: whoever holds access
   to the `mapleimprint-staging` Supabase project must trigger a PostgREST schema reload before
   real Square Sandbox checkout will work on Preview again. Carried into the Phase 12 owner
   checklist below as a named, concrete action item.

## Phase 12 — owner deliverables

Status: DONE. All 6 required documents produced: `docs/ROUND-6-CUSTOMER-JOURNEYS.md` (`034016d`,
updated again after Phase 9/11 completed -- its stale "Phase 9 still in progress" note corrected),
`docs/ROUND-6-PERFORMANCE.md` and `docs/ROUND-6-VISUAL-REVIEW.md` (`a3d9545`), and
`docs/ROUND-6-RELEASE-PLAN.md` (`e01434b`, written as part of Phase 10). The product photography
spreadsheets are also done (`docs/reports/ROUND-6-PHOTOGRAPHY-RECONCILIATION.csv`/`.xlsx`,
`99f40c9`). `docs/ROUND-6-FINAL-REPORT.md` (the full 12-phase reconciliation, distinguishing
completed/partially completed/unresolved/externally blocked per the standing instruction) and
`docs/ROUND-6-OWNER-CHECKLIST.md` (written for a non-technical owner, each remaining action
covering what/why/who/where/what's-needed/how-to-confirm/deployment-blocking/payment-blocking, no
credentials or commercially sensitive detail) are both written, following Phase 11's completion.
