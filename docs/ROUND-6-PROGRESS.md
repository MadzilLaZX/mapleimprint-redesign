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

Status: NOT STARTED.

## Phase 5 — Studio performance and reliability

Status: NOT STARTED.

## Phase 6 — product photography and dimensions

Status: NOT STARTED.

## Phase 7 — final pricing consistency

Status: NOT STARTED.

## Phase 8 — staff order and production handoff

Status: NOT STARTED.

## Phase 9 — final checkout and fulfillment acceptance

Status: NOT STARTED.

## Phase 10 — correct the launch sequence

Status: NOT STARTED.

## Phase 11 — final release candidate

Status: NOT STARTED.

## Phase 12 — owner deliverables

Status: NOT STARTED.
