-- Closes a real double-count risk found this round while stress-testing 021's refund tracking:
-- the webhook route (square/route.ts) handles BOTH refund.created and refund.updated, and only
-- dedupes on the outer Square webhook event_id (ProcessedWebhookEvent) -- but Square assigns a
-- DIFFERENT event_id to refund.created and refund.updated even when both describe the SAME
-- underlying refund reaching status COMPLETED (a normal, documented Square behavior, not an edge
-- case). Before this migration, record_order_refund() had no awareness of WHICH refund it was
-- being asked to record -- it just added whatever amount it was given, every time it was called,
-- as long as the order was PAID/PARTIALLY_REFUNDED. Two distinct webhook deliveries (refund.created
-- then refund.updated, or any other pair of events) both reporting the same $20 refund as COMPLETED
-- would silently double it to $40 refunded against an order that was only ever refunded $20 for
-- real -- exactly the kind of error this round's directive asked to stress-test for.
--
-- Fix: track PROCESSED SQUARE REFUND IDS, not just processed webhook events, as their own durable,
-- atomic gate -- the same reasoning as ProcessedWebhookEvent, one layer deeper (keyed on Square's
-- refund object id, which is stable across however many webhook events reference it, rather than
-- the event id, which is not).
--
-- Changes record_order_refund's PARAMETER LIST, which per 013's hard-learned lesson (see that
-- file's header) creates a new overload with a fresh default-PUBLIC grant -- so the old 3-parameter
-- version is explicitly dropped and the new 4-parameter version's grants are explicitly set,
-- exactly like 013/014 did for mark_order_paid_and_sync_attempt.

create table if not exists "ProcessedSquareRefund" (
  "squareRefundId" text primary key,
  "orderId" uuid not null references "MapleOrder"(id) on delete cascade,
  "refundedCents" integer not null,
  "createdAt" timestamptz not null default now()
);

-- Deny-all RLS, same posture as every other payment-adjacent table in this schema (002's header) --
-- server-only access via the service-role client, never anon/authenticated.
alter table "ProcessedSquareRefund" enable row level security;

drop function if exists record_order_refund(uuid, integer, boolean);

create function record_order_refund(
  p_order_id uuid,
  p_refunded_cents integer,
  p_full_refund boolean,
  p_square_refund_id text
)
returns table (
  order_reference text,
  contact_name text,
  contact_email text,
  new_refunded_cents integer,
  new_status text,
  already_processed boolean
)
language plpgsql
as $$
declare
  v_reference text;
  v_contact_name text;
  v_contact_email text;
  v_refunded_cents integer;
  v_status text;
begin
  -- Atomic claim on the Square refund id itself, BEFORE touching MapleOrder at all -- a unique-
  -- violation here means some earlier call (any webhook event, any process) already recorded this
  -- exact refund, so this call must be a safe no-op regardless of which event triggered it.
  begin
    insert into "ProcessedSquareRefund" ("squareRefundId", "orderId", "refundedCents")
    values (p_square_refund_id, p_order_id, p_refunded_cents);
  exception when unique_violation then
    return query select null::text, null::text, null::text, null::integer, null::text, true;
    return;
  end;

  update "MapleOrder"
  set "refundedCents" = "refundedCents" + p_refunded_cents,
      status = case when p_full_refund then 'REFUNDED' else 'PARTIALLY_REFUNDED' end,
      "updatedAt" = now()
  where id = p_order_id
    and status in ('PAID', 'PARTIALLY_REFUNDED')
  returning "reference", "contactName", "contactEmail", "refundedCents", status
    into v_reference, v_contact_name, v_contact_email, v_refunded_cents, v_status;

  if not found then
    -- The ProcessedSquareRefund row above still commits even though this didn't match -- correctly
    -- so: this Square refund id has now genuinely been "seen", and Square will not send a
    -- meaningfully different amount for the same refund id later. The order itself was never
    -- PAID/PARTIALLY_REFUNDED (a state that shouldn't happen for a real Square refund, but this
    -- function stays defensive about it exactly like 021's original version did).
    return query select null::text, null::text, null::text, null::integer, null::text, false;
    return;
  end if;

  return query select v_reference, v_contact_name, v_contact_email, v_refunded_cents, v_status, false;
end;
$$;

revoke all on function record_order_refund(uuid, integer, boolean, text) from public;
revoke all on function record_order_refund(uuid, integer, boolean, text) from anon;
revoke all on function record_order_refund(uuid, integer, boolean, text) from authenticated;
grant execute on function record_order_refund(uuid, integer, boolean, text) to service_role;

alter function record_order_refund(uuid, integer, boolean, text) set search_path = public, pg_temp;

-- Rollback:
--   drop function if exists record_order_refund(uuid, integer, boolean, text);
--   drop table if exists "ProcessedSquareRefund";
--   -- then recreate the 3-parameter record_order_refund from 021_refund_tracking.sql if reverting fully.
