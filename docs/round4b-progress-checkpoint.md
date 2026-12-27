# Round 4B progress checkpoint (lightweight, session-independent)

Purpose: let a fresh Claude Code session resume this work without replaying the full prior
conversation. Update this file at the end of every work batch. See also
`docs/round4b-acceptance-requirements.md` (the authoritative phase-by-phase checklist this
checkpoint summarizes) and `docs/LOW-MEMORY-DEVELOPMENT.md` (binding resource rules).

Last updated: 2026-12-28.

## Branch / latest commit

- Branch: `feature/wall-art-unit-pricing-universal-studio`
- Latest commit: `3530754` — "Round 4B Phase 8: add e2e coverage for journeys 1-8, 10, 11,
  16-18"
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
  Supplier-Blocked report sheets and CSVs. No live supplier-image fetches performed. This was
  produced by a backgrounded sub-agent that was interrupted mid-task by a session boundary;
  its on-disk output was independently re-verified (real file diffs, real row counts, codepoint
  check on a suspicious-looking character that turned out to be a terminal display artifact, not
  real corruption) before being committed.
- Low-memory tooling (`78c6d0a`, `671cd34`, `f83a4f9`, `be32aa0`, `e9bd8a6`): this dev laptop
  (16GB RAM) repeatedly hit full-system OOM running `next dev` + Playwright locally, even from a
  clean process slate. Added `docs/LOW-MEMORY-DEVELOPMENT.md` (binding resource rules),
  dropped `playwright.config.ts` workers 2→1, and added `.github/workflows/e2e-playwright.yml`
  to run the Playwright suite on GitHub-hosted runners instead. Two real bugs were found and
  fixed while bringing that workflow up (see "Known issues" below) — it is now confirmed
  working end-to-end on a real push-triggered run.

## Current task (in progress)

Phase 8 — the restored 20 customer journeys. `e2e/restoredCustomerJourneys20.spec.ts`
(committed in `3530754`) covers journeys 1–8, 10, 11, 16, 17, 18. All known selector/product
bugs found during local runs were fixed (see commit message for the list: journey 2's cart
selector, journey 5's quote-only bags gap, journeys 8/18's wrong product URL, journey 16's
frozen-quantity architecture, journeys 10/11 newly written). **Not yet confirmed passing
end-to-end** — the fixed file was just pushed; a CI run (`.github/workflows/e2e-playwright.yml`,
triggered by the branch-scoped push trigger) is the next thing to check. If it's green on
Desktop Chrome, still need: run on Mobile Chrome, then update the Phase 8 table in
`docs/round4b-acceptance-requirements.md` with real evidence.

Journeys 9, 12–15, 19, 20 already have evidence elsewhere in the suite (see the Phase 8 table's
existing notes) and were deliberately not re-proven here.

Known, disclosed (not fixed — owner-action item): **every** `hats-accessories/bags` product
(92/92, confirmed via `products.json`) has `startingPrice`/`priceTiers === null`, so none of
them can reach Studio today — only "Request a quote". Needs real price-chart data from the
owner before any tote bag can be customized through Studio.

## Remaining (not started this round)

- Phase 9 — design-to-quote and staff handoff verification.
- Phase 10 — eight-breakpoint visual/responsive sweep + defect checklist.
- Phase 11 — full validation suite, commit, push, new Preview deploy + verification.
- Final consolidated report (22 items requested).
- Whole-project remaining-work inventory (7 categories) with effort estimate.
- Production launch preparation materials (migrations/backups/deployment procedure/checkout
  activation) — to be **prepared only, never executed**, then brought to the owner as one
  consolidated go-live checkpoint.

## Known issues

**Environment (laptop), largely mitigated:**
- This machine has repeatedly hit full-system OOM running `next dev` + Playwright, even from a
  clean process slate — moved to CI (see above) rather than continuing to retry locally, per
  explicit owner instruction. `docs/LOW-MEMORY-DEVELOPMENT.md` has the binding resource rules
  for any local work that still happens here.

**CI workflow bugs found and fixed while bringing `e2e-playwright.yml` up (both real, both
now fixed — kept here so a fresh session doesn't need to rediscover them):**
1. Setting `NEXT_PUBLIC_SUPABASE_URL`/`ANON_KEY` as step-level env on the `npx playwright test`
   process itself falsely tripped `refuseIfProductionSupabaseUrl`'s production-Supabase guard
   — not a real Production match (independently verified the staging project ref
   `yqtkfogdcozqrvqblicn` against `docs/staging-migration-runbook-017-020.md` beforehand). The
   guard's second signal compares a candidate URL against "whatever
   `process.env.NEXT_PUBLIC_SUPABASE_URL` is configured as right now" — tautologically true for
   any non-empty value when that's literally the same var being passed in, which is exactly how
   `playwright.config.ts` calls it. Locally this never fires because only the spawned `next dev`
   child process reads `.env.local` (via Next's own dotenv loading) — the parent Playwright CLI
   process never sees these vars. Fixed in CI to match: the two Supabase values are written to
   a throwaway `.env.local` file instead of being exported into the test-runner process's own
   env. The safety check itself was not touched/weakened.
2. `e2e/restoredCustomerJourneys20.spec.ts` had been sitting **uncommitted** this entire time
   (always showed as `??` in `git status`), so the first real CI run said "No tests found" —
   not a Playwright config problem, just an uncommitted file. Fixed by committing it (`3530754`).

**App (pre-existing, non-fatal):**
- One `export trigger failed: SUPABASE_SERVICE_ROLE_KEY is not set` warning appears in dev
  server logs during Studio-approve flows. Expected in any environment without that key
  configured (including local dev and this new CI workflow); does not block the approve/cart
  flow itself.
- Note for future test-writers: this spec (like most in the suite) never calls
  `installStudioMocks()`, so `POST /api/studio` hits the real route and creates a real row in
  the **staging** Supabase project (`mapleimprint-staging`) when run — never Production, and
  consistent with how this project's staging environment has already been used/verified this
  round, but worth knowing if staging data volume ever needs attention.

## Next safe action

1. Check the latest run of `.github/workflows/e2e-playwright.yml` on this branch
   (`gh run list --workflow=e2e-playwright.yml --limit 1`) — it should now have the committed
   spec file and the env-var fix both in place.
2. If green on Desktop Chrome: trigger/re-push to also validate Mobile Chrome (the workflow's
   `project` input defaults to Desktop Chrome for push-triggered bootstrap runs — see the
   workflow file's header comment for how to broaden it, or just change `TEST_PROJECT`'s
   fallback temporarily).
3. If red: read the failure via `gh run view <id> --log-failed` and the uploaded
   `playwright-report`/`test-results` artifacts — do not guess from memory which selector is
   wrong; each previous fix in this file came from reading the actual failure/page snapshot.
4. Once fully green, update the Phase 8 table in `docs/round4b-acceptance-requirements.md`
   with real evidence for journeys 1–8, 10, 11, 16–18, and move on to Phase 9.
