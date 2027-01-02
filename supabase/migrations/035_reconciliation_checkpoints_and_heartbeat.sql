-- Strengthens the reconciliation run-lock/checkpoint mechanism per the owner's follow-up
-- reliability audit (2027-01-02). Three changes:
--
-- 1. ReconciliationCheckpoint -- durable "where did the last successful scheduled run leave off"
--    marker, per kind. Previously the sweep always used a fixed lookback window (e.g. 2 hours) --
--    fine for a healthy, frequently-run schedule, but extended downtime (the schedule itself
--    failing, or simply never being turned on for days) would permanently skip everything older
--    than that fixed window once it finally did run. The checkpoint is advanced ONLY when a run
--    that was itself driven by the checkpoint (not an explicit, manually-specified historical
--    window -- see reconciliationRunLock.ts's own distinction) completes successfully in full.
--
-- 2. lastHeartbeatAt on PaymentReconciliationRun -- a genuinely long-running sweep (large
--    pagination volume) now proves it's still alive periodically rather than being judged solely
--    by how long ago it STARTED. claim_reconciliation_run()'s staleness check below now measures
--    from the most recent heartbeat, not startedAt -- so a legitimately slow run past the old
--    flat 600s threshold is not incorrectly reclaimed out from under it, while a run that stops
--    heartbeating (crashed, killed) still becomes reclaimable 600s after its LAST heartbeat.
--
-- 3. claim_reconciliation_run() now EXPLICITLY marks any stale 'running' row as 'abandoned'
--    before claiming a fresh one -- previously a stale row was simply ignored by the staleness
--    filter, never itself transitioned to a terminal state, leaving no clean audit trail of
--    "this one crashed" vs. "this one is still the live one." complete_reconciliation_run() (new,
--    replaces the previous plain UPDATE from TS) only transitions a row OUT of 'running' via
--    `where id = $1 and status = 'running'` -- a run that has already been marked 'abandoned' by a
--    later claimant can never overwrite that with a late 'completed'/'failed' of its own; the
--    caller is told whether its completion attempt actually applied.

create table "ReconciliationCheckpoint" (
  kind text primary key,
  "lastCompletedEndTime" timestamptz not null,
  "updatedAt" timestamptz not null default now(),
  constraint "ReconciliationCheckpoint_kind_check" check (kind in ('payments', 'refunds'))
);
alter table "ReconciliationCheckpoint" enable row level security;
grant select, insert, update on "ReconciliationCheckpoint" to service_role;

alter table "PaymentReconciliationRun" add column "lastHeartbeatAt" timestamptz;
alter table "PaymentReconciliationRun" add column "advancesCheckpoint" boolean not null default false;

-- The 4-argument version (migration 034) is dropped, not left as a coexisting overload --
-- `create or replace` cannot change an argument list, and leaving both would mean any call site
-- still passing exactly 4 args resolves to the OLD function (no heartbeat/abandon handling)
-- instead of an error, silently losing this migration's fixes.
drop function if exists claim_reconciliation_run(text, timestamptz, timestamptz, integer);

create function claim_reconciliation_run(
  p_kind text,
  p_begin_time timestamptz,
  p_end_time timestamptz,
  p_stale_after_seconds integer default 600,
  p_advances_checkpoint boolean default false
)
returns table (claimed boolean, run_id uuid, blocked_since timestamptz)
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_existing_id uuid;
  v_existing_heartbeat timestamptz;
  v_new_id uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_kind, 0));

  -- Explicitly classify every stale 'running' row for this kind as 'abandoned' first -- a crashed
  -- run gets a permanent, queryable record of having crashed, not just silence. Judged by
  -- coalesce(lastHeartbeatAt, startedAt): a run that never got to heartbeat even once is judged
  -- by its own start time, same as before this migration.
  update "PaymentReconciliationRun"
  set status = 'abandoned', "completedAt" = now(), "errorMessage" = 'Abandoned: no heartbeat within the staleness window (process likely crashed or was killed mid-run).'
  where kind = p_kind
    and status = 'running'
    and coalesce("lastHeartbeatAt", "startedAt") <= (now() - make_interval(secs => p_stale_after_seconds));

  select id, coalesce("lastHeartbeatAt", "startedAt") into v_existing_id, v_existing_heartbeat
  from "PaymentReconciliationRun"
  where "kind" = p_kind and status = 'running'
  order by "startedAt" desc
  limit 1;

  if v_existing_id is not null then
    return query select false, v_existing_id, v_existing_heartbeat;
    return;
  end if;

  insert into "PaymentReconciliationRun" (kind, "beginTime", "endTime", status, "lastHeartbeatAt", "advancesCheckpoint")
  values (p_kind, p_begin_time, p_end_time, 'running', now(), p_advances_checkpoint)
  returning id into v_new_id;

  return query select true, v_new_id, null::timestamptz;
end;
$$;

-- Heartbeat: the owning process calls this periodically while actively paginating. No CAS needed
-- here beyond "still running" -- only the process holding this exact run_id ever calls it for
-- that id, and a row already reclaimed as 'abandoned' simply won't match the WHERE clause, so a
-- zombie's late heartbeat after being reclaimed is silently a no-op, never resurrecting it.
create or replace function heartbeat_reconciliation_run(p_run_id uuid)
returns boolean
language sql
security invoker
set search_path = public, pg_temp
as $$
  update "PaymentReconciliationRun" set "lastHeartbeatAt" = now()
  where id = p_run_id and status = 'running'
  returning true;
$$;

-- Completion: the only way a run ever leaves 'running' for 'completed'/'failed'. The
-- `where ... and status = 'running'` clause is the fencing guard -- if this exact run was already
-- reclaimed as 'abandoned' by a later claimant (because its heartbeats stopped), this becomes a
-- genuine no-op (0 rows), and the caller (reconciliationRunLock.ts) is told that explicitly so it
-- knows NOT to advance the checkpoint on a completion that didn't actually apply.
create or replace function complete_reconciliation_run(
  p_run_id uuid,
  p_status text,
  p_error_message text default null,
  p_scanned integer default null,
  p_recovered integer default null,
  p_already_resolved integer default null,
  p_flagged integer default null,
  p_still_unresolved integer default null
)
returns boolean
language sql
security invoker
set search_path = public, pg_temp
as $$
  update "PaymentReconciliationRun"
  set status = p_status,
      "completedAt" = now(),
      "errorMessage" = p_error_message,
      scanned = p_scanned,
      recovered = p_recovered,
      "alreadyResolved" = p_already_resolved,
      flagged = p_flagged,
      "stillUnresolved" = p_still_unresolved
  where id = p_run_id and status = 'running'
  returning true;
$$;

alter table "PaymentReconciliationRun" drop constraint "PaymentReconciliationRun_status_check";
alter table "PaymentReconciliationRun" add constraint "PaymentReconciliationRun_status_check" check (status in ('running', 'completed', 'failed', 'abandoned'));

revoke all on function claim_reconciliation_run(text, timestamptz, timestamptz, integer, boolean) from public;
grant execute on function claim_reconciliation_run(text, timestamptz, timestamptz, integer, boolean) to service_role;
revoke all on function heartbeat_reconciliation_run(uuid) from public;
grant execute on function heartbeat_reconciliation_run(uuid) to service_role;
revoke all on function complete_reconciliation_run(uuid, text, text, integer, integer, integer, integer, integer) from public;
grant execute on function complete_reconciliation_run(uuid, text, text, integer, integer, integer, integer, integer) to service_role;

-- Rollback:
--   drop function complete_reconciliation_run(uuid, text, text, integer, integer, integer, integer, integer);
--   drop function heartbeat_reconciliation_run(uuid);
--   alter table "PaymentReconciliationRun" drop constraint "PaymentReconciliationRun_status_check";
--   alter table "PaymentReconciliationRun" add constraint "PaymentReconciliationRun_status_check" check (status in ('running', 'completed', 'failed'));
--   alter table "PaymentReconciliationRun" drop column "advancesCheckpoint";
--   alter table "PaymentReconciliationRun" drop column "lastHeartbeatAt";
--   drop table "ReconciliationCheckpoint";
-- Also restore the prior claim_reconciliation_run(text, timestamptz, timestamptz, integer)
-- 4-argument function from migration 034's own text if rolling back past this file; this
-- migration replaces it with a 5-argument overload of the same name.
