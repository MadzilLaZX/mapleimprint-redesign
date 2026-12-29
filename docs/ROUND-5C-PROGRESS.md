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

Status: **NOT STARTED this round.** Round 5B's own exception report
(`docs/ROUND-5B-SECTION-05-CATALOGUE-EXCEPTION-REPORT.md`) is the starting point — it identified
the 52 products by category but did not individually classify each against the "missing
pricing/photo/dimensions is not itself disqualifying" rule this phase introduces.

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
