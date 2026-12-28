# Round 4B progress checkpoint (lightweight, session-independent)

Purpose: let a fresh Claude Code session resume this work without replaying the full prior
conversation. Update this file at the end of every work batch. See also
`docs/round4b-acceptance-requirements.md` (the authoritative phase-by-phase checklist this
checkpoint summarizes) and `docs/LOW-MEMORY-DEVELOPMENT.md` (binding resource rules).

Last updated: 2026-12-28.

## Branch / latest commit

- Branch: `feature/wall-art-unit-pricing-universal-studio`
- Latest commit: `71eaf00` — "Round 4B Phase 10: fix Studio TopBar product name illegible at
  375px"
- No merges into `master`. No Production deploys. `CHECKOUT_DISABLED=true` unchanged.

## Completed and committed this round

- Phase 4 (prior commits `3736eba`..`54d40e7`, `d1b6a26`, `3df3343`): canvas collage
  templates, safe-area guide, PPI warnings, frame/depth 3D visualization, non-destructive
  depth/frame reconfiguration, WebGL crash fix, owner-approved Wall Arts imagery live on
  Preview.
- Phase 5 (`8b12508`): restored Mode A/B/C Studio badges + explanation text
  (`src/lib/studio/studioModes.ts`), wired into `CanvasStage`/`StudioClient`/`PreviewMode`/
  `ReviewPanel`. Unit + e2e tests passing (`studioModeClassification.spec.ts`).
- Phase 6 (`7a666a7`, `4798ca4`): Monogram/Name & Date Studio templates for engraving gifts;
  per-product status spreadsheet for the 28 still-draft engraving products
  (`docs/reports/engraving-draft-catalogue-status.xlsx`/`.csv`).
- Phase 7 (`f915dc3`): reconciled the "35/36 missing SKUs" figure against "669 SanMar
  supplier-restricted" figure — confirmed zero overlap, two different measurements. Added
  three-way products/variants/image-views counts, new By-Category/By-Supplier/
  Supplier-Blocked report sheets and CSVs. No live supplier-image fetches performed.
- Low-memory tooling (`78c6d0a`, `671cd34`, `f83a4f9`, `be32aa0`, `e9bd8a6`): this dev laptop
  (16GB RAM) repeatedly hit full-system OOM running `next dev` + Playwright locally, even from a
  clean process slate. Added `docs/LOW-MEMORY-DEVELOPMENT.md` (binding resource rules),
  dropped `playwright.config.ts` workers 2→1, and added `.github/workflows/e2e-playwright.yml`
  to run the Playwright suite on GitHub-hosted runners instead.
- **Phase 8 — DONE.** `e2e/restoredCustomerJourneys20.spec.ts` (journeys 1–8, 10, 11, 16–18)
  is fully green on **both** Desktop Chrome and Mobile Chrome via
  `.github/workflows/e2e-playwright.yml` — confirmed by real CI run
  [52179886545](https://github.com/MadzilLaZX/mapleimprint-redesign/actions/runs/52179886545)
  (Desktop Chrome 5m35s ✓, Mobile Chrome 1m48s ✓), triggered by commit `9c31aaa` on this branch.
  Five real bugs were found and fixed while bringing this to green (all via reading actual CI
  failure artifacts/page snapshots, never guessed) — see "Known issues" below for the first two
  (workflow wiring) and commit messages `8f3b44b`/`2707773`/`9c31aaa` for the rest (missing
  Studio mocks on journeys 3/4/16, journey 16's wrong button text + untestable hardcoded-qty
  premise, journeys 10/11's strict-mode violation + lowercase button text, and the
  `--project`-must-come-last CLI arg-ordering bug). Journeys 9, 12–15, 19, 20 already have
  evidence elsewhere in the suite and were deliberately not re-proven here, per the spec file's
  own header comment.

## Current task

Phases 8, 9, and 10 are all complete.

Phase 9 (design-to-quote and staff handoff) was verified by full source-level audit rather than a
new e2e test, because `POST /api/quote` fires real external side effects (Google Sheets row +
email/Telegram notification) on every call — writing a test that hits the real route would
violate the standing "no external communications" restriction. Traced `QuoteCartHandoff` from all
7 construction sites through to `QuoteRequestLine`/`DesignProject.exportedFiles`, and confirmed
admin file access/auth gating (`src/proxy.ts`, `e2e/adminFulfillmentAuth.spec.ts`). Two
pre-existing, non-blocking gaps found and disclosed (not fixed): `decorationMethod`/`placements`
are quote-level not line-level, and the real Production storage bucket is still public (already
tracked separately in `docs/private-bucket-cutover.md`/`scripts/production-readiness-checks.sql`
— a go-live item, not something to touch now).

**Phase 10 — DONE.** New `e2e/visualResponsiveSweep.spec.ts`: 13 surfaces x 8 breakpoints x 2
browser projects = 208 combinations, all green on
[CI run 52191212996](https://github.com/MadzilLaZX/mapleimprint-redesign/actions/runs/52191212996).
Screenshots were downloaded and visually reviewed (not just automated-checked). Found and fixed
two test-methodology false positives (scroll-triggered `<Reveal>` sections and a `position: fixed`
header both looked like real defects in a naive `fullPage` screenshot — see the spec file's own
comments for the full mechanism) before they could be misreported as app bugs, plus one real,
fixed defect (`TopBar.tsx`'s product name collapsing to a single truncated character at 375px) and
one real, disclosed-not-fixed defect (an onboarding hint overlapping the Mode B badge in Studio at
375px — cosmetic, not blocking, logged for later rather than guessed at blind over several CI
round-trips). Full detail in the Phase 10 table of `docs/round4b-acceptance-requirements.md`.

Next: Phase 11 — full validation suite, commit, push, new Preview deploy + verification.

Known, disclosed (not fixed — owner-action item): **every** `hats-accessories/bags` product
(92/92, confirmed via `products.json`) has `startingPrice`/`priceTiers === null`, so none of
them can reach Studio today — only "Request a quote". Needs real price-chart data from the
owner before any tote bag can be customized through Studio.

## Remaining

- **Phase 11 — DONE.** Validation suite (lint/typecheck/build/unit tests): green, CI run
  52193977231. Desktop+Mobile Chrome Playwright on the TopBar-fix-inclusive commit: green, CI run
  52193977035. New Preview deployed and verified READY on the exact final commit `4a16792`
  (`dpl_HiHayyAiREUEKmoLjsC3FcNccDkn`): https://mapleimprint-redesign-t8ojng7ja-zaberali855-2993s-projects.vercel.app —
  direct HTTP checks against the real rendered HTML confirm zero wholesale terms on homepage/mug
  page, the engraving design-to-quote entry point works, canvas-print honest quote-only wording
  displays, zero runtime errors in the past hour. **Round 4B is fully complete.**
- **Final consolidated report — done.** `docs/round4b-consolidated-report.md`. Note: the literal
  "22 items" enumeration has no surviving record anywhere in this repo (checked); the report is
  organized by the real Phase 0–11 structure instead, same honest-disclosure precedent Round 4
  itself set for its own lost lists.
- **Whole-project remaining-work inventory — done.** `docs/round4b-whole-project-inventory-2026-12-28.md`
  (7 categories, effort estimate, shortest path to launch). Found one real reconciliation issue
  while writing it: `maple-imprint-master-readiness-report.md` (2026-12-23) described
  `fix/studio-pricing-integrity` as unmerged — it's actually already merged into this branch's own
  history (`f89381b`); that doc describes `master`'s state, not this branch's.
- Production launch preparation materials (migrations/backups/deployment procedure/checkout
  activation) — to be **prepared only, never executed**, then brought to the owner as one
  consolidated go-live checkpoint. Not started yet.

## Known issues

**Environment (laptop), mitigated:**
- This machine has repeatedly hit full-system OOM running `next dev` + Playwright, even from a
  clean process slate — moved to CI (see above) rather than continuing to retry locally, per
  explicit owner instruction. `docs/LOW-MEMORY-DEVELOPMENT.md` has the binding resource rules
  for any local work that still happens here. Do not resume heavy local Playwright/`next dev`
  runs on this laptop — use the CI workflow for all e2e verification going forward.

**CI workflow bugs found and fixed while bringing `e2e-playwright.yml` up (all real, all now
fixed — kept here so a fresh session doesn't need to rediscover them):**
1. Setting `NEXT_PUBLIC_SUPABASE_URL`/`ANON_KEY` as step-level env on the `npx playwright test`
   process itself falsely tripped `refuseIfProductionSupabaseUrl`'s production-Supabase guard
   — not a real Production match (independently verified the staging project ref
   `yqtkfogdcozqrvqblicn` against `docs/staging-migration-runbook-017-020.md` beforehand). Fixed
   by writing the two Supabase values to a throwaway `.env.local` file instead of exporting them
   into the test-runner process's own env. The safety check itself was not touched/weakened.
2. `e2e/restoredCustomerJourneys20.spec.ts` had been sitting **uncommitted**, so the first real
   CI run said "No tests found". Fixed by committing it (`3530754`).
3. Missing `installStudioMocks()` calls on journeys 3, 4, 16 caused real `/freeze` requests to
   hit the uncredentialed backend ("We couldn't submit your design"). Fixed by adding the mock
   calls, matching `studioToCartToQuote.spec.ts`'s established pattern.
4. Journey 16 additionally used the wrong button text (`"Customize Your Product →"`, copied from
   drinkware) and asserted a specific cart quantity number the shared mock's hardcoded
   `totalQuantity: 24` can never produce. Fixed the button text and rewrote the test's actual
   claim to the real, provable one: the post-approval cart chip is frozen/read-only with its
   exact disclosed title text, and remove-then-redesign is a working, repeatable mechanism.
5. Journeys 10/11 (new): a strict-mode violation (the canvas config label appears in 3 DOM
   locations at once) and a case-sensitive selector mismatch (the orientation button's real
   accessible name is lowercase `"landscape"`, capitalized only via CSS). Fixed with `.first()`
   and the correct-case selector.
6. Adding the Mobile Chrome matrix leg briefly broke argument order — Playwright's CLI misparses
   `--project VALUE <spec-path>`, treating the spec path as a second project name. Fixed by
   keeping `--project` as the last CLI argument (restored the original working order).

**App (pre-existing, non-fatal):**
- One `export trigger failed: SUPABASE_SERVICE_ROLE_KEY is not set` warning appears in dev
  server logs during Studio-approve flows. Expected in any environment without that key
  configured (including local dev and this CI workflow); does not block the approve/cart flow.
- Tests that don't call `installStudioMocks()` hit the real `POST /api/studio` route and create
  real rows in the **staging** Supabase project (`mapleimprint-staging`) when run — never
  Production, consistent with how staging has already been used/verified this round, but worth
  knowing if staging data volume ever needs attention.

## Next safe action

1. Start Phase 11 — full validation suite (typecheck/lint/unit/catalogue pricing+terminology/
   Studio capability audit/3-mode tests/engraving/canvas/cart/quote/checkout/desktop+mobile
   Playwright/prod build), ideally via CI given the local OOM history, then commit, push, and
   verify a new Preview deploy on the exact deployed commit.
