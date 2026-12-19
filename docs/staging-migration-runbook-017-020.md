# Staging migration runbook — 017, 018, 019, 020

Operator runbook for applying migrations `017_fulfillment_transition_flag.sql`,
`018_fulfillment_notification_outbox.sql`, `019_postage_purchase_claim.sql`, and
`020_pin_function_search_path.sql` to the **staging** Supabase project only. Written at
`checkout-square-payments` HEAD `2027468`. **No staging database was connected to, queried, or
written to produce this document** — every fact below is either repo evidence (migration files,
`docs/production-migration-and-launch-plan.md`) or SQL verified this round against a real,
disposable local PostgreSQL instance (`@electric-sql/pglite` — see
`src/lib/server/pgliteTestHarness.ts` and the `*.pglite.test.ts` files). It complements, and
reuses the established patterns of, `docs/production-migration-and-launch-plan.md` (the
equivalent document for Production's 001–016 batch) rather than duplicating its reasoning from
scratch.

**These four migrations are additive and reversible at the schema level. Nothing in this document
authorizes touching Production.** Production is `maple-imprint-catalogue`
(`ovqkwedpwmuusnijbxro`) — never run anything in this document against it.

## 1. Positively identify the staging project before running anything

Staging is `mapleimprint-staging`, Reference ID `yqtkfogdcozqrvqblicn` (confirmed in
`docs/production-migration-and-launch-plan.md` and `docs/environment-configuration.md`). Before
running any SQL in this document:

- In the Supabase dashboard (or via the Supabase connector's project-list operation), open
  **Project Settings → General → Reference ID** and confirm it reads `yqtkfogdcozqrvqblicn`.
  Never trust the project's display name alone — an organization could rename it.
- If using Claude's Supabase connector, call its project-list operation first and confirm the
  returned name/ref matches before running any query against it — the same safeguard
  `production-migration-and-launch-plan.md` §9 already establishes; don't reuse a project id from
  memory across sessions.

## 2. Inspect current migration history

Staging's state as of the last time this engagement had access (per
`production-migration-and-launch-plan.md`, written at HEAD `20d7b33`): **001–007, 009–016
applied**, plus three staging-only bootstrap files unrelated to this batch. That is the working
assumption, not a certainty — re-verify directly:

```sql
-- Does the OLD (014) 4-column return shape or the NEW (017) 5-column shape exist right now?
select p.oid::regprocedure as signature, pg_get_function_result(p.oid) as returns
from pg_proc p
where p.proname = 'transition_order_fulfillment_status';

-- Do 018's outbox columns already exist?
select column_name from information_schema.columns
where table_name = 'MapleOrderFulfillmentEvent' and column_name like 'notif%';

-- Do 019's claim columns already exist?
select column_name from information_schema.columns
where table_name = 'MapleOrderShippingQuote' and column_name like 'postage%';

-- Is search_path already pinned on any of the three functions (020)?
select proname, proconfig from pg_proc
where proname in ('mark_order_paid_and_sync_attempt', 'claim_square_order_creation', 'transition_order_fulfillment_status');
```

Expected result if staging is still at the state the last round observed: the first query returns
`returns = TABLE(success boolean, error text, new_status text)` (014's shape, no `transitioned`/
`event_id`); the second and third return zero rows; the fourth returns `proconfig = null` for all
three. If any of these differ, **stop and reconcile before proceeding** — it means either this
document is stale or someone already applied part of this batch.

## 3. Verify prerequisite migrations

| Migration | Hard prerequisites | Why |
|---|---|---|
| 017 | 002 (`MapleOrder`), 014 (`MapleOrderFulfillmentEvent`, the original 4-column function) | 017 is a DROP + CREATE of 014's function, same parameter signature |
| 018 | 014 (`MapleOrderFulfillmentEvent` must exist) | Adds columns to that table only |
| 019 | 002 (`MapleOrder`), 015 (`MapleOrderShippingQuote`) | Adds columns to that table only |
| 020 | 007/013/014 (`mark_order_paid_and_sync_attempt`), 016 (`claim_square_order_creation`), 017 (`transition_order_fulfillment_status`, current form) | `ALTER FUNCTION` targets each function by its exact current parameter signature — must exist first |

Per §2's expected staging state, 002/007/009/013/014/015/016 are already applied — so 017/018/019
have no missing prerequisite today. If query 1 above instead returns zero rows (the function
doesn't exist at all), **stop**: that means 014 itself was never applied, and this batch cannot
proceed until that's investigated separately — do not attempt to apply 017 standalone to "fix" it.

## 4. Back up affected staging data

Same posture as `production-migration-and-launch-plan.md` §7, applied to staging: every migration
in this batch is `ADD COLUMN IF NOT EXISTS` or `DROP FUNCTION IF EXISTS` + `CREATE FUNCTION`/
`ALTER FUNCTION` — no `DROP TABLE`, `TRUNCATE`, `DELETE FROM`, or data rewrite anywhere in 017,
018, 019, or 020 (verified by reading all four files in full this round).

- Confirm Supabase's automatic daily backups are enabled for `mapleimprint-staging` (Settings →
  Database → Backups) and note the most recent backup timestamp before starting.
- **017 is a function-signature replacement** (same risk class `production-migration-and-launch-plan.md`
  §3 already flagged for migration 013's `mark_order_paid_and_sync_attempt` DROP+CREATE): for the
  brief moment between the `drop function` and the following `create function` statements,
  `transition_order_fulfillment_status` does not exist at all. **Submit 017's entire file as one
  single paste-and-run / one non-interactive script execution** — never split the DROP and CREATE
  into separate round-trips. Since staging has far lower real traffic than Production, the actual
  risk window is smaller, but the mitigation costs nothing and removes the risk entirely.
- A manual on-demand backup immediately before this batch (if available on staging's plan) is
  reasonable extra safety but not required — the realistic recovery scenario (per
  `production-migration-and-launch-plan.md`'s same reasoning) is "the wrong file was run" or "017
  was split into two executions," not schema corruption, and a point-in-time restore to
  immediately before the batch started is the correct recovery path if anything looks wrong.

## 5. Exact migration execution order

```
017 → 018 → 019 → 020
```

017/018/019 have no dependency on each other (confirmed this round by applying 018 before 017
against a real disposable Postgres instance with no error — see
`fulfillmentNotificationOutbox.pglite.test.ts`'s harness usage) — this specific order is chosen
only because it matches the order the migration files were authored in, and because 020 depends
on 017's function existing in its current form. Submit each file as one complete script execution
(§4's point applies specifically to 017; 018/019/020 have no DROP, so splitting them carries no
equivalent risk, but one-script-per-file is still the simplest, safest default for all four).

## 6. Confirm each migration succeeded

After 017:
```sql
select p.oid::regprocedure as signature, pg_get_function_result(p.oid) as returns
from pg_proc p where p.proname = 'transition_order_fulfillment_status';
-- Expect: transition_order_fulfillment_status(uuid,text,text,text)
--   returns TABLE(success boolean, error text, new_status text, transitioned boolean, event_id uuid)
```

After 018:
```sql
select column_name, data_type from information_schema.columns
where table_name = 'MapleOrderFulfillmentEvent' and column_name in
  ('notifiedAt', 'notificationClaimedAt', 'notificationClaimToken', 'notificationAttempts')
order by column_name;
-- Expect exactly 4 rows
select indexname from pg_indexes where indexname = 'MapleOrderFulfillmentEvent_unnotified_idx';
-- Expect exactly 1 row
```

After 019:
```sql
select column_name from information_schema.columns
where table_name = 'MapleOrderShippingQuote' and column_name like 'postage%'
order by column_name;
-- Expect exactly 5 rows: postagePurchaseClaimToken, postagePurchaseClaimedAt,
--   postagePurchaseFlaggedAt, postagePurchaseState, postagePurchasedAt
```

After 020 (see §7/§8 below for the full query — same one answers "succeeded" and "grants/search_path correct").

## 7. Inspect RPC signatures

Same query pattern `production-migration-and-launch-plan.md` §2 already established for
`claim_square_order_creation` (and already run against staging in an earlier round) — reused here
for the function this batch touches:

```sql
select p.oid::regprocedure as signature, pg_get_function_result(p.oid) as returns, p.proconfig
from pg_proc p
where p.proname = 'transition_order_fulfillment_status';
-- Expect exactly one row: transition_order_fulfillment_status(uuid,text,text,text)
```

## 8. Validate required database permissions

```sql
select routine_name, grantee, privilege_type
from information_schema.routine_privileges
where routine_name = 'transition_order_fulfillment_status';
-- Expect only service_role (and the owning role) with EXECUTE -- never anon/authenticated.
-- 017's own file re-asserts this revoke/grant block explicitly (017_fulfillment_transition_flag.sql,
-- the three `revoke` lines + one `grant ... to service_role` line) -- this query confirms it took effect.
```

018 and 019 add no new function, so there is no new grant to check for them — table-level RLS
(§9) is their only access-control surface.

## 9. Verify RLS behavior

018 and 019 add columns to tables whose RLS posture was already established (deny-all,
service-role-only) by 014 and 015 respectively — this batch does not add or change any RLS
policy. Confirm it stayed that way (a defensive check, not an expected change):

```sql
select polname, tablename from pg_policies
where tablename in ('MapleOrderFulfillmentEvent', 'MapleOrderShippingQuote');
-- Expect ZERO rows -- deny-all means no policies exist at all; access is only via the
-- service-role client (which bypasses RLS entirely), exactly as every other MapleOrder*
-- table in this schema already works.
select relrowsecurity from pg_class where relname in ('MapleOrderFulfillmentEvent', 'MapleOrderShippingQuote');
-- Expect `t` (true) for both -- RLS enabled, with no policies, is what "deny-all" means in practice.
```

## 10. Test concurrent transactions against real staging

This engagement has already done this exact kind of test against `mapleimprint-staging` once
before, for `claim_square_order_creation()` (`docs/payment-idempotency-design.md`: "fired 4 truly
concurrent calls... parallel tool invocations, not sequential... exactly 1 of 4 returned
`claimed: true`"). Reuse the identical method for this batch, against synthetic data only,
deleted after:

1. Insert one synthetic `MapleOrder` row (`reference` prefixed `MO-TEST-STAGING-017`, `status =
   'PAID'`, `"fulfillmentStatus" = 'IN_PRODUCTION'`).
2. Fire **two truly concurrent** (parallel tool invocations in the same turn, not sequential)
   calls: `select * from transition_order_fulfillment_status('<that order's id>', 'SHIPPED',
   'UPS', 'TRACK-TEST-1')`. Expect exactly one `transitioned = true`, exactly one
   `transitioned = false` — this is the SAME assertion
   `fulfillmentTransition.pglite.test.ts`'s "TWO GENUINELY CONCURRENT transition calls" test
   already proved against a real (if local, disposable) Postgres instance; this step re-proves it
   against the actual staging engine/version/extensions.
3. Confirm exactly one row exists in `MapleOrderFulfillmentEvent` for that order (`select
   count(*) from "MapleOrderFulfillmentEvent" where "orderId" = '<id>'` → expect `1`).
4. For 018/019's CAS columns specifically: fire two concurrent `UPDATE ... WHERE ... RETURNING`
   statements matching the exact SQL in `fulfillmentNotificationOutbox.pglite.test.ts`'s
   `claimFresh()` helper (or `chitChatsPostagePurchaseClaim.pglite.test.ts`'s equivalent) against
   a synthetic event/quote row — expect exactly one to return a row.
5. Delete the synthetic order (cascades to its `MapleOrderFulfillmentEvent`/
   `MapleOrderShippingQuote` rows via `on delete cascade`, per 002/014/015's own foreign keys) —
   confirm zero `MO-TEST-STAGING-017%` rows remain afterward.

## 11. Confirm existing fulfillment routes still work

017 changes `transition_order_fulfillment_status`'s return shape, but the one real caller
(`src/app/api/admin/orders/[reference]/fulfillment/route.ts`) destructures named fields
(`result.success`/`result.error`/`result.new_status`), not positional ones — confirmed by reading
that file this round and in round 13. After applying 017 (and before any code change to consume
`transitioned`/`event_id`), smoke-test the REAL route against a synthetic order through the actual
deployed Preview (not just raw SQL):

1. Create a synthetic PAID delivery order (or reuse one from §10).
2. Through `/admin` (authenticated staff session), mark it "In production," then "Shipped" (with
   a tracking number). Confirm the UI shows the new status and no error.
3. Confirm exactly one shipment-confirmation email attempt was logged (check Resend's dashboard
   or server logs for a `sendEmail` call) — not zero, not two.
4. Repeat the SAME "Mark Shipped" action again from a second browser tab — confirm it's rejected
   or is a harmless no-op (the RPC's own idempotency), and does NOT send a second email.
5. Delete the synthetic order afterward.

## 12. Identify and recover from partial migration failure

- **017's DROP+CREATE fails between the two statements** (e.g., a typo introduced before
  applying): detection is immediate — re-run §7's query; if it returns zero rows,
  `transition_order_fulfillment_status` doesn't exist at all, and every real request to
  `/api/admin/orders/[reference]/fulfillment` will fail with a clear Postgres "function does not
  exist" error (surfaced by the route as its existing 502 path) rather than silently
  misbehaving. **Recovery**: re-run the complete, unmodified 017 file — `drop function if exists`
  makes this safe to retry even from a half-applied state, and it only ever recreates the
  function, touching no data.
- **018/019's `ADD COLUMN IF NOT EXISTS` statements are fully idempotent** — if a script execution
  is interrupted partway through a multi-column `ALTER TABLE`, simply re-run the same file; already
  -added columns are skipped, not duplicated or errored on.
- **020's `ALTER FUNCTION ... SET search_path` statements are independent per-statement** — if one
  of the three fails (e.g., because 017 wasn't actually applied first, so
  `transition_order_fulfillment_status(uuid,text,text,text)`'s current form doesn't match), the
  other two are unaffected (each is matched by exact signature) — fix the root cause (apply the
  missing prerequisite) and re-run just 020.
- **General rule**: for all four files, re-running the complete, unmodified file is always the
  correct first recovery action — none of them have a "do this differently on retry" step. Escalate
  to a point-in-time restore only if a query in §6 shows a genuinely unexpected state that re-running
  the file doesn't resolve (which would indicate something this runbook didn't anticipate, not a
  routine partial-application).

## 13. Roll back application changes safely

**Not applicable to this specific batch** — no application code deployed anywhere depends on
017/018/019/020's new columns or return fields (per this engagement's own repeated, deliberate
choice not to wire `fulfillmentNotificationOutbox.ts`/`chitChatsPostagePurchaseClaim.ts` into live
routes until staging verification exists). There is no application-level rollback to perform for
this batch specifically. If a FUTURE round does wire them in, that future round's own change
should include its own rollback note at that time (each dormant module's header already states
exactly what the eventual call-site change looks like, which is also what its revert looks like).

## 14. When SQL rollback is appropriate versus forward repair

- **Prefer forward repair (re-run the file) for**: any `ADD COLUMN IF NOT EXISTS` statement (018,
  019, and 020's `ALTER FUNCTION`) — these are idempotent by design; a failure almost always means
  "didn't finish," not "did something wrong," and re-running fixes it with zero risk.
- **Prefer forward repair for 017's DROP+CREATE too**, specifically because nothing downstream yet
  depends on its NEW return columns — re-running the unmodified file restores the intended state
  either way.
- **Only use the documented SQL rollback** (each migration file's own trailing "Rollback:" comment
  — `reset search_path` for 020, `drop column if exists ...` for 018/019, `drop function` +
  restoring 014's original definition for 017) **if the decision is to abandon this batch
  entirely** (e.g., the owner decides not to pursue the outbox/claim work at all) — not as a
  response to an in-progress failure, where forward repair is simpler and equally safe.
- **Point-in-time restore** is reserved for the scenario neither of the above covers: a query in
  §6 shows the schema in a state that doesn't match "not yet applied," "fully applied," or "safe
  to re-run" — which would mean something happened this runbook didn't anticipate, not a routine
  partial application of an idempotent, additive migration set.
