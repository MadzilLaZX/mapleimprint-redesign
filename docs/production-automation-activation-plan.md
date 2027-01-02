# Production automation activation plan — payment reconciliation + notification retry-sweep
**2027-01-02. Prepared only — nothing here is active. Do not merge/deploy/set the missing secret until explicitly authorized.**

## Mechanism chosen: Vercel native Cron, one job per entry (not a new GitHub Actions duplicate)

`vercel.json`'s `crons` array already has one entry per job, which already satisfies "one
scheduler per job":
```json
{ "path": "/api/admin/orders/notifications/retry-sweep", "schedule": "0 * * * *" },
{ "path": "/api/admin/payments/reconcile", "schedule": "*/15 * * * *" }
```
Vercel Cron only ever fires against a project's **Production** deployment — confirmed against
Vercel's own docs, and already relied on elsewhere in this codebase (the Preview-only GitHub
Actions workflows exist specifically *because* this mechanism can't reach Preview). This is
correct isolation, not a gap: Production's automation and Preview's automation were never going
to share a scheduler.

**Plan limits verified directly** (not assumed): this Vercel team is on the **Pro** plan
(`get_team` confirmed `"plan": "pro"`), which supports cron expressions finer than daily — the
hourly and 15-minute schedules above are both within what Pro allows. (Hobby restricts cron to
once-daily; not a constraint here.)

## Authentication — already built, confirmed by reading the code, not assumed

Both routes are already in `proxy.ts`'s `CRON_PATHS` set, which accepts `Authorization: Bearer
$CRON_SECRET` as an alternative to the staff session cookie. Both routes' own handlers
additionally re-check the header themselves (`isValidCronAuthHeader()`), which **fails closed**
when `CRON_SECRET` is undefined — confirmed this is exactly why the existing hourly Production
cron call (already live today, since `retry-sweep`'s entry is already on `master`) has been a
harmless, silent 401 every hour: no `CRON_SECRET` exists for the Production target yet.

## Idempotency — already built, confirmed by reading each route's own locking, not assumed

- **`/api/admin/payments/reconcile`**: calls `claimReconciliationRun()` before doing anything —
  "a concurrent trigger for the SAME kind is refused" (the route's own comment, confirmed against
  migration 034/035's run-lock + checkpoint-fencing columns). Two overlapping invocations (e.g. a
  slow run still in flight when the next scheduled tick fires) cannot double-process.
- **`/api/admin/orders/notifications/retry-sweep`**: claims each pending notification via a
  time-boxed lease (`DEFAULT_NOTIFICATION_LEASE_MS`, `fulfillmentNotificationOutbox.ts`) before
  acting on it — a second concurrent sweep sees the lease and skips, never double-sends.

Neither route needed any change to satisfy this — both were already built this way for reasons
unrelated to Production activation specifically (Preview's own GitHub Actions workflows already
exercise the exact same locking).

## Environment isolation — confirmed, unchanged by this plan

Preview's two GitHub Actions workflows (`preview-payment-reconciliation-sweep.yml`,
`preview-notification-retry-sweep.yml`) are untouched by this plan and remain the only mechanism
that ever calls a Preview deployment. Production's native Cron calls only ever reach Production's
own deployment, using Production's own Supabase/Square credentials (already confirmed separate
from Preview's in the env-var isolation review). Nothing here changes that.

## What's missing before this can ever actually run on Production

1. **A `CRON_SECRET` value for the Production target** — does not exist today (confirmed via a
   live env-var listing). This is a credential only you should generate and set (e.g. `openssl
   rand -hex 32`, paste into Vercel's Production env as type Sensitive) — I will not create or
   request it. Creating it does not by itself activate anything further (see below).
2. **Migrations 017/018** (retry-sweep's outbox tables) and **033/034/035/036** (reconcile's
   unmatched-event/run-lock/checkpoint tables) applied to Production — part of the already-prepared
   009–036 batch, still pending your approval.
3. **`round5` merged to `master` and deployed** — `master`'s `vercel.json` today only has the
   retry-sweep entry; the reconcile entry only exists on `round5` and has never reached Production.
4. **`FULFILLMENT_NOTIFICATION_OUTBOX_ENABLED=true` set for Production** (retry-sweep 503s
   immediately without it — safe, but means nothing runs until this is also set deliberately).

Until all four of the above happen, both cron entries already present in `vercel.json` are inert
by construction (1/3/4 block it outright; 2 makes the underlying tables the routes query not
exist yet). No code change is needed to "arm" this safely — the existing fail-closed checks
already do that. The only remaining step, once you decide to authorize activation, is completing
1–4 above, in that order.
