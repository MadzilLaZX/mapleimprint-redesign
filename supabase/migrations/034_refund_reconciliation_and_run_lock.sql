-- Part of the owner-authorized production reconciliation build (2027-01-02). Two additions:
--
-- 1. UnmatchedRefundEvent -- the refund-side twin of migration 033's UnmatchedPaymentEvent.
--    Kept as a SEPARATE table (not a "kind" column on UnmatchedPaymentEvent) because a refund's
--    identifying id (squareRefundId) and the payment it refunds (squarePaymentId) are genuinely
--    two different Square object ids -- conflating them into one generic column made the schema
--    harder to reason about for a correctness-critical table, for no real benefit.
--
-- 2. PaymentReconciliationRun + claim_reconciliation_run() -- durable run log AND the overlapping-
--    execution guard the owner's audit asked to verify exists, not just be assumed from "the
--    windows overlap." A genuinely concurrent second trigger (e.g. a slow run plus the next
--    scheduled one firing before it finishes) now fails closed via a Postgres advisory lock --
--    same mechanism class as migration 016's claim_square_order_creation(), same self-heal
--    posture (a run that never reached 'completed'/'failed' within p_stale_after_seconds is
--    treated as abandoned and reclaimable, so a crashed sweep can't permanently block future
--    ones).

create table "UnmatchedRefundEvent" (
  id uuid primary key default gen_random_uuid(),
  "squareRefundId" text not null,
  "squarePaymentId" text not null,
  "refundStatus" text not null,
  "amountCents" integer,
  source text not null default 'webhook',
  "firstSeenAt" timestamptz not null default now(),
  "lastCheckedAt" timestamptz not null default now(),
  "checkCount" integer not null default 1,
  status text not null default 'unresolved',
  "resolvedMapleOrderId" uuid references "MapleOrder"(id),
  "resolvedAt" timestamptz,
  "resolutionNote" text,
  "rawPayload" jsonb,
  constraint "UnmatchedRefundEvent_squareRefundId_key" unique ("squareRefundId"),
  constraint "UnmatchedRefundEvent_source_check" check (source in ('webhook', 'reconciliation_sweep')),
  constraint "UnmatchedRefundEvent_status_check" check (status in ('unresolved', 'recovered', 'flagged_for_review'))
);
create index "UnmatchedRefundEvent_status_idx" on "UnmatchedRefundEvent" (status);
alter table "UnmatchedRefundEvent" enable row level security;
grant select, insert, update on "UnmatchedRefundEvent" to service_role;

create table "PaymentReconciliationRun" (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  "beginTime" timestamptz not null,
  "endTime" timestamptz not null,
  "startedAt" timestamptz not null default now(),
  "completedAt" timestamptz,
  status text not null default 'running',
  "errorMessage" text,
  scanned integer,
  recovered integer,
  "alreadyResolved" integer,
  flagged integer,
  "stillUnresolved" integer,
  constraint "PaymentReconciliationRun_kind_check" check (kind in ('payments', 'refunds')),
  constraint "PaymentReconciliationRun_status_check" check (status in ('running', 'completed', 'failed'))
);
create index "PaymentReconciliationRun_kind_status_idx" on "PaymentReconciliationRun" (kind, status, "startedAt");
alter table "PaymentReconciliationRun" enable row level security;
grant select, insert, update on "PaymentReconciliationRun" to service_role;

-- Atomically claims the right to start a reconciliation run of the given kind. Uses a session-
-- scoped advisory lock (pg_advisory_xact_lock, released automatically at transaction end) to
-- serialize the "is one already running" check against the insert -- a plain
-- SELECT-then-INSERT here would have exactly the same race claim_square_order_creation's own
-- migration-016 header already describes for the analogous order-creation problem: two
-- concurrent callers could both see "none running" before either inserts.
create or replace function claim_reconciliation_run(
  p_kind text,
  p_begin_time timestamptz,
  p_end_time timestamptz,
  p_stale_after_seconds integer default 600
)
returns table (claimed boolean, run_id uuid, blocked_since timestamptz)
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_existing_id uuid;
  v_existing_started_at timestamptz;
  v_new_id uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_kind, 0));

  select id, "startedAt" into v_existing_id, v_existing_started_at
  from "PaymentReconciliationRun"
  where "kind" = p_kind
    and status = 'running'
    and "startedAt" > (now() - make_interval(secs => p_stale_after_seconds))
  order by "startedAt" desc
  limit 1;

  if v_existing_id is not null then
    return query select false, v_existing_id, v_existing_started_at;
    return;
  end if;

  insert into "PaymentReconciliationRun" (kind, "beginTime", "endTime", status)
  values (p_kind, p_begin_time, p_end_time, 'running')
  returning id into v_new_id;

  return query select true, v_new_id, null::timestamptz;
end;
$$;

revoke all on function claim_reconciliation_run(text, timestamptz, timestamptz, integer) from public;
grant execute on function claim_reconciliation_run(text, timestamptz, timestamptz, integer) to service_role;

-- Rollback:
--   drop function claim_reconciliation_run(text, timestamptz, timestamptz, integer);
--   drop table "PaymentReconciliationRun";
--   drop table "UnmatchedRefundEvent";
-- Safe at any time -- paymentReconciliation.ts's/refundReconciliation.ts's writes to these must be
-- rolled back first, or they will error looking up objects that no longer exist.
