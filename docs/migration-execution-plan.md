# Migration execution plan — 009 through 027
**2026-12-22, Phase 2 of the production recovery continuation**

## Reconciliation: "19 outstanding" vs. "25 applicable"

These are the same evidence, counted two different ways, not a discrepancy:

- **19 outstanding** = migration files 009–027 (19 files) that have never been applied to Production.
- **25 applicable** (from the 2026-12-22 full-batch rehearsal) = every migration file that could actually be *applied* in that rehearsal: 001–008 (7 files, excluding 008 which only alters a table reconstructed from a live schema query, not replayed as a file-based "test") **+** 009–026 (18 of the 19 outstanding files) **=** 25. The 19th outstanding file, 027, was excluded from that count because it revokes a grant on `rls_auto_enable()`, a Supabase-platform function that doesn't exist in a bare PGlite instance — a sandbox limitation, not a migration defect (confirmed again this round, see below).

This round went further: instead of one combined batch application, **each of the 19 outstanding migrations was applied individually and sequentially**, on top of a baseline rebuilt fresh from Production's actual current columns (not reused from memory) — `src/lib/checkout/migrationBatch009to027.pglite.test.ts`, 20 tests, **all passing**. Re-run after two real bugs were found and fixed during this round (see below) — both in the test's own expectations, not in the migrations.

## What this round found and corrected (not previously reported)

Two of my own assumptions in the first-draft rehearsal were wrong, caught by running it and reading the actual failure:

1. **Grant checks were too strict.** `information_schema.routine_privileges` always lists the function's *owner* (the migration-runner role, `postgres` in both this harness and real Supabase) as an implicit grantee, regardless of any `REVOKE` statement — that's correct Postgres behavior, not a gap, since the owner role is never reachable by a customer request either way. Fixed the test to check what actually matters: anon/authenticated/public must be absent, service_role must be present.
2. **Fulfillment-transition expectations were wrong in two places**, both now corrected and re-verified:
   - `mark_order_paid_and_sync_attempt` (014) auto-sets `fulfillmentStatus = 'AWAITING_PRODUCTION'` the instant payment succeeds — so the first REAL transition after payment is to `IN_PRODUCTION`, not `AWAITING_PRODUCTION` again (that's the idempotent no-op case).
   - A fully-refunded order (`status = 'REFUNDED'`) **cannot** have its fulfillment progressed further — `transition_order_fulfillment_status`'s precondition is `status = 'PAID'` exactly, and a refund moves status away from `PAID`. My first draft asserted the opposite. The corrected, verified behavior matches the original full-batch rehearsal's own finding ("fulfillment transition correctly blocked once refunded") — re-confirmed here against the real one-at-a-time sequence, not just assumed consistent.

## Per-migration verification (009–027)

For every migration: applied individually on top of the exact prior state, in file order (true dependency order — most migrations alter or extend what the previous one created). Full detail in the test file; summary below.

| # | Dependencies verified | Schema/data preserved | Permissions/RLS | App compatibility | Locking/perf | Recovery |
|---|---|---|---|---|---|---|
| 009 | None (009 is a pure grant fix) | No table change | anon/authenticated confirmed denied; service_role confirmed allowed | No app change needed | Instant (grant-only) | `grant ... to anon/authenticated` restores pre-009 state |
| 010 | None | New table, zero existing rows affected | Deny-all RLS confirmed (0 policies) | Dormant — no live caller | Instant (new table) | `drop table` |
| **011** | None | **Verified with a real pre-existing row**: adding the column leaves it NULL, no error, no data loss. Partial unique index confirmed to allow unlimited NULLs but reject a genuine duplicate `checkoutAttemptId` | N/A (column, not a function) | **This is the hard prerequisite** — `/api/checkout/pay` already references this column | Instant at current table size (`MapleOrder` has 4 rows in Production today) | `alter table drop column` |
| 012 | 007/009 | Same signature, grants preserved (confirmed unchanged before/after) | Unchanged | Bug fix only, no app change | Instant | `create or replace` back to 009's version |
| 013 | 009, 012 | New 5-arg overload; **confirmed the old 4-arg overload is fully gone**, not left as a second overload | anon/authenticated denied, service_role allowed on the new overload | Needs 014 (next) before any app change — verified in sequence | Instant | `drop function` (5-arg) + recreate 012's version |
| 014 | 009–013 | Nullable columns added, **confirmed row count unchanged**; new table; function re-created with same 5-arg signature, **grants confirmed preserved** | New function locked to service_role | None needed yet (017 extends further first) | Instant at current size | Documented in the file's own header |
| 015 | None | New table, zero rows affected | Deny-all RLS confirmed | Dormant | Instant | `drop table` |
| 016 | 014 | Nullable column added; new function | service_role only, confirmed | None needed | Instant | Documented in file |
| 017 | 014 | **Confirmed the old 3-column-return overload is fully gone**; confirmed a real transition still returns success/error/new_status by name exactly as the existing admin route destructures, plus the 2 new columns | service_role only, confirmed | **Verified directly**: existing caller's named-field destructuring still works unmodified | Instant | Full rollback script included in the file itself |
| 018 | 014/017 | Nullable columns + partial index added | RLS already deny-all from 014, unchanged | Dormant until `FULFILLMENT_NOTIFICATION_OUTBOX_ENABLED` | Instant | Documented in file |
| 019 | 015 | Nullable columns added | RLS already deny-all from 015, unchanged | Dormant until `CHIT_CHATS_POSTAGE_PURCHASE_ENABLED` | Instant | Documented in file |
| 020 | 013/016/017 | No schema change | N/A | **Confirmed `search_path` is actually set** on all 3 functions, not just claimed | Instant (config only) | `alter function reset search_path` |
| **021** | None | **Verified with a real pre-existing row in a pre-021 status** (`CANCELLED`): the constraint swap leaves it unchanged; the new `refundedCents` column defaults to 0 retroactively, not NULL. **Confirmed the new constraint is a strict superset**: all 4 old values plus the 2 new ones are accepted; a bogus value is still rejected | New function locked to service_role | No app change needed yet (webhook route already has no refund-handling code — this is what adds it) | **One real cost**: the constraint swap validates every existing row — trivial at Production's current scale (4 orders) | Full rollback script in the file |
| 022 | 021 (same table) | 2 new indexes confirmed present, zero row change | N/A | None | Brief write-lock during index build — negligible at current table size | `drop index` |
| 023 | 021 | New table; **confirmed old 3-arg overload is fully gone**; **verified a genuine double-delivery of the same Square refund id is NOT double-applied** (second call returns null, `refundedCents` stays at the first amount) | service_role only, confirmed | This is the real fix for a documented double-count risk | Instant | Documented in file |
| **024** | None | New table, new function, zero existing data touched | service_role only, confirmed | **Verified the exact 3-named-arg RPC call shape `src/lib/server/rateLimit.ts` actually uses** works correctly, including the 4th call in a window being correctly rejected and two different keys having independent buckets | Instant | `drop function` + `drop table` |
| 025 | None | New table | RLS enabled | **Verified** a real duplicate `idempotencyKey` is rejected, and `formType` is correctly restricted to `contact`/`appointment` only | Instant | `drop table` |
| 026 | 023 | Columns added; **confirmed old-shape overload is fully gone**; grants on both functions confirmed correct | service_role only, confirmed | Builds on 023's fix for notification retry | Instant | Documented in file |
| 027 | None (Supabase-platform function) | N/A | Confirmed this is a genuine local-sandbox limitation (the function doesn't exist in PGlite) — not re-tested as passing, re-tested as *failing for the expected, documented reason* | Pure hardening, zero functional risk on real Production (027's own header already confirms the function is a non-exploitable event trigger) | Instant | `grant ... to anon/authenticated` |

**End-to-end**: after all 26 applicable migrations, a full synthetic order lifecycle — create (with a real `checkoutAttemptId`) → mark paid (auto-initializes fulfillment) → transition to `IN_PRODUCTION` → full refund → fulfillment correctly blocked post-refund → rate limit correctly trips on the 4th request — passed exactly as the application code expects, confirmed test-by-test rather than only at the end.

## Customer continuity during the migration window

Grepped every one of 009–027 for any reference to `DesignProject`, `DesignSide`, `DesignObject`, `QuoteRequest`, `QuoteRequestLine`, or `Asset` — **zero matches** (one comment in 025 references `QuoteRequest` only as a design precedent, touches nothing). **None of the outstanding migrations ever reads, writes, locks, or alters any table Studio or the quote-request flow depends on.** Customers can keep customizing products and submitting quote requests with zero interruption and zero lock contention for the entire migration window, independent of how long it takes. The only table touched repeatedly across the batch is `MapleOrder` (011/014/016/021/022) — irrelevant today since checkout is disabled and no customer is writing to it live.

## Controlled execution procedure

1. **Pre-flight** (once, before touching Production): a fresh `scripts/backup/backup-database.sh` run (see `docs/backup-and-restore.md`) — not optional, see that doc's recommendation on Supabase Pro.
2. Apply strictly in file order, 009 → 027, one at a time — never as a single pasted block. After each file:
   - Confirm no error was returned by the SQL editor / CLI.
   - Run the matching read-only check from the table above (e.g. after 011, `select count(*) from "MapleOrder" where "checkoutAttemptId" is not null` should be 0 immediately after, since no live traffic sets it yet).
   - Confirm `CHECKOUT_DISABLED` is still `true` (it should never need to change during this procedure).
3. **Stop immediately, do not proceed to the next file, and do not attempt a fix live** if any of the following happens:
   - Any migration returns an error of any kind.
   - A post-migration check returns a different result than the table above predicts.
   - Any query against `MapleOrder`, `PaymentAttempt`, `QuoteRequest`, or `DesignProject` from an unrelated manual check (e.g. the admin dashboard) returns unexpected data.
   - Total elapsed time for any single file exceeds a few seconds (every file in this batch is expected to be near-instant at Production's current data volume — a long-running statement means something unexpected is happening, e.g. an unindexed table far larger than assumed).
4. If stopped: the specific file's own `-- Rollback:` comment (present in every migration from 014 onward; 009/010/012/013 are trivially reversible as noted in the table) is the recovery path for that one file. Do not attempt to roll back files that already succeeded unless there's a specific reason to.
5. After 027 (or wherever the batch stops): re-run `src/app/api/admin/*` read-only routes and the integration-readiness script (`scripts/check-integrations-readonly.mjs`) against Production to confirm the live app still sees a healthy schema.

This procedure is designed to be run by a human following it step by step, or by me in a future session with your explicit go-ahead for that specific session — either way, never unattended.
