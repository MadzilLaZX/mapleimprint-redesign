# Round 5C — live execution checklist

Read `docs/ROUND-5C-REQUIREMENTS.md` first for the full original requirement text this tracks.
This file is updated as work happens; it is the authoritative "what's actually done" record —
prefer it over any narrative report if they ever disagree.

Format per item: **Original requirement** · **Current status** · **Implementation location** ·
**Remaining work** · **Verification evidence** · **Commit** · **CI run** · **External blocker**.

## Phase 0 — prevent further context loss

Status: **DONE.** `docs/ROUND-5C-REQUIREMENTS.md` created with the full verbatim 40-journey list
and 10-step simulation list. This file created. `CLAUDE.md` pointer added. Commit: (this phase's
own commit, see git log for exact hash — "Round 5C Phase 0").

## Phase 1 — laptop protection

Status: **Standing constraint, not a task.** Re-affirmed, no violation this round so far.

## Phase 2 — 40 customer journeys

Status: **NOT STARTED this round.** Evidence table to be built incrementally below as each
journey is actually checked. Nothing in this table yet is a guess — a journey not listed below
has not been checked yet, not "implicitly passing."

| # | Journey | Status | Evidence |
|---|---|---|---|
| 01–40 | (see requirements doc) | Not yet assessed | — |

## Phase 3 — 10-step fulfillment simulation

Status: **NOT STARTED this round.**

| Step | Requirement | Status | Evidence |
|---|---|---|---|
| 1–10 | (see requirements doc) | Not yet assessed | — |

## Phase 4 — the 52 products without Studio

Status: **IN PROGRESS — substantial real implementation landed, not yet fully closed.**

**What was actually found (not what was assumed):** auditing all 52 products directly against the
catalogue showed 49 of 52 have a real photo AND a real price already (`hasImage: true`,
`startingPrice` non-null) — the "missing pricing/photo/dimensions" framing from the prior round's
report doesn't describe why they lack Studio access. The real reason: `PriceListConfigurator.tsx`
(50 products) and `QuoteOnlyConfigurator.tsx` (2 products) simply never called Studio at all — a
pure missing-feature gap, not a data gap.

**What was implemented (commit `7e1b2a2` + follow-up):**
- New generic `"sheet"` Studio family (`productDecorationProfile.ts`) for the 8 price-list
  subcategories that had no `familyFor()` branch at all and would have silently rendered t-shirt
  templates (restaurant-menus, stationery, marketing-cards-handouts, invitations,
  wedding-stationery, greeting-cards, tickets, certificates-awards) — gated on categorySlug so it
  doesn't shadow gifts-promo's own "stationery" subcategory (promotional pens/notebooks).
- `parsePrintSpecsSizeIn()` parses the catalogue's own real printSpecs.size strings — confirmed via
  a real-catalogue-audit test that every price-list product needing it has a parseable size.
- **Real pre-existing bug found and fixed along the way:** `sticker-face`, `card-front/back`,
  `postcard-front/back`, `flyer-front/back`, and `poster-front` were never in
  `VARIABLE_SIZE_LOCATIONS`, so `StickerConfigurator`'s real per-order sticker size override (already
  shipping) was silently ignored by every rendering call site, and any price-list product whose
  real size differs from its family's fixed default (e.g. `tri-fold-brochures` at 11×8.5 landscape
  vs. the flyer family's 8.5×11 portrait default) would have shown the wrong-aspect print box.
  Fixed by extending `VARIABLE_SIZE_LOCATIONS`; confirmed via test this reproduces the OLD hand-tuned
  geometry almost exactly for already-correctly-sized products, so it's a pure bug fix, not a
  behavior change for the matching cases.
- Added `counterpartSizeFor()` so the "More locations" add-location flow gives a newly-added
  double-sided back the SAME real size as its already-open front, instead of silently reverting to
  the family's generic fixed default.
- `PriceListConfigurator.tsx`/`QuoteOnlyConfigurator.tsx` now offer a real "Design Your [Product] →"
  Studio entry point (primary CTA) alongside a "Skip the editor — request a quote" secondary action
  (matching `ApparelCustomizer`'s established convention). Routes with `pricingSnapshot: null` —
  `StudioClient`'s already-generalized `requiresQuote` then correctly sends the approved design to
  Request a Quote, never a fabricated checkout price.
- New e2e spec `e2e/priceListStudioAccess.spec.ts` (5 tests): sheet-family entry point visible +
  real Studio navigation, business-card-family entry point, quote-only product entry point, and a
  full design → Review → "Approve & Request a Quote" → `/contact?type=quote` journey. **Not yet
  confirmed green on the real CI runner** — written against the actual TopBar/ReviewPanel button
  labels and the same add-text sequence `restoredCustomerJourneys20.spec.ts`'s JOURNEY 3/4 already
  use, but this is new code path combination; needs a real `gh workflow run` confirmation before
  being trusted.
- New unit tests: `productDecorationProfile.test.ts` (+9 tests, including a real-catalogue audit)
  and `printAreas.test.ts` (+6 tests). All 41 targeted unit tests pass locally.

**Before-and-after counts:** 0 of 52 previously-excluded products had any Studio entry point. All
52 now have one as of this commit (50 via the generic `PriceListConfigurator` fix across every
already-mapped or newly-mapped family; 2 via `QuoteOnlyConfigurator`).

**Remaining open items:**
- The new e2e spec needs a real CI confirmation run — not yet triggered.
- No visual/manual check of what the new "sheet" family's generic schematic actually looks like on
  a real Preview deployment for any of the 8 newly-mapped subcategories.
- `retractable-banners`/`yard-signs`/`foam-board-signs` (signs-banners, real "banner" family) and
  `custom-cotton-t-shirts`/`custom-ceramic-mugs` (tee/mug families) were deliberately NOT given a
  parsed-size override (no parseable printSpecs.size exists for them) — they rely on their
  family's existing fixed/customer-chosen-size default, same as before this phase. Not re-verified
  end-to-end this pass beyond confirming the Studio entry button itself appears.
- Phase 4's own "exact before-and-after counts, explain every remaining exception" report deliverable
  (a dedicated Phase-4 report document) has not yet been written as a standalone file — this
  progress-doc section is that record for now.

## Phase 5 — final professional Canvas Studio

Status: **NOT STARTED this round.** Prior Round 5B state (already verified, to be preserved not
rebuilt): Ctrl/Cmd wheel zoom, crop-aware resolution warnings, safe-area/bleed guides,
non-destructive cropping, collage photo adjustment, distinct layer names, WebGL failure
recovery, one room-preview backdrop with honest "illustrative" framing.

## Phase 6 — commercial pricing decision package

Status: **NOT STARTED this round.** Round 5B's own finding (`$201` max adjustment at the apparel
chart's 71-unit boundary) is the known starting data point.

## Phase 7 — quote and artwork management (deeper verification)

Status: **NOT STARTED this round.** Round 5B's `buildZipArchive.test.ts` (5 tests) is the
existing foundation — covers manifest accuracy, folder naming, null-URL/fetch-failure handling,
and no-collision-by-lineIndex. This phase's deeper asks (per-field content verification,
cross-design overwrite protection, unauthorized-access checks) go beyond that.

## Phase 8 — performance testing infrastructure

Status: **NOT STARTED this round.** Confirmed zero existing tooling (Round 5B finding).

## Phase 9 — Square SDK and checkout testing

Status: **NOT STARTED this round.** Confirmed zero existing `window.Square` mock (Round 5B
finding). The empty-cart-flash fix this is meant to help verify: `CheckoutClient.tsx`'s
`justCompletedCheckout` state, commit `c2778c9`.

## Phase 10 — administrative workflow

Status: **NOT STARTED this round.** Round 5B's light survey found: order detail has
fulfillment-status/tracking/refund controls; order list has search/filter/pagination; quote
detail has `QuoteStatusControl` + zip download + per-line file cards. This phase's ask is a
deeper, named-information-need audit.

## Phase 11 — inventory and supplier foundations

Status: **NOT STARTED this round.** Confirmed (Round 5B): zero Condé/Joto integration exists
anywhere in the codebase.

## Phase 12 — mobile, SEO and accessibility

Status: **NOT STARTED this round.** Round 5B found axe-core e2e coverage + sitemap/robots tests
already exist; the 375px Studio onboarding overlap was already fixed (commit `508cb00`).

## Phase 13 — final remote integration

Status: **NOT STARTED this round.**

## Phase 14 — final handover

Status: **NOT STARTED this round.** Five new docs required:
`docs/ROUND-5C-FINAL-REPORT.md`, `docs/ROUND-5C-CUSTOMER-JOURNEYS.md`,
`docs/ROUND-5C-FULFILLMENT-SIMULATION.md`, `docs/ROUND-5C-OWNER-ACTIONS.md`,
`docs/ROUND-5C-LAUNCH-READINESS.md`.

## Lessons carried forward from Round 5B (do not re-learn these)

- An ESLint "unused variable" warning can point at a real out-of-scope-reference bug — trace it
  to its lexical-scope root cause before dismissing it.
- After a pricing-logic change, re-check whether existing test *fixtures* (not just production
  code) still reflect reality — a passing-then-failing e2e test may be exposing a stale mock,
  not a regression.
- `node:test`'s `mock.module()` allows exactly one mock per specifier for the process lifetime —
  mock once at module load, vary behavior through a reassignable state object reset per test.
- Never assume a successful local shell exit proves a successful CI workflow; never assume a CI
  failure is unrelated to a recent change without tracing the actual mechanism.
