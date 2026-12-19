# Production database migration & launch readiness plan

Written at `checkout-square-payments` HEAD `20d7b33`, staging at migration 016. **No Production
database was connected to, queried, or written to produce this document** — everything below is
derived from repository evidence (migration file headers, `supabase/staging-baseline/README.md`,
existing runbooks) and a live, read-only, key-names-only check of Vercel's Production environment
variables (no secret values decrypted or displayed). Production Supabase
(`maple-imprint-catalogue`, `ovqkwedpwmuusnijbxro`) is confirmed **not currently visible** to this
session's Supabase connector — only `mapleimprint-staging` (`yqtkfogdcozqrvqblicn`) is.

This complements, not replaces, `docs/production-launch-runbook.md` (env vars, bucket cutover,
real-payment test, GO/NO-GO checklist) and `docs/private-bucket-cutover.md` (artwork storage detail)
— both already cover their areas well and are referenced below rather than duplicated. This
document's new contribution is specifically the **migration sequence and safety analysis**, which
didn't exist anywhere in the repo before.

## 1. Migration sequence for Production

### What repo evidence says is already applied to Production

Every migration file's own header was checked for explicit APPLIED/NOT APPLIED language — this is
the only evidence available without a DB connection, and is treated as a finding, not a certainty.

| Migration | Production status per repo evidence | Basis |
|---|---|---|
| 001–006 | **Applied** (inferred) | 007/008/009 describe themselves as using "the same out-of-band process as 001–006"; a real production order (`MO-KZULY7SS`) is cited in 007 as already existing, which requires 002 (`MapleOrder`) to already exist |
| 007 | **Applied** | Explicit: "APPLIED against ... ovqkwedpwmuusnijbxro, 2026-11-10" |
| 008 | **Applied** (catalogue-engine/Prisma domain, separate from the main app's migration flow) | Explicit: "APPLIED 2026-11-11 to the live maple-imprint-catalogue Supabase project" |
| 009 | **Applied** | Explicit: "APPLIED against ... ovqkwedpwmuusnijbxro" |
| 010 | **Not applied** | Explicit: "STILL NOT APPLIED to maple-imprint-catalogue (Production...)" |
| 011 | **Not applied** | Explicit: "NOT APPLIED as of this file being written" |
| 012, 013 | **Not applied** (no explicit statement, but both exist only to fix bugs found testing 011's staging-only feature; staging's own migration history names them as separate entries from 011, confirming they were staging-specific work) | Inference from 011/014's context |
| 014, 015 | **Not applied** | Explicit: "NOT APPLIED to any live database... Production access is explicitly paused this round" |
| 016 | **Not applied** | New this engagement; applied only to staging this round (verified directly, below) |

**Caveat, per this task's own instruction:** this is evidence of what was true when these comments
were written, not a live Production read. Treat it as the working assumption, not a fact, until
step 3 of the release plan (below) directly inspects Production's actual migration history.

### Staging's actual applied state (live-reverified just now, not from memory)

`mapleimprint-staging` has 001–007, 009–016 applied, plus three staging-only bootstrap files
(`staging_baseline_001_core_tables`, `_002_storage_bucket`, and `003_grants.sql`, covering what
Production already has natively: the base `DesignProject`/`DesignSide`/`DesignObject` tables and
table-level grants). **008 is correctly absent from staging** — it modifies `SupplierProduct`, a
catalogue-engine/Prisma-managed table that staging's baseline deliberately does not model at all
(`supabase/staging-baseline/README.md`: "Does NOT cover catalogue-engine's own schema").

### Required execution order against Production

```
001 → 002 → 003 → 004 → 005 → 006 → 007 → 009 → 010 → 011 → 012 → 013 → 014 → 015 → 016
```

008 runs separately, against catalogue-engine's own Prisma-managed tables, independent of this
sequence (different domain, different tooling — see `catalogue-engine/prisma/schema.prisma`).

**Why this order is safe to run even over an already-partially-applied database:** every
`CREATE TABLE`/`ALTER TABLE ... ADD COLUMN` in all 16 files uses `IF NOT EXISTS` (verified by
grepping every migration file for bare `CREATE TABLE`/`ADD COLUMN` without that guard — zero
matches). Already-applied steps (likely 001–009) become safe no-ops; genuinely new steps (010–016)
apply cleanly. This is true *regardless* of whether the "applied" table above turns out to be
exactly right — idempotency is what makes "just run them all, in order" safe even if Production's
real history differs slightly from this repo-evidence reconstruction.

## 2. Migration 016 — dependencies and safety findings

Migration 016 (`claim_square_order_creation()`) requires, in order:
- **011** (`MapleOrder.checkoutAttemptId` column) — 016's calling code (`/api/checkout/pay/route.ts`)
  only reaches the claim function on a code path gated by `checkoutAttemptId` lookups.
- **012, 013** (`mark_order_paid_and_sync_attempt` refinements) — not a hard SQL dependency, but
  part of the same checkout-attempt retry model; applying 016 without them would leave the
  adjacent, already-fixed PaymentAttempt-bookkeeping bugs unfixed on Production.

**Before enabling the updated checkout code path on Production, verify 016 is actually installed**
(this is the task's own explicit ask). Verification query, safe/read-only, run once Production
access exists:

```sql
select p.oid::regprocedure as signature
from pg_proc p
where p.proname = 'claim_square_order_creation';
-- Expect exactly one row: claim_square_order_creation(uuid,integer)

select grantee, privilege_type
from information_schema.routine_privileges
where routine_name = 'claim_square_order_creation';
-- Expect only service_role (and the table owner) with EXECUTE -- never anon/authenticated
```

This exact pair of queries was already run against staging this session (confirmed: one 2-arg
signature, EXECUTE granted only to the owner role and `service_role`). Re-running them against
Production after applying 016 there is the verification step, not a new procedure to design.

**No destructive operations found in 016**: adds one nullable column, creates one new function with
correct grants. No drops, no data mutation beyond what the function does at runtime (and that only
ever sets a timestamp or returns state — never deletes or overwrites order data).

## 3. Migration safety across the full set — destructive-operation review

Full grep sweep of all 16 files for `DROP TABLE`, `DROP COLUMN`, `TRUNCATE`, `DELETE FROM`, bare
`ALTER COLUMN ... TYPE`, and non-guarded `CREATE`/`ADD COLUMN` found **exactly one** real DROP:

- **Migration 013**: `drop function if exists mark_order_paid_and_sync_attempt(uuid, text, text, jsonb);`
  followed immediately by `create function` for the 5-parameter version. This is a **function
  signature replacement**, not a data operation — no rows are touched. On Production (where the
  4-parameter version from 007/009 almost certainly still exists), this DROP will fire for real,
  not as a no-op.

  **Risk**: `mark_order_paid_and_sync_attempt` is the one function that marks a real payment PAID.
  If the DROP and the subsequent CREATE are submitted as two separate round-trips (not one script
  execution), there's a window where a concurrent webhook or `/api/checkout/pay` request could find
  no such function at all.

  **Mitigation — not a maintenance-mode requirement, but an execution-method requirement**: submit
  migration 013's entire file as **one single paste-and-run** in the SQL editor (or one
  non-interactive script execution). A single submitted script runs as one implicit transaction;
  other sessions never observe the function as absent. Do not split 013 into multiple separate
  executions. As defense-in-depth, still prefer a low-traffic window for this one file specifically.

- **Migration 011**: `CREATE UNIQUE INDEX IF NOT EXISTS "MapleOrder_checkoutAttemptId_key" ...` on
  `MapleOrder` — a plain (non-`CONCURRENTLY`) index build takes a lock that blocks writes to
  `MapleOrder` for the build's duration. Every other new index in 010/014/015 is on a brand-new,
  empty table (instant regardless of method) — **011 is the only one landing on a table that will
  already hold real Production order rows**. Recommend either `CREATE UNIQUE INDEX CONCURRENTLY`
  (requires running outside a transaction block, can't be bundled with other DDL in the same
  script) or applying 011 specifically during low-traffic hours. For a realistic order-table size
  this is likely seconds, not minutes, but it's the one genuine write-blocking operation in the set.

**No other migration (001–010, 012, 014–016) performs a destructive or write-blocking operation.**
Every other new column is nullable with no default backfill required, and RLS is enabled with no
policies (deny-all, service-role-only) on every new table — consistent with every existing table.

## 4. Preserving existing data — what each migration touches

| Concern | Finding |
|---|---|
| Existing customers/accounts | No `User`/`Account`-style table is touched by any migration — this app has no separate customer-account table; customers are identified per-order by contact email (see `MapleOrder.contactEmail`), untouched by 001–016 |
| Existing orders | `MapleOrder` only ever gets new nullable columns (`checkoutAttemptId`, fulfillment fields, `squareOrderCreationClaimedAt`) — zero existing rows are rewritten, zero existing columns are altered or dropped |
| Existing quotes | `QuoteRequest`/`QuoteRequestLine` are untouched by every migration from 010 onward |
| Uploaded artwork | `Asset` table and the `design-uploads` bucket are untouched by any SQL migration — see §5 below for the bucket-privacy cutover, which is a Storage setting, not a schema change |
| Payment references | `PaymentAttempt` only gets read/written by the (already-reviewed) function changes in 007/012/013 — no column drops, no data rewrites outside the one function's own logic |
| Product catalog | Entirely outside `supabase/migrations/` — lives in catalogue-engine's separate Prisma-managed schema; migration 008 is the only touchpoint, and it's additive-only (nullable weight/dimension columns) |

## 5. Artwork storage cutover (summary — full detail in `docs/private-bucket-cutover.md`)

No code changes are needed — confirmed ready. The remaining work is Production-dashboard-only:

1. Confirm this round's signed-URL code is deployed to Production first.
2. Flip `design-uploads` to private in the Production Supabase dashboard (Storage settings),
   during low-traffic hours — any in-flight request holding an old plain public URL stops working
   the instant this flips.
3. Smoke-test immediately: Studio upload + fresh-reload, remove-background, submit a quote with a
   file, view it as customer and as admin, download the admin ZIP.
4. Confirm Production's `storage.objects` policy has no `anon` SELECT/listing policy on this bucket
   (dashboard check — Production's real policy was never captured as SQL in this repo).
5. Watch logs for `[storage] createSignedUrl failed`/`threw` for the first hour.

**Rollback**: flip the bucket back to public. The signed-URL code works correctly (if
unnecessarily) against a public bucket too — no code rollback needed either direction.

## 6. Production environment variables — live-reverified just now (key names only, no values decrypted)

Confirmed present for Production (target includes `production`): `SQUARE_ACCESS_TOKEN`,
`NEXT_PUBLIC_SQUARE_ENVIRONMENT`, `NEXT_PUBLIC_SQUARE_APPLICATION_ID`,
`NEXT_PUBLIC_SQUARE_LOCATION_ID`, `SQUARE_WEBHOOK_SIGNATURE_KEY`, `SQUARE_WEBHOOK_NOTIFICATION_URL`,
`RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_SESSION_SECRET`,
`SUPABASE_SERVICE_ROLE_KEY`, `GOOGLE_DRIVE_FOLDER_ID`, `GOOGLE_SHEET_ID`,
`GOOGLE_OAUTH_REFRESH_TOKEN`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_CLIENT_ID`.

**Confirmed still missing for Production — mandatory before any checkout/Studio/admin request can
succeed**: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Only Preview-scoped entries
exist for these two (pointed at staging) — Production has neither. This exactly matches
`production-launch-runbook.md`'s prior finding — re-verified live, not stale.

**Confirmed still correctly absent** (deliberate, not a gap): `CHIT_CHATS_API_ACCESS_TOKEN`,
`CHIT_CHATS_CLIENT_ID`, `CHIT_CHATS_ENVIRONMENT`, `OWNER_NOTIFICATION_EMAIL`,
`N8N_ORDER_CONFIRMATION_WEBHOOK_URL` — all Preview-only today. Add Chit Chats vars only alongside a
separate, deliberate decision to move Production off `FreeShippingProvider`.

**Cannot be verified without decrypting (out of scope for this session)**: whether Production's
`NEXT_PUBLIC_SQUARE_ENVIRONMENT` actually reads `production` rather than `sandbox` — its value is
stored encrypted. Confirm this directly in the Vercel dashboard before any real-card test.

## 7. Backup and recovery

No backup/snapshot action was taken or is needed from this session (no Production write occurred).
Before step 5 of the release plan below (applying migrations), the owner should:
- Confirm Supabase's automatic daily backups are enabled for the Production project (Settings →
  Database → Backups), and note the most recent backup timestamp.
- For extra safety given this is the first migration batch applied to Production in a while,
  consider taking a manual on-demand backup immediately before running 010–016 (Supabase dashboard,
  "Backups" tab → "Create backup" if available on the project's plan).
- Every migration here is additive and `IF NOT EXISTS`-guarded (§1, §3) — the realistic recovery
  scenario is "the DBA ran the wrong file" or "013 was split into two executions," not "the schema
  is corrupted." A point-in-time restore to immediately before the migration batch started is the
  correct recovery path if anything looks wrong afterward, rather than attempting to hand-write
  reverse migrations for a well-guarded additive set.

## 8. Release order of operations (for the authorized owner to execute, once approved)

1. Confirm Production Supabase ownership/organization access (see §9 — this session's connector
   cannot do this itself).
2. Confirm Production's automatic backups are enabled; note the latest backup timestamp (§7).
3. With real Production access, run the two read-only queries in §2's style against
   `information_schema`/`pg_proc` to see Production's *actual* current migration state — do not
   trust §1's table blindly once real access exists.
4. Reconcile any surprise: if Production's real state differs from §1's reconstruction, the
   `IF NOT EXISTS` guards mean running 001–016 in order is still safe regardless.
5. Apply migrations 001–016 in order (§1), submitting 013 as one single script execution (§3).
6. Re-run the verification queries from §2 against Production for `claim_square_order_creation`
   and `mark_order_paid_and_sync_attempt` — confirm correct signatures and grants.
7. Set `NEXT_PUBLIC_SUPABASE_URL`/`NEXT_PUBLIC_SUPABASE_ANON_KEY` for Production in Vercel (§6).
8. Execute the artwork-storage cutover (§5).
9. Make the tax/shipping activation decisions (separate, already-documented choices — Production
   stays on $0 tax / `FreeShippingProvider` unless a deliberate separate change is made).
10. Confirm `NEXT_PUBLIC_SQUARE_ENVIRONMENT=production` and the webhook URL match in Square's own
    dashboard (§6's one unverifiable item).
11. Perform one real, refunded Canadian-card payment + refund test.
12. Run final acceptance checks (`production-launch-runbook.md` §6/§8).
13. Obtain explicit sign-off before enabling public checkout traffic.

**Rollback boundary**: steps 7–10 (env vars, bucket setting, tax/shipping code branch, Square
config) are all reversible application-level configuration — undo by reverting the setting. Step 5
(migrations) is the one step needing a *database* recovery procedure (§7's point-in-time restore)
rather than a simple revert, specifically because of 013's function-replacement — though as noted,
it's additive and non-destructive, so a restore should only be needed if something genuinely went
wrong during execution (e.g., a partial/interrupted script), not as a routine expectation.

## 9. Supabase access recovery — exact steps for the authorized owner

This session's Supabase connector currently only sees `mapleimprint-staging`. To make Production
visible to a future session:

1. **Identify which Supabase account Claude's connector is authenticated as.** In claude.ai →
   Settings → Connectors → Supabase, the connected account's email is shown. This is the account
   that needs organization membership — not necessarily Ishaat's own personal login.
2. **In the Supabase dashboard, as the Production organization's owner** (Ishaat's account, the
   organization containing `maple-imprint-catalogue`): Organization Settings → Team → Invite
   member. Invite the email identified in step 1. Choose the minimum role that allows reading
   schema/running SQL (Supabase's "Developer" role is typically sufficient; avoid "Owner"/"Admin"
   unless specifically needed).
3. **Have that invited account accept the invitation** (check that email's inbox).
4. **Verify the connector is scoped correctly** — this requires a **new conversation**, not a retry
   in the current one: reconnecting mid-session does not refresh an already-established tool
   session's scope. In a fresh conversation, ask Claude to list Supabase projects; confirm both
   `mapleimprint-staging` and the Production project now both appear.
5. If the connector is tied to a *different* Supabase account than Ishaat's own (e.g., a
   service/shared account), the same invite-by-email process applies to whichever account
   claude.ai's connector settings show as connected — the mechanism doesn't change.

No invitation was sent, no permission was changed, and no Production credential was requested in
producing this document.

### Access model clarifications (answering the specific questions this matters for)

- **Is project-level access enough, or does it need to be organization-wide?** Supabase's invite
  happens at the **organization** level (there is no separate "invite to just this one project"
  flow in Supabase's own UI) — but once invited, a non-Owner/Admin role's actual project
  visibility is still governed by the organization's own project-access settings. If
  `maple-imprint-catalogue`'s organization has other projects besides Production, ask whether
  Supabase's project-scoped RBAC (where available on the org's plan) can limit the invited
  account to just this one project. If that's not available on the current plan, the invited
  account will see every project in the org — a real, disclosed scope expansion beyond "just
  Production," not something to assume away.
- **Does read-only inspection need a different role than later migrations?** Honestly: **probably
  not, technically.** Supabase's roles (Owner/Admin/Developer/Read-only, depending on the org's
  plan) don't finely separate "can run SELECT in the SQL editor" from "can run DDL in the SQL
  editor" within the same role tier — the SQL editor itself doesn't enforce statement-type limits
  beyond what the role can do. The real safety boundary for the read-only phase is **procedural**
  (only the documented SELECT queries in this file get run, reviewed before running), not a
  technical wall the Supabase role itself provides. Don't assume a role name implies a SQL-level
  restriction it doesn't actually have.
- **How to verify the correct project identity before running anything**: every query in this
  document should be run with the project's own dashboard open to **Project Settings → General →
  Reference ID**, confirmed to read `ovqkwedpwmuusnijbxro` (Production) — never assume from the
  project's display name alone, which an organization could rename. The matching safeguard for
  Claude's own ad hoc tool use: always call the Supabase connector's project-list operation first
  and confirm the returned name/ref before running any query against it (the practice followed
  throughout this engagement) — never reuse a project id from memory across sessions without
  re-confirming it in the current one.

## 10. Owner-dependent blockers (unchanged by this session, listed for completeness, not re-investigated)

- Production Supabase org access (§9, this document's new contribution).
- `NEXT_PUBLIC_SUPABASE_URL`/`NEXT_PUBLIC_SUPABASE_ANON_KEY` for Production (§6).
- GST/HST registration confirmation (accountant decision — `production-launch-handoff.md`).
- Chit Chats packaging measurements + origin-address reconciliation (owner-only physical/dashboard
  task — `docs/packaging-measurement-worksheet.md`).
- One real refunded Canadian-card payment test (§8 step 11 — needs the owner's deliberate approval).
