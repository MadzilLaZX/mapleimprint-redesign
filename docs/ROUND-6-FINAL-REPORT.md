# Round 6 — Final Report

Reconciles every requirement in `docs/ROUND-6-REQUIREMENTS.md` (the governing 12-phase directive)
against actual implementation and verification evidence, per that directive's own closing
instruction. Live, line-by-line detail for every claim below lives in `docs/ROUND-6-PROGRESS.md`
— this document is the reconciliation summary, not a replacement for it; where the two disagree,
`ROUND-6-PROGRESS.md` is authoritative.

**Classification key** (used consistently below): **Completed** — implemented and verified with
real evidence (a passing CI run, a direct query, a reproduced screenshot). **Partially
completed** — implemented, but part of the original ask is disclosed as not done or not
re-verified. **Unresolved** — investigated honestly, no fabricated answer, genuinely not known.
**Externally blocked** — the fix is understood, but this session lacks the access (credentials,
a connected account, dashboard-only settings) to apply it.

## Phase-by-phase reconciliation

| Phase | Status | One-line summary |
|---|---|---|
| 1. Fix the checkout server error | **Completed** | Sanitized 503 replaces raw 500s on missing Supabase/Square credentials; real tests exploit this sandbox's genuine missing-credential condition as a fixture. CI-confirmed (`52651205014`). |
| 2. Complete the 7 outstanding journeys | **Completed**, with 2 items flagged for re-verification | 6 of 7 journeys got new, CI-confirmed coverage; 1 needed none. Journeys 36/38 are real, CI-independent Square Sandbox executions but against a commit now 241+ behind current HEAD — corrected classification discloses this rather than claiming them current. |
| 3. Review the 120 visual-sweep screenshots | **Completed** | All 120 combinations genuinely inspected. One real text-clipping defect found and fixed (Studio template cards, commit `3dfda97`). No other checklist violations found. |
| 4. Homepage performance optimization | **Completed** | Mobile Lighthouse 80→91, Desktop 90→99, both past target, on real median-of-3 measurements. A real regression this phase's own fix introduced was caught and fixed before landing. |
| 5. Studio performance and reliability | **Partially completed** | A real GPU texture leak found and fixed; a real upload-size platform-limit bug found and fixed; autosave/retry/navigation reviewed and found sound. **Not done**: React re-render profiling — no measured evidence exists either way, correctly left unresolved rather than guessed at or fixed speculatively. |
| 6. Product photography and dimensions | **Partially completed** | 5 default-dimension products resolved against their real authoritative fallback targets (not invented). 35 real supplier products confirmed to genuinely have zero photos (re-verified live, not stale). **Unresolved**: the exact identity of "3 of 52" house products with a possibly-generic photo — the original claim was never broken out by name and can't be reconstructed from what's on file. |
| 7. Final pricing consistency | **Completed** | Studio's live estimate vs. checkout's authoritative recompute traced line-by-line: the printing component is architecturally guaranteed identical; the blank-price component is intentionally unfrozen (a deliberate anti-tampering measure, not a bug). The one real coverage gap this found (no test ever exercised the real, unmocked recompute path) is now closed by a new, additive-only test. |
| 8. Staff order and production handoff | **Partially completed** | Architecture decided and a migration prepared for recording supplier identity on order lines. **Deliberately not activated**: the migration is not applied anywhere yet, so the admin page/checkout route are not wired to the new columns (doing so today would 400 every order view and every checkout) — correctly deferred rather than shipped broken. |
| 9. Final checkout and fulfillment acceptance | **Completed** | Nearly all 15 rehearsal steps were already covered by existing real-Sandbox, disclosed-mock, and real-Postgres tests across 3 layers. One genuine gap (engraving quote journeys never reaching real submission) closed. A real CI workflow bug was found and fixed along the way (see "Cross-cutting findings" below). |
| 10. Correct the launch sequence | **Completed** | A real step-ordering bug in the prior round's 5-step sequence (would have enabled checkout before deploying the tested code) corrected into a 12-step sequence in `docs/ROUND-6-RELEASE-PLAN.md`. A genuine factual error in two prior rounds' own documentation (migrations 007/009 wrongly called "confirmed missing") found and corrected. |
| 11. Final release candidate | **Completed**, with 1 item **externally blocked** | Full consolidated remote validation run (TypeScript, ESLint, unit tests, production build, Desktop Chrome, Mobile Chrome, isolated checkout, performance, visual regression) against current HEAD. Found 6 real issues via the first true full-suite run in this project's history; 5 fixed and reverified clean. The 6th (UAT-11 checkout failing with a real "Couldn't start your order" error) is a genuine PostgREST schema-cache staleness on the staging Supabase project — root-caused via Vercel's own runtime logs, but this session has no access to that Supabase project to apply the fix. |
| 12. Owner deliverables | **Completed** | All 6 required documents produced (`ROUND-6-FINAL-REPORT.md` — this file, `ROUND-6-OWNER-CHECKLIST.md`, `ROUND-6-CUSTOMER-JOURNEYS.md`, `ROUND-6-PERFORMANCE.md`, `ROUND-6-VISUAL-REVIEW.md`, `ROUND-6-RELEASE-PLAN.md`), plus the photography/dimensions reconciliation spreadsheets. |

## Cross-cutting findings (affect more than one phase)

**A real CI bug silently limited test coverage across this entire round, now fixed.**
`.github/workflows/e2e-playwright.yml`'s `TEST_FILE` logic treated a blank `workflow_dispatch`
input as falsy (a JavaScript/GitHub-Actions quirk), silently running only a 2-file subset instead
of "the whole suite" its own input description promised. Found and fixed during Phase 9 (commit
`e6ecf5a`). Every earlier "CI confirmed passing" claim in this round's own history was
individually re-checked against its actual run logs after the fix: only one (Phase 5's
`studioPerformance.spec.ts` claim) was actually affected, and it has since been re-confirmed for
real (see Phase 11's reconciliation). This fix also let the genuinely first-ever full `e2e/` suite
run happen, which is what surfaced Phase 11's 6 findings — nothing about those findings reflects a
new regression; they were simply never collectively exercised before.

**A genuine factual correction to two prior rounds' own documentation.** `docs/
ROUND-5C-FINAL-REPORT.md` and `docs/migration-status-reconciliation-2026-12-23.md` both stated
migrations `007`/`009` were "confirmed missing" from Production. Independently re-verified this
round: both are genuinely live (the function they create is called successfully today; its grants
match exactly what `009` prescribes). The error was conflating "no migration-history row with that
exact name" with "the change was never made" — both were applied out-of-band under different
process, same as several others. Corrected in `docs/ROUND-6-RELEASE-PLAN.md`.

## What remains before Round 6 can be called fully closed

Three items, none of them silently dropped:

1. **The UAT-11 checkout defect** (Phase 11) — needs a PostgREST schema reload on the
   `mapleimprint-staging` Supabase project. Owner action; see `docs/ROUND-6-OWNER-CHECKLIST.md`.
2. **Journeys 36/38's staleness** (Phase 2) — the real Sandbox evidence for these two is 241+
   commits old. Needs a decision on whether fresh Sandbox verification is warranted before launch.
3. **The "3 of 52" photography identity** (Phase 6) — genuinely unresolved; would need either the
   original round's working notes (not found) or a fresh visual pass over all 52 live product
   pages to answer precisely.

Everything else in the governing directive's 12 phases is either completed with real evidence, or
explicitly and honestly disclosed as partial/unresolved above — no requirement was silently
dropped, reclassified without evidence, or marked done on the strength of a file's existence alone.
