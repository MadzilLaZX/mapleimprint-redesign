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

**RESOLVED 2027-01-01, by the owner directly** (not by this session — see access-paths below for
why): the owner ran the diagnostic query themselves in the Supabase dashboard SQL editor against
`mapleimprint-staging`. It returned **zero rows** — settling the ambiguity below in favor of
explanation 2, not explanation 1: the column was genuinely never applied, not merely cached stale.
The owner then ran migration 028's exact `ALTER TABLE` (including the 500-char constraint) and
`NOTIFY pgrst, 'reload schema';`. Final verification (owner's own query) returned exactly one row:
`orderNotes | text`. Migration 028's own file header has been updated to record this. Retested via
a real Square Sandbox checkout run against the current Preview deployment immediately after — see
below for the result.

What's confirmed (kept for the record — this is how the investigation narrowed, even though the
live result above is now the authoritative answer):
- The error was real and reproducing (Vercel Production runtime-error logs, scoped to
  non-Production/Preview deployment IDs).
- `src/app/api/checkout/pay/route.ts:92-95,319` always includes `orderNotes` in the insert
  payload (either a trimmed string or `null` — never omitted), which is why the bug broke **every**
  checkout attempt on staging, not just ones where a customer typed a note, and why it happens
  *before* Square is ever called (`route.ts:303-326` creates the `MapleOrder` row first).
- Migration `028_order_notes.sql`'s SQL was already proven correct in isolation by a real pglite
  (real-Postgres-engine) test, `migrationBatch009to027.pglite.test.ts` — the bug was never in the
  migration's own logic, only in whether it had actually been run against staging.
- A same-session forensic check (tracing every deployment's logs and git ancestry) found that no
  deployment which ever included `orderNotes` in its code had succeeded even once within the
  visible log retention window — a data point that, in hindsight, leaned the right way.

**Access paths checked this session (now moot for this specific bug, but the underlying access
gap is still real and will matter again for sections 6-8)**:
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

**Separately confirmed migration 011 *is* live on staging** (useful context, now settled as a
one-off rather than a pattern predicting 028): migration `011_checkout_attempt_id.sql`'s own
header says "NOT APPLIED as of this file being written," but a real Vercel runtime-error log shows
`duplicate key value violates unique constraint "MapleOrder_checkoutAttemptId_key"` — that
constraint is 011's own partial unique index, which can only fire against a live database object.
So 011 has in fact been applied despite its header — the same stale-header pattern already found
for 007/008/009 in Round 6 Phase 8. 028 turned out to be the opposite case (header said "NOT
APPLIED" and, this time, was correct) — a reminder that this repo's migration-file headers cannot
be trusted either way without a live check, which is exactly why the owner's direct verification
mattered here rather than any further inference.

**Rollback-documentation gap found and fixed this round**: while checking "migration
reversibility" (directive section 6), found that migrations 010, 011, 013, 015, and 016 — unlike
every other file in `supabase/migrations/` — had no rollback instructions at all. Added accurate
ones to all five, matching this repo's existing style exactly (each verified against what that
specific migration actually creates — a table, a column, or a function — not guessed). No SQL
logic was changed, only comments added; committed as part of this round's work.

## Sections 6 & 7 — Database readiness / end-to-end integration verification

**Status: Checkout itself — CONFIRMED WORKING with real transaction evidence. Webhook delivery —
genuinely NOT confirmed, new real finding, not yet resolved.**

`e2e/uat/liveAcceptance.spec.ts` (the real Square Sandbox suite) was run against the current
Preview deployment (commit `207678d`, right after the owner's fix): **all 14 tests passed on both
Desktop Chrome and Mobile Chrome**, including UAT-11 ("real end-to-end order creation") and UAT-14
(delivery checkout). Two genuinely real Square Sandbox orders were created: `MO-LFDUBELX` and
`MO-D7CPMLYF`. Both order-confirmation pages were independently confirmed rendering correctly
(`/order/MO-LFDUBELX/confirmation` and `/order/MO-D7CPMLYF/confirmation` each hit twice in Vercel's
own runtime logs). This is real transaction evidence, not a mock and not an assumption.

**New genuine finding**: checked Vercel's runtime logs for `/api/webhooks/square` activity in the
~15+ minutes since those two real payments — **zero invocations, on either order**. The webhook
route only logs on errors (confirmed by reading its source), but Vercel's own per-request log line
would still exist for a genuine invocation even with no app-level output, the same way `/api/
checkout/pay`'s successful calls show up without any explicit log statement. Zero entries means
Square's Sandbox never called back at all, not that the call was silent. This doesn't block the
synchronous checkout flow (`mark_order_paid_and_sync_attempt()` runs directly inside `/api/
checkout/pay`, which is why the order reached PAID and the confirmation page rendered without
needing the webhook) — but it means the asynchronous reconciliation/backup path (and therefore
refund webhook delivery, which uses the same endpoint) is **unconfirmed**, last known-good
2026-11-22, not reproduced today despite two fresh real opportunities. This session has no Square
Developer Dashboard or API access to inspect the webhook subscription configuration directly —
genuinely needs either the owner checking Square's dashboard webhook-delivery log for these two
events, or a longer wait-and-recheck in case of delivery lag.

The broader staging-DB access gap (Supabase MCP connector not yet seeing `mapleimprint-staging`)
is still real and will matter again for applying migrations 010-027/029 — separate from the
one-off manual fix already applied for 028.

## Section 8 — Production release preparation

Not started — gated behind sections 6/7 clearing first, per the directive's own ordering ("Once
staging is verified...").

## Owner-dependent items identified so far this round

1. **RESOLVED**: the owner ran the diagnostic query and the fix themselves (see above). The
   underlying automated-access gap (Supabase MCP org membership) is still open and will be needed
   again for the remaining migrations (010-027, 029) and any further independent verification —
   not urgent right now since the one blocking bug is fixed, but worth closing before Section 8.
2. **RESOLVED**: the owner's own direct check answered this — the column was genuinely missing,
   not a stale cache.
