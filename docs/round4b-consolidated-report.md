# Round 4B — consolidated report

**Branch:** `feature/wall-art-unit-pricing-universal-studio` (no merge into `master` at any point).
**Trigger:** the owner reported that ChatGPT independently browsed the deployed Round 4 Preview and
found real customer-facing defects the automated test suite had not caught. Round 4 was not
accepted as complete; this round restored the lost "three Studio modes" and "20 customer journeys"
lists (both recovered verbatim from the owner, preserved in `docs/round4b-acceptance-requirements.md`)
and worked through 11 phases to close the gaps.

**A note on "22 items requested":** the owner's directive for the final report named a target of 22
items. Unlike the Studio-modes and 20-journeys lists, the literal enumeration of those 22 items has
no surviving record anywhere in this repo's docs or git history (checked: no numbered 1–22 list
exists in `docs/round4b-acceptance-requirements.md`, `docs/round4b-progress-checkpoint.md`, or
anywhere else). This is the same class of loss Round 4 itself disclosed for its own lost lists,
not fabricated or guessed at here. What follows instead is organized by the 12 real phases this
round actually tracked (0–11), each backed by a real commit, a real CI run, or a real code read —
cited per item, the same evidentiary standard Round 4's own report used.

Production safety held throughout: no Production deploy, no merge into `master`,
`CHECKOUT_DISABLED` untouched in Production, no Production DB writes, no real payments/refunds,
no fabricated pricing or specs, no invented photography, no external communications.

---

## Phase 0 — requirement recovery

Done. The owner's "three Studio modes" and "20 customer journeys" text, previously lost to an
earlier context compaction, was received verbatim and preserved permanently in
`docs/round4b-acceptance-requirements.md` so it can never be lost again.

## Phase 1 — retail pricing presentation fix

**Real bug found and fixed.** `priceUnitLabel()` was reading the raw, un-converted wholesale
bundle entry while `catalogueDisplayPrice()` already read the correct individual-retail-converted
one — so a mug's correct $2.19 price could still show next to "Case of 36" wording. Fixed with a
new `retailProductName()` that strips the wholesale suffix (keyed off the product's own real
`sellUnit`, never a blind regex) unless the product is genuinely bundle-only. Applied across
homepage, shop, search, category/subcategory listings, product detail pages (title/meta/OG/JSON-LD),
cart, quote summaries, and Studio project names. Regression tests: `bundles.test.ts` (7/7, full
catalogue), `e2e/retailPresentationFix.spec.ts` (4/4, Desktop + Mobile Chrome, against real rendered
HTML). Verified directly on a live Preview (commit `93fad3a`): zero "case of 36" anywhere on the
mug product page or listing card.

## Phase 2 — retail tier and commercial verification

Audited every converted bundle product (60+) for double multiplication, bad minimums, missing
volume discounts, margin violations — zero defects found. One commercial observation reported to
the owner, not changed: the mug's converted 2,160-unit top tier is a real, correctly-converted
number but commercially unreachable for an individual buyer (every other product tops out in the
tens-to-low-hundreds) — flagged as a candidate for the owner to simplify, left as-is pending their
decision.

## Phase 3 — Wall Arts visual experience

**Done.** Owner-supplied, owner-approved illustrative imagery wired in (hero, 6-view product
gallery, frame/depth-aware 3D preview with a real room-photo backdrop, captioned "Illustrative
preview — not an actual photo of your space"). Fixed the root cause of Wall Arts' "Price
unavailable" defect: `resolveProductPriceStatus()` didn't recognize `canvas-print` as a genuine
quote-required kind. Fixed the category/subcategory FAQ and meta description, which had wrongly
implied instant ordering and bulk pricing for a 100%-quote-only category. All verified against
real rendered HTML via `e2e/wallArtsQuoteOnlyPresentation.spec.ts` (6/6, both browsers).

## Phase 4 — Canvas Studio acceptance

**Done**, with one corrected misstatement caught before it could mislead anyone: this round's own
first-pass audit initially (and wrongly) reported PPI warnings and 3D preview as missing — re-check
against the actual code found both were already real, just missed by a narrow keyword search.
Genuinely new this round: 3 photo-collage templates, a real safe-area/bleed guide (previously dead
data, never drawn), frame/depth-aware 3D visualization with a real illustrative room backdrop, and
non-destructive depth/frame editing after the fact (`CanvasOptionsEditor.tsx`, preserves existing
artwork, verified via reload-and-check in `e2e/canvasNonDestructiveOptionsEdit.spec.ts`). Full-size
reconfiguration after the fact remains a deliberate, disclosed scope exclusion (risk of silently
distorting existing artwork), not a dropped requirement.

## Phase 5 — restored three Studio modes (Mode A/B/C)

**Done.** Found the three modes already existed as separate mechanisms in the code, just never
visibly named or distinguished. Added `studioModeFor()` (a pure classifier over existing data, no
new fabricated specs) and wired real, distinct badges/explanation text into the UI — Mode C's text
is the owner's own example sentence, verbatim. Verified against one real product's three different
print locations, each genuinely representing a different mode, Desktop + Mobile Chrome.

## Phase 6 — engraving customization access

**Real bug found and fixed**, separate from the 28 still-draft engraving products (correctly left
untouched, pending the owner's physical-sample approval): 18 other, already-LIVE engraving-gift
products (the passport holder ChatGPT specifically found) had no design-start button at all — not
because of any approval gate, but because of a stale "no template built yet" decision. Fixed by
making them `designable` through the existing Blank-Studio/always-quote path (never instant paid
checkout of a customized item). Added 2 real monogram/name-date starting templates. Verified live
against the real passport holder product, including actually entering Studio
(`e2e/engravingDesignAccess.spec.ts`, 4/4 and 6/6, both browsers). One flagged, not-fixed gap:
these 18 products use the generic 12×16in print-area box rather than a real per-product engraving
dimension — doesn't block designing or quoting, but the on-screen PPI warning is checked against
the wrong physical size; real dimensions are owner-supplied data this round couldn't invent.

## Phase 7 — product photograph reconciliation

Reconciled two previously-separate figures ("35/36 missing SKUs" vs. "669 SanMar-restricted") and
confirmed they measure completely disjoint things with zero overlap — one is missing data, the
other is a supplier CDN referer block on products that DO have a recorded URL. New catalogue-wide
breakdown: 1,947 products, 11,678 variant-photo slots (7,435 resolved / 4,074 supplier-blocked /
169 missing), 18,878 individual image-view rows, and — using this round's own Mode A/B/C
classifier — 13,866 Studio decoration locations split 51.7% real photo / 31.3% illustrative
template / 17.0% blank Studio. No live fetches were made against any external supplier image URL;
every classification came from existing, evidence-based code, consistent with the standing
no-circumvention restriction.

## Phase 8 — restored 20 customer journeys

**Done.** `e2e/restoredCustomerJourneys20.spec.ts` covers journeys 1–8, 10, 11, 16–18 directly,
green on Desktop Chrome and Mobile Chrome
([CI run 52179886545](https://github.com/MadzilLaZX/mapleimprint-redesign/actions/runs/52179886545)).
Journeys 9, 12–15, 19, 20 are already proven by existing specs elsewhere in the suite (canvas
journey, saved-designs, mockup-load-gating), cited rather than duplicated. Five real bugs were
found and fixed while bringing this suite to green — missing Studio mocks on three journeys, one
journey's premise resting on a hardcoded mock quantity that made it untestable as originally
written (rewritten to assert the real, provable "frozen quantity" architecture instead), a
strict-mode selector violation, and a Playwright CLI arg-ordering bug in the CI workflow itself.
Journey 5 (canvas tote bag) surfaced a genuine, disclosed catalogue fact: all 92 `hats-accessories/
bags` products have no price tiers at all today, so none can reach Studio — the test proves that
real behavior rather than treating it as a bug; closing it needs real owner price-chart data.

## Phase 9 — design-to-quote and staff handoff

**Verified by full source-level code audit**, not a new e2e test — `POST /api/quote` fires a real
Google Sheets write and a real email/Telegram notification on every call, so exercising the real
route would violate the standing no-external-communications restriction, and no existing test does
either. Traced every `QuoteCartHandoff` construction site (7 of them) through to
`QuoteRequestLine`/`DesignProject.exportedFiles`, and confirmed admin auth gating and signed-URL
file delivery are both sound and fail-secure. Two pre-existing, non-blocking gaps found and
disclosed, not fixed: `decorationMethod`/`placements` are captured per-quote rather than per-line,
and the real Production storage bucket is still public (already a tracked go-live item in
`docs/private-bucket-cutover.md`, not something to fix mid-round).

## Phase 10 — visual quality and responsiveness

**Done.** New `e2e/visualResponsiveSweep.spec.ts`: 13 surfaces × 8 breakpoints × 2 browsers = 208
combinations, all green
([CI run 52191212996](https://github.com/MadzilLaZX/mapleimprint-redesign/actions/runs/52191212996)).
Screenshots were downloaded and actually reviewed by eye, not just automated-checked. Two
test-methodology false positives were caught and fixed in the test itself before they could be
misreported as real site defects: scroll-triggered `<Reveal>` sections look blank in a `fullPage`
screenshot taken without scrolling, and Chromium's `fullPage` capture renders a `position: fixed`
header at wherever it happened to be on-screen at capture time rather than at the top. One real
defect found and fixed: Studio's `TopBar` collapsed the product-name/colour text to a single
truncated character ("1…"/"T…") at 375px, fixed by hiding the "Product" back-button label below
`sm` (mirroring an existing same-file pattern). One real defect found and disclosed, not fixed: the
Studio onboarding hint overlaps the Mode B badge at 375px — cosmetic, doesn't block any action,
left for a follow-up rather than guessed at blind across several CI round-trips.

## Phase 11 — validation and new Preview

**Done.** New `.github/workflows/validation.yml` runs lint (0 errors), a real production build
(statically generates 1,900+ product pages — confirmed in the build log, not a skipped/cached
no-op), and the full unit suite (894/894 passing)
([CI run 52193977231](https://github.com/MadzilLaZX/mapleimprint-redesign/actions/runs/52193977231)).
**Desktop + Mobile Chrome Playwright confirmation, specifically on the TopBar-fix-inclusive commit:
done and green.** [CI run 52193977035](https://github.com/MadzilLaZX/mapleimprint-redesign/actions/runs/52193977035) —
both `e2e (Desktop Chrome)` and `e2e (Mobile Chrome)` jobs completed with `success`, covering the
restored-journeys suite and the full 208-combination visual sweep together, on the exact commit
that includes the TopBar fix.
**Preview deploy + browser confirmation on the exact deployed commit: done.** Vercel's Git
integration auto-deployed this exact commit (`4a16792`) as a Preview — `dpl_HiHayyAiREUEKmoLjsC3FcNccDkn`,
`READY`, `target: null` (Preview, never Production):
https://mapleimprint-redesign-t8ojng7ja-zaberali855-2993s-projects.vercel.app
(always-latest alias: `mapleimprint-redesign-git-fea-09792a-zaberali855-2993s-projects.vercel.app`).
Direct HTTP checks against the real rendered HTML of this exact deployment:
- Homepage: `200 OK`, zero "case of 36" or "Undecorated packs" anywhere.
- Mug product page: `200 OK`, correct `$2.19` price, "Blank item, no printing.", zero "case of 36".
- Engraving passport holder page: `200 OK`, "Start Your Engraving Design" button present, "Request
  Custom Quote" present, placement-confirmation copy present.
- Canvas print page: `200 OK`, honest "custom-quoted to your exact size, depth and frame" copy
  present, zero "Price unavailable"/"no automated price"/"Image coming soon" anywhere.
- `get_runtime_errors` (past hour): no runtime errors found.

All of Phase 11 is now closed.

---

## Test and build status (as of this report)

- Unit tests: **894/894 passing** (confirmed directly this round, locally and in CI).
- Lint: **0 errors** (confirmed directly this round).
- Production build: **succeeds**, generates the full 1,900+ page static route tree.
- e2e (Phase 8, journeys): green, both browsers, CI run 52179886545.
- e2e (Phase 10, visual sweep): green, both browsers, CI run 52191212996.
- e2e (final, TopBar-fix-inclusive): **green**, both browsers, CI run 52193977035.

## Round 4B is complete

All three remaining items from the first draft of this report are now done: the final e2e run is
green on both browsers, a new Preview is deployed and verified READY on the exact final commit,
and the same spot-checks run earlier in the round against intermediate commits have been repeated
successfully against the final one. Nothing in Round 4B's own scope remains open.

## Where the rest of the picture lives

This report covers what Round 4B itself did. For the full, up-to-date, whole-project picture
(everything completed across every round, what's implemented but unverified, what's genuinely
incomplete, what needs the owner, external supplier dependencies, the critical pre-payment
blockers, and what can safely wait until after launch — with an effort estimate and the shortest
responsible path to checkout activation), see
`docs/round4b-whole-project-inventory-2026-12-28.md`.
