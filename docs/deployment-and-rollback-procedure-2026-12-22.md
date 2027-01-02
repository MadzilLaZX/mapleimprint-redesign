# Deployment and rollback procedure
**Originally 2026-12-22 — prepared, not executed. Re-verified 2027-01-02: still not executed, branch/test-count/migration-count facts below updated to current reality, procedure itself unchanged.**

## Current state (re-verified 2027-01-02)

The working branch is now `round5/functional-completion-and-pricing-integrity` (the old `checkout-square-payments` branch name below is superseded — same procedure applies to whichever branch is live at merge time). `master` (and therefore Production) is unchanged since the last authorized deploy — the `CHECKOUT_DISABLED` activation, confirmed still live via a direct check just now (`503` from `/api/checkout/pay`, 2027-01-02). Round 7 (payment/refund reconciliation) is complete and merged to `master` only for the two narrowly-scoped, CI-registration-only files that GitHub's `workflow_dispatch`/`schedule` triggers require on the default branch (PR #13, PR #14) — no application code or migration has reached `master`/Production this round.

## Pre-deployment checklist (complete before merging, not optional)

1. **Real encrypted Production backup exists and has passed its isolated restoration test** — run `scripts/backup/win/Run-ProductionBackup.ps1` yourself (see `docs/backup-and-restore.md` and the simple runbook provided separately). Not yet done.
2. **Migrations 009–036 applied to Production and individually verified** (per `docs/migration-execution-plan.md`'s controlled procedure, now extended from 027 to 036) — blocked on (1), not yet done. (Was "009–027"; 028–036 were added this round — see that doc's 2027-01-02 addendum.)
3. Full regression suite green: `node --test` across the suite measured **987 + 90 = 1077/1077 passing** via a fresh CI run just now (GitHub Actions `validation.yml`, run `53328172762`, against the current branch tip `0c86525`) — re-confirm immediately before merging since more commits may land between now and then. (Was "769/769" — grown substantially since, no regressions.)
4. `npx tsc --noEmit` and `npm run lint` — both ran clean as part of the same fresh CI run above.
5. `CHECKOUT_DISABLED` remains `true` in Vercel Production through all of the above — this merge does NOT include turning checkout back on; that's a separate, later, explicit owner decision.

## Deployment steps (when you decide to proceed)

```bash
git checkout master
git pull origin master
git merge --no-ff round5/functional-completion-and-pricing-integrity
git push origin master
```

Pushing to `master` triggers Vercel's Production deployment automatically (`master` is the only branch whose deployments show `target: "production"` — every feature-branch push this entire engagement has produced a Preview-only deployment instead). Watch the deployment in the Vercel dashboard (or ask me to check `get_deployment` against the new deployment id) until `readyState: READY`.

### Immediately after deploy — verification (read-only, no real transactions)

1. `curl -X POST https://mapleimprint.ca/api/checkout/pay` → still expect `503` (CHECKOUT_DISABLED still active — this deploy doesn't change that).
2. `curl https://mapleimprint.ca/` and `/shop` → expect `200`.
3. Check Vercel's runtime error log for the first few minutes post-deploy for anything unexpected.
4. If migrations were applied first, spot-check one read-only query against Production confirming the expected schema (e.g. `MapleOrder.checkoutAttemptId` exists) — already covered by the migration procedure's own post-apply checks.

## Rollback procedure

**If the deploy itself is the problem** (app code, not data): Vercel's own instant rollback is the fastest path — in the dashboard, under Deployments, select the previous Production deployment (the one from `0d66046`) and promote it back to Production. This reverts the running application in seconds without touching the database at all. Alternatively, from the CLI/git side:

```bash
git revert -m 1 <merge-commit-sha>
git push origin master
```

**If a database migration is the problem**: each migration file from `docs/migration-execution-plan.md`'s table has its own documented rollback statement (most are in the migration file's own header comment). Apply rollbacks in **reverse** order from wherever the batch stopped. Do not attempt to roll back a migration that completed successfully and was already verified correct — only roll back if the post-migration check actually failed.

**If something is wrong with data, not schema or app code**: this is what the encrypted backup is for. Restore procedure is in `scripts/backup/win/README.md` — decrypt with `age -d`, then run the restore against a genuinely separate target first to confirm before ever considering restoring over Production, which is its own separate, carefully-considered decision never to be taken automatically.

**In every case**: keep `CHECKOUT_DISABLED=true` until you're confident the rollback fully resolved the issue — it costs nothing to leave it on a little longer, and reactivating checkout is always a separate, deliberate decision per the existing checklist.

## What this document is not

Not a request to deploy now. Not evidence that a deploy happened. This exists so that when you do decide to merge, the exact steps and the exact rollback path are already written down and reviewed, not improvised under pressure.
