# Deployment and rollback procedure
**2026-12-22 — prepared, not executed. No merge to `master` or Production deploy has happened this round.**

## Current state

`checkout-square-payments` has 14 commits ahead of where it branched from `master`, all pushed to GitHub, all verified against a Preview deployment. `master` (and therefore Production) is unchanged since the last authorized deploy — the `CHECKOUT_DISABLED` activation (commit `0d66046`), confirmed still live via a direct check this session (`503` from `/api/checkout/pay`).

## Pre-deployment checklist (complete before merging, not optional)

1. **Real encrypted Production backup exists and has passed its isolated restoration test** — run `scripts/backup/win/Run-ProductionBackup.ps1` yourself (see `docs/incident-and-backup-automation-2026-12-22.md`). Not yet done.
2. **Migrations 009–027 applied to Production and individually verified** (per `docs/migration-execution-plan.md`'s controlled procedure) — blocked on (1), not yet done.
3. Full regression suite green: `npm test` (769/769 as of this commit) and `npx playwright test` (124/124, excluding the 4 UAT tests that need live Square credentials) — currently true, re-confirm immediately before merging since more commits may land between now and then.
4. `npx tsc --noEmit` and `npm run lint` both clean — currently true.
5. `CHECKOUT_DISABLED` remains `true` in Vercel Production through all of the above — this merge does NOT include turning checkout back on; that's `docs/final-launch-readiness-2026-12-22.md`'s Appendix checklist, a separate, later decision.

## Deployment steps (when you decide to proceed)

```bash
git checkout master
git pull origin master
git merge --no-ff checkout-square-payments
git push origin master
```

Pushing to `master` triggers Vercel's Production deployment automatically (confirmed this session: `master` is the only branch whose deployments show `target: "production"` — every `checkout-square-payments` push this entire engagement has produced a Preview-only deployment instead). Watch the deployment in the Vercel dashboard (or ask me to check `get_deployment` against the new deployment id) until `readyState: READY`.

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
