# Migration status reconciliation — Phase 9.1 (2026-12-23)

**Ground truth**: `supabase/migrations/` contains **27 files, `001` through `027`**, confirmed by
directly listing the directory. This is the complete, current migration set.

## Stale documentation found (not rewritten — flagged here instead)

Several existing docs describe the migration plan as only `001–016`, predating migrations
`017–027`:

- `docs/final-production-launch-package.md` (§5, §8, §12)
- `docs/owner-final-launch-checklist.md` (§D.2)
- `docs/production-migration-and-launch-plan.md` (its entire body — written when `016` was the
  latest migration)
- `docs/post-production-verification-2026-12-19.md`
- `docs/START-HERE-LAUNCH.md` (§ checklist item)
- `docs/staging-migration-runbook-017-020.md`'s own header acknowledges it's a sequel to the
  `001–016` doc, so it's internally consistent about its own scope — just doesn't cover `021–027`
  either.

**Not editing these files this round** — each is a substantial, standalone procedural document;
correcting every "001–016" reference throughout six files for marginal benefit (the authoritative
current status already lives in `docs/controlled-production-recovery-2026-12-20.md` and
`docs/launch-readiness-2026-12-23.md`) carries more risk of introducing a transcription error than
value. Recommend whoever next touches migration planning reads this file first, not those six.

## Current authoritative status (per the most recent direct read-only query)

From `docs/controlled-production-recovery-2026-12-20.md` §3 — a direct schema diff against the
real Production project (`ovqkwedpwmuusnijbxro`), 3 days before this writing, not re-verified this
round (Supabase MCP access isn't authenticated in this session, and Production Supabase must stay
untouched regardless):

- **Already compatible on Production, no action needed**: `001`–`006`, `008`.
- **Confirmed missing, additive-only, low risk** (one batch): `010`, `015`, `018`, `019`, `022`,
  `024`, `025`.
- **Confirmed missing, strict sequential order required** (redefines payment/fulfillment functions
  across several signature changes): `007`, `009`, `012`, `013`, `014`, `016`, `017`, `020`,
  `021`, `023`, `026`, `027`.
- That's 7 compatible + 7 low-risk + 12 sequential = 26, plus `011` (`checkoutAttemptId` column) —
  the one migration `docs/production-recovery-2026-12-20.md`'s own §4 discussed applying alone as
  an immediate stopgap, superseded by setting `CHECKOUT_DISABLED=true` instead (confirmed still
  the live choice — see `docs/launch-readiness-2026-12-23.md` §11). That accounts for all 27.

## A genuine inconsistency found in staging's own history (not resolved — needs a fresh check)

`docs/autonomous-work-checkpoint.md` contains, at different points in its own 2000+ line history,
both "migrations 001-020 already present in staging's migration history" and, later in the same
file, "Staging is now fully current through migration 027" / "Applied migration 027." These read
as two different snapshots in time (a before/after across separate rounds), not a true
contradiction — but I could not fully reconstruct the exact sequence from documentation archaeology
alone within this round's scope, and Supabase MCP access isn't available this session to simply
check `list_migrations` against staging directly and get one clean current answer.

**Recommendation**: next session with Supabase access, run `list_migrations` against the staging
project first, before trusting any doc's narrative — including this one — about staging's exact
current state.

## What this round did NOT do

No migration was applied to staging or Production. No Supabase project was queried (MCP
unavailable this session). This is a documentation reconciliation only, per Phase 9.1's own scope.

## 2026-12-30 addendum — real, direct confirmation against Production (Final Completion Directive Phase 9)

This session's Supabase MCP connection IS authenticated, against an account that holds the real
Production project (`ovqkwedpwmuusnijbxro`, "maple-imprint-catalogue" — independently confirmed as
Production, not staging, by Vercel's own live `NEXT_PUBLIC_SUPABASE_URL` env var and its comment:
"Real Production Supabase project... ref ovqkwedpwmuusnijbxro"). Ran a single **read-only**
`list_migrations` call against it — no write, no apply, nothing changed.

**Result: this confirms the 2026-12-20/2026-12-23 analysis above is still accurate 10 days later —
nothing has silently drifted.** Production's real migration history tops out at a migration named
`008_supplier_product_weight`, preceded by the early pre-numbering schema migrations
(`init_catalogue_schema`, `enable_rls_deny_all_anon`, `add_design_studio_tables`, etc. — these are
what "`001`–`006`, `008` already compatible" above refers to) and the quote/asset/export tables
(`003_quote_requests` through `006_preview_export`, plus the `mark_order_paid_atomic_function`
trio and its service-role restriction). **Migration `007` is confirmed absent**, matching this
doc's existing "confirmed missing, strict sequential order required" list. Nothing numbered `009`
and above has been applied.

**New fact to fold into the existing count**: the repo now has a **`028_order_notes.sql`**
migration that didn't exist when this doc's "27 files, 001–027" ground truth was written on
2026-12-23 — also not yet applied to Production, additive to the same "strict sequential order"
group as `026`/`027` (it's the next number after them).

**Still unresolved**: the staging project (`yqtkfogdcozqrvqblicn`, "mapleimprint-staging" per
Vercel's Preview-target env var) is NOT in this session's accessible Supabase project list — this
MCP connection and the one that manages staging are evidently different Supabase accounts/orgs.
Staging's exact live migration state (the question this doc's "genuine inconsistency" section
above already flagged as unresolved) is still not independently confirmable this round. Whoever
next has staging-scoped Supabase access should run the same read-only `list_migrations` call
against `yqtkfogdcozqrvqblicn` specifically.
