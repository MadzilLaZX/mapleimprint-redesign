# Migration runbook and backup readiness — Round 3B Phase 9
**2026-12-27, synthesis of existing evidence, no new database access performed**

This doc answers two of Round 3B's specific asks without touching any real database: (1) a final
ordered migration runbook for 009–027, and (2) a direct answer to "has a real encrypted backup of
real Production data ever been completed and verified?" Every claim below cites a specific file —
nothing here was re-derived from memory.

## 1. Migration runbook — 009 through 027

The existing `docs/migration-execution-plan.md` (2026-12-22) already contains a complete,
per-migration table (dependencies, schema/data preserved, permissions/RLS, app compatibility,
locking/perf, recovery) built from `src/lib/checkout/migrationBatch009to027.pglite.test.ts`'s
20/20-passing rehearsal, applied one file at a time in order on a baseline reconstructed from
Production's real current columns. That table is still accurate — re-read in full for this round,
not just skimmed — and is adopted here as the authoritative per-file reference rather than
duplicated. Three things specifically verified fresh against the actual SQL for this round:

**021 + 023 must be deployed together — confirmed directly from both files' own headers, with one
correction to how the risk is usually described.** 021's header (`021_refund_tracking.sql`)
claims the existing `ProcessedWebhookEvent` dedup (keyed on Square's outer `event_id`) is enough
to prevent double-processing a refund. 023's header (`023_refund_idempotency_by_square_refund_id.sql`)
directly contradicts that claim with a specific mechanism: Square sends `refund.created` and
`refund.updated` as two separate events, each with its **own** `event_id`, for the same underlying
refund reaching `COMPLETED` — so `ProcessedWebhookEvent` dedup does not catch it, and
`record_order_refund()` as 021 defines it would add the refunded amount twice. 023 fixes this by
adding a new `ProcessedSquareRefund` table keyed on Square's own refund id and a new 4-parameter
overload of `record_order_refund()` that checks it atomically before applying anything.

The practical consequence for the *currently deployed app code* is slightly different from "021
alone silently double-counts": `src/lib/checkout/fulfillOrder.ts`'s `recordRefundAndNotify()`
already calls the RPC with the 4-parameter shape (`p_order_id, p_refunded_cents, p_full_refund,
p_square_refund_id`) that only 023 creates. If 021 were applied to Production without 023, every
refund webhook would fail outright with a Postgres "function record_order_refund(uuid, integer,
boolean, text) does not exist" error — a loud failure, not a silent double-count, for *this*
codebase's current call site. The silent-double-count scenario 023's header describes is real but
describes the risk in the abstract (any caller using the 3-parameter signature), not the specific
app code as it exists today. Either way the operational conclusion is identical: **021 and 023 go
into Production in the same session, never 021 alone** — the first failure mode (hard error on
every refund) is still unacceptable in production, just not the double-count one.

**011→014 is confirmed the hard checkout-activation blocker, independent of the above.**
`011_checkout_attempt_id.sql` adds the `checkoutAttemptId` column `/api/checkout/pay` already
references in its idempotency logic; `012`/`013` fix and re-scope payment reconciliation on top of
it; `014_order_fulfillment_status.sql` adds the fulfillment-status machinery
`mark_order_paid_and_sync_attempt()` initializes on every successful payment. None of 011-014 can
be skipped or reordered — each depends on the one before it (confirmed in
`migration-execution-plan.md`'s dependency column and independently re-confirmed by reading each
file's own `alter function`/`create function` statements, which reference the prior file's exact
signature). `CHECKOUT_DISABLED` must stay `true` in Production until these four are applied and
verified, exactly as `migration-execution-plan.md` already states.

**024's consequence is already correctly documented, re-confirmed:** `checkRateLimit()`
(`src/lib/server/rateLimit.ts`) fails open (returns `{allowed:true}`, logging a warning) on
Postgres error codes `42P01`/`42883` — i.e. on a missing `RateLimitBucket` table or
`check_rate_limit()` function, exactly what 024 creates. This means every Production route using
`checkRateLimit` (now including this round's new `PAYMENT_ATTEMPT`/`CHECKOUT_QUOTE` limits on
`/api/checkout/pay` and `/api/checkout/quote`) has rate limiting silently inert in Production until
024 is applied — a pre-existing, deliberate fail-open design choice, not a new defect, but the
single highest-leverage migration to prioritize once the backup blocker (below) is resolved.

**Runbook (unchanged from `migration-execution-plan.md`, restated here as the final version for
this round):**
1. **Pre-flight, once, before touching Production:** a verified real encrypted backup must exist
   first — per Part 2 below, this has never happened. This is now the actual blocking precondition,
   not a formality.
2. Apply 009→027 strictly in file order, one at a time, never as a single pasted block.
3. After each file: confirm no SQL error, run that file's own read-only verification query from
   `migration-execution-plan.md`'s table, confirm `CHECKOUT_DISABLED` is still `true`.
4. **Stop conditions** (do not proceed, do not attempt a live fix): any SQL error; a post-migration
   check disagreeing with the documented expectation; an unrelated manual query against
   `MapleOrder`/`PaymentAttempt`/`QuoteRequest`/`DesignProject` returning unexpected data; any
   single file taking more than a few seconds (every file is near-instant at Production's current
   row counts).
5. **Recovery:** each file's own `-- Rollback:` comment (present from 014 onward; 009/010/012/013
   are trivially reversible as `migration-execution-plan.md` notes). Never roll back files that
   already succeeded without a specific reason to.
6. After 027: re-run the admin read-only routes and `scripts/check-integrations-readonly.mjs`
   against Production to confirm the live app still sees a healthy schema.

## 2. The real backup question — direct answer: **No, a real encrypted backup of real Production
   data has never been completed and verified.**

Tooling exists and has been tested against **synthetic** data only. Specifically, three different
things exist and must not be conflated (the directive's own warning):

- **(a) Backup tooling exists:** `scripts/backup/backup-database.sh` /
  `restore-database.sh` / `verify-restore.sql` (bash, needs Docker/`pg_dump`/`psql` — confirmed
  absent from this machine, per `docs/incident-and-backup-automation-2026-12-22.md` Phase 2's
  direct dependency check), plus a second, Docker-free implementation at
  `scripts/backup/win/` (Node.js + `pg`/`pg-copy-streams`, `age` for encryption) built specifically
  because the bash toolchain can't run here.
- **(b) A backup has never been run against real data.** `docs/incident-and-backup-automation-
  2026-12-22.md`'s own closing section is unambiguous: *"Whether the real backup exists yet: **No.**
  Building and testing the tool is complete. Running it for real against Production... is Phase 3's
  final action — and it requires you to run `Run-ProductionBackup.ps1` yourself... because the
  script asks for your real database password at a local prompt, which must never be typed into
  this chat."* No doc dated after 2026-12-22 (checked: `launch-readiness-2026-12-23.md`,
  `catalogue-classification-findings-2026-12-24.md`, `marketing-integration-readiness-2026-12-24.md`,
  `ottawa-competitor-research-2026-12-24.md` — none newer exist) records this having been run.
  `launch-readiness-2026-12-23.md` (lines 125, 129-137) still lists backup/recency as **"unconfirmed,
  owner action required"** the day after the tooling was finished, and still treats it as the
  blocker in front of the 024 migration specifically.
- **(c) The restore *technique* was verified — against synthetic data, not a real backup file.**
  `src/lib/server/backupRestoreDrill.pglite.test.ts` builds a fully-migrated **synthetic** database,
  dumps it, and restores it into a separate disposable database, proving the child-before-parent
  load order with `session_replication_role = replica` correctly re-establishes referential
  integrity. This proves the *mechanism* works. It proves nothing about whether a real Production
  backup file exists, is current, or would actually restore — because no such real file has ever
  been produced.
- **A real, disclosed near-miss makes this more than a formality:** `docs/final-launch-readiness-
  2026-12-22.md` (lines 12) records that an earlier session attempted a shortcut — copying real
  customer PII (names, emails, phones, addresses) into a same-database `backup_20261222` schema
  inside live Production via direct SQL — recognized this was wrong (wrong location, not owner-
  authorized as a fallback), and dropped it immediately, confirmed via a direct follow-up query
  that zero trace remains. This is exactly the kind of workaround "installation of tooling" could
  tempt someone into substituting for a real backup; it was caught and reverted, not completed.

**Conclusion:** before any Production migration is applied, the owner must personally run
`scripts/backup/win/Run-ProductionBackup.ps1` (or the bash equivalent, if run somewhere with
Docker) themselves, since it requires the real database password at a local terminal prompt that
must never be typed into this chat. This is unchanged from the 2026-12-22 finding — nothing in this
round's evidence indicates it has happened since. No assistant action can substitute for this: the
honest status is that tooling is ready and the real backup step is still outstanding.
