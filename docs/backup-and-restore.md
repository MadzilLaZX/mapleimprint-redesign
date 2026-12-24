# Database and Storage backup/restore — Free-tier strategy
**2026-12-22, Phase 1 of the production recovery continuation**

## Recommendation on Supabase Pro: **not required**, but it does change what you're trusting

The honest answer: a disciplined manual backup routine on the Free tier is **genuinely sufficient** to safely apply the outstanding migration batch and to protect the business day to day — it is not a false economy. What Pro actually buys you is **automation and recovery speed**, not capability you otherwise lack entirely:

| | Free (manual, this doc) | Pro ($25/mo) |
|---|---|---|
| Can you back up? | Yes — `scripts/backup/backup-database.sh`, run by hand | Yes, automatic, daily |
| Can you restore? | Yes — `scripts/backup/restore-database.sh`, tested below | Yes, same mechanism, plus Point-in-Time Recovery as a paid add-on |
| What if you forget to run it before a risky change? | No backup exists for that moment — **this is the real risk, not the restore mechanism itself** | Covered automatically |
| Effort | One command, a few minutes, right before anything risky | Zero — it already happened last night |

**My recommendation:** run `backup-database.sh` yourself, manually, immediately before the Production migration batch is applied (Phase 2) — this alone closes the real gap for that specific, highest-risk moment, at zero cost. Consider Pro later as the business grows and "someone remembered to run the script" stops being an acceptable process for day-to-day protection — that's an operational-maturity decision, not something blocking the migration work in front of us.

## What official Supabase documentation (fetched live, 2026-12-22) actually specifies

- **Free tier has zero automatic backups** — a hard plan limit, not a setting. Supabase's own guidance: free-tier projects should "regularly export their data using the Supabase CLI `db dump` command and maintain off-site backups." ([Database Backups](https://supabase.com/docs/guides/platform/backups), [Free plan backups FAQ](https://supabase.com/kb/faqs/platform/free-plan-backups))
- **Three separate dump files, not one** — roles, schema, and data kept apart is Supabase's own recommended structure, not a convention I invented. ([Backup and Restore using the CLI](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore))
- **Storage objects are never included in a database dump** — only Storage's metadata tables are. Documented explicitly: "Storage objects and settings. Only storage metadata is copied." This is exactly why customer artwork needs its own separate backup path.
- Also excluded from any `db dump`: Edge Functions, Auth settings, Realtime config, project-level settings (Read Replicas, Log Drains) — none of which this app currently uses, so not a gap in practice, but worth knowing.

## What's been built

| File | Purpose |
|---|---|
| `scripts/backup/backup-database.sh` | Roles + schema + data dump via the real, current Supabase CLI flags, with an optional `age`/`openssl` encryption step for off-site copies |
| `scripts/backup/restore-database.sh` | Restores all three files in Supabase's documented order and transaction scope |
| `scripts/backup/verify-restore.sql` | Read-only post-restore sanity checks (row counts, grants, RLS, migration history, an orphan-row spot check) |
| `scripts/backup/backup-storage-objects.mjs` | Separately backs up real Storage objects (customer artwork) — lists and downloads every object in a bucket, since no database dump ever includes them |
| `src/lib/server/fixtures/productionBaselineThroughMigration008.sql` | Reconstructed, column-for-column, from a fresh live query against Production (not memory) — the shared starting point both this backup drill and Phase 2's migration rehearsal use |

## What was actually tested, and the one honest limitation

Docker is not available in this environment, and neither `pg_dump`/`psql` nor the Supabase CLI's underlying dump mechanism (which itself runs `pg_dump` inside a container) can execute here — confirmed directly, not assumed. **The literal `backup-database.sh`/`restore-database.sh` scripts have not been run end-to-end with the real binaries.**

What I tested instead, and what it actually proves: `src/lib/server/backupRestoreDrill.pglite.test.ts` builds a fully-migrated synthetic "Production" database, then restores its data into a **separate**, independently-built target database — loading child rows (DesignSide, MapleOrderLine, PaymentAttempt) **before** their parents, with `SET session_replication_role = replica` active, exactly as Supabase's documented restore procedure specifies. This is the one real technical risk that procedure exists to manage (a `--data-only` dump's row order isn't guaranteed to respect foreign keys) — the test proves the technique works, confirms referential integrity is correctly re-enforced afterward, and would fail loudly if it didn't. It does not prove the specific `pg_dump`/`psql` binaries behave identically to PGlite in every respect — recommend one real dry run with the actual tools (any environment with Docker, including this repo's own CI runner) before relying on this operationally.

## Off-site destination: you already have one

You don't need a new service for this. Production's Vercel environment already has a working, owner-authorized Google OAuth connection (`GOOGLE_OAUTH_CLIENT_ID`/`CLIENT_SECRET`/`REFRESH_TOKEN`, `GOOGLE_DRIVE_FOLDER_ID`) used today for the order-handoff automation. The same Drive account is a reasonable, already-owner-controlled off-site destination for the **encrypted** archive `backup-database.sh` produces (the `.tar.gz.age`/`.tar.gz.enc` file, never the raw `.sql` files) — no new account, no new credential, no new cost. I have not wired this up automatically; manually uploading one encrypted file after each backup is a reasonable amount of friction for how often this should happen (immediately before any risky change, not continuously).

## What I did not do

No real Production data was exported, downloaded, or transmitted anywhere by me. `backup-storage-objects.mjs` is written and ready but has not been run. If you want it run for real, that's a quick, low-risk authorization to give in a future session — it only reads and downloads, never deletes or modifies anything in Storage.
