# Round 7 — Live Progress

Persistent execution checklist per the directive's own section 9 requirement, so an interrupted
session can resume without restarting. See `docs/ROUND-7-REQUIREMENTS.md` for the full directive
this tracks.

## Section 5 — Reconcile the repository

**Status: Already done — confirmed via git ancestry, no new work required.**

Checked directly (not assumed): `git merge-base origin/master origin/round5/functional-completion-and-pricing-integrity`
returns `76ecede...` — master's own current HEAD. That means master's entire history, including
PR #12 ("Fix Studio mockup false-failure and cart-approval insert rejection") and everything
before it, is already an ancestor of the round5 branch. Same result for `release/
storefront-candidate` (merge-base = its own HEAD, `6a5895a`). The round5 branch is strictly
**ahead** of both by 323/326 commits respectively, with **zero** remaining divergence.

This merge already happened in an earlier phase of this engagement: commit `7b6af82` ("Merge
origin/master: integrate parallel apparel-merchandising/image-recovery/Studio-fix line (Phase
0)") is in the round5 branch's own history. The round5 branch IS the "controlled integration
branch containing all legitimate production changes and verified development improvements" this
section asks for — it already exists, under its current name. No new branch is needed. Round 6
Phase 11's full consolidated validation (TypeScript, build, full e2e suite) already ran against a
commit descending from that merge, so this reconciled state has already been regression-tested,
not just merged blindly.

**Nothing further to do here** unless new commits land on master or release/storefront-candidate
that haven't been absorbed yet — worth re-checking the same `git merge-base` command before
assuming this is still true at a much later date.

## Section 4 — Immediate priority: staging checkout PGRST204

**Status: Root cause genuinely ambiguous between two explanations; resolving either requires
database-level access this session could not obtain through any available path. This is the
single blocking item for nearly all of sections 4, 6, and 7.**

What's confirmed:
- The error is real and still reproducing (Vercel Production runtime-error logs, scoped to
  non-Production/Preview deployment IDs, last seen hours before this check).
- `src/app/api/checkout/pay/route.ts:92-95,319` always includes `orderNotes` in the insert
  payload (either a trimmed string or `null` — never omitted). This is why the bug breaks **every**
  checkout attempt on staging, not just ones where a customer typed a note.
- Migration `028_order_notes.sql`'s SQL is correct: a real pglite (real-Postgres-engine) test,
  `migrationBatch009to027.pglite.test.ts`, applies this exact migration file and proves the
  column, its NULL default for pre-existing rows, and its 500-char check constraint all work as
  intended.
- Migration `028`'s own file header says **"NOT APPLIED to any live database by this commit --
  prepared for review/approval only."** This directly conflicts with the Round 6-era conclusion
  that the column "genuinely exists" on staging and the problem is merely a stale PostgREST
  cache — that conclusion was never verified by a live read against staging itself, only inferred
  from the error message and the migration file's existence.

**What this means**: there are two live possibilities, not one, and nothing available this
session can distinguish them:
1. The column was applied to staging out-of-band (same pattern this repo has used before for
   007/008/009 — direct SQL via the dashboard, without updating the migration file's own header
   comment or any migration-history table) and the PostgREST cache is simply stale → fix is a
   schema-cache reload, no data risk.
2. The column was never actually applied to staging at all, and the migration file's header is
   accurate → fix is to actually run migration 028's `ALTER TABLE`, which is the next undone
   migration in dependency order anyway (010-027 are also unapplied to staging per existing
   documentation, though 010 and 017-020 were separately recorded elsewhere as staging-applied —
   this itself needs re-confirming against live state, not assumed).

**Access paths checked this session, all exhausted**:
- Supabase MCP connector: `mapleimprint-staging` (ref `yqtkfogdcozqrvqblicn`) is not in this
  account's visible organizations/projects (confirmed via `list_projects`/`list_organizations`,
  not assumed).
- Local `.env.local`: `NEXT_PUBLIC_SUPABASE_URL` correctly points at the staging project, but
  `SUPABASE_SERVICE_ROLE_KEY` in that file is **empty** (confirmed by direct length check) — not a
  usable credential, contrary to what its presence in the file might suggest at a glance.
- Supabase CLI: not installed; installing it would still need a separate Management API personal
  access token this session doesn't have anywhere, so installing it would not actually close the
  gap.
- GitHub Actions secrets: no workflow in `.github/workflows/` has a Supabase service-role key or
  runs migrations against staging — only the public anon key/URL are used, for test builds.
- Vercel's own Preview-scoped `SUPABASE_SERVICE_ROLE_KEY` (a real, already-working credential the
  live Preview deployments use for exactly this project) — decrypting it was first blocked by
  this session's own permission classifier; the owner then explicitly approved that exact call.
  Re-run with approval, it returned `"decrypted": false` and no `value` field at all. **This is a
  Vercel platform limitation, not a permission question**: Vercel's "sensitive" secret type is
  write-only by design once created — it can never be read back via API or dashboard by anyone,
  including the project owner. Confirmed dead end, not merely blocked.

**Next step once access is available** (now genuinely requires either new access from the owner,
or their own direct answer to the business-knowledge question below): run a single read-only
`select "orderNotes" from "MapleOrder" limit 1` (or the REST equivalent) to settle which
explanation is true, then either reload the schema cache (explanation 1) or apply migration 028 in
its proper place in the dependency chain (explanation 2) — never both blindly.

**New supporting evidence for explanation 1 (stale cache, not missing migration)**, found while
reviewing migration 011 for the rollback-documentation gap below: migration `011_checkout_
attempt_id.sql`'s own header *also* says "NOT APPLIED as of this file being written" — but a real
Vercel Production runtime-error log already captured this round shows `duplicate key value
violates unique constraint "MapleOrder_checkoutAttemptId_key"` — that constraint is migration
011's own partial unique index. A constraint violation can only happen against an index that
genuinely exists in the live database. So 011 is definitely live on staging despite its header
saying otherwise — the exact same stale-header pattern already confirmed for 007/008/009 in Round
6 Phase 8. This doesn't prove 028 is also live, but it's a second, independently-found instance of
"this repo's migration file headers lag behind what was actually run out-of-band," which shifts
the balance of evidence toward explanation 1 being the more likely one for 028 too.

**Rollback-documentation gap found and fixed this round**: while checking "migration
reversibility" (directive section 6), found that migrations 010, 011, 013, 015, and 016 — unlike
every other file in `supabase/migrations/` — had no rollback instructions at all. Added accurate
ones to all five, matching this repo's existing style exactly (each verified against what that
specific migration actually creates — a table, a column, or a function — not guessed). No SQL
logic was changed, only comments added; committed as part of this round's work.

## Sections 6 & 7 — Database readiness / end-to-end integration verification

**Status: Blocked on the same access gap as Section 4.** Verifying staging's actual applied-
migration state (010-029), applying any further staging migrations, and re-running a genuine
Square Sandbox checkout-to-fulfillment rehearsal all require the same staging database access
this session does not currently have. Static review of the migration files themselves (dependency
order, idempotency, rollback presence) was already done in Round 6 (`docs/ROUND-6-RELEASE-PLAN.md`)
and re-spot-checked this round for 027/028 specifically — both sound on their own terms. No new
staging migrations were applied this round; none could be.

## Section 8 — Production release preparation

Not started this round — gated behind sections 6/7 clearing first, per the directive's own
ordering ("Once staging is verified...").

## Owner-dependent items identified so far this round

1. **Every automated path to staging Supabase access is now confirmed exhausted**, including the
   one the owner explicitly approved (Vercel's "sensitive"-type service-role key, which turned
   out to be permanently unreadable by platform design, not a permission question). Resolving the
   orderNotes/PGRST204 ambiguity now requires either: the owner adding this session's connected
   Supabase account to the `mapleimprint-staging` project's organization, a fresh Supabase
   personal access token issued for this purpose, or the owner running one query/command
   themselves via the Supabase dashboard SQL editor (`select column_name from
   information_schema.columns where table_name = 'MapleOrder'` to check, and if missing, apply
   migration 028; if present, run `NOTIFY pgrst, 'reload schema';`).
2. **Business knowledge question**: does the owner (or anyone with access) recall actually
   running migration 028's `ALTER TABLE` against the staging database directly, outside this
   repo's normal process? A direct yes/no answer here would resolve the ambiguity above without
   needing any further technical access at all.
