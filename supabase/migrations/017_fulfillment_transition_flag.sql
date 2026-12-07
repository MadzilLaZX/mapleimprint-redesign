-- Closes a real duplicate-notification race, found this round, in
-- transition_order_fulfillment_status() (014_order_fulfillment_status.sql): the function's return
-- shape gives callers NO way to tell a genuine new transition apart from an idempotent no-op
-- (both return success=true, error=null, new_status=<the target status>). The admin fulfillment
-- route (/api/admin/orders/[reference]/fulfillment) currently works around this by reading
-- fulfillmentStatus in a separate, UNLOCKED select before calling this function, then diffing
-- against the result -- but that read isn't inside this function's own `for update` row lock, so
-- two near-simultaneous requests for the same order (a staff double-click, a client retry after a
-- dropped connection) can both read the same "before" status and both conclude "this was a
-- genuine transition," sending the customer a duplicate shipment/delivery email even though the
-- database itself correctly only performed the transition once.
--
-- This migration adds two output columns:
--   - `transitioned boolean`, computed atomically inside the existing row lock -- true only on
--     the real state-changing path (the final `return query` before the function ends), false on
--     every early-return path (not found, not paid, unknown status, idempotent no-op, disallowed
--     transition, missing tracking number). The route can use this directly instead of its own
--     racy pre/post diff.
--   - `event_id uuid` -- the id of the row this call inserted into MapleOrderFulfillmentEvent
--     (null whenever transitioned=false, since nothing was inserted). REVISED from this
--     migration's first draft this round, before it was ever applied anywhere: `transitioned`
--     alone tells a caller "did I cause the real transition," but gives no SAFE way to then
--     dispatch a notification for it more than once, in a crash-recoverable way, across multiple
--     server instances -- the caller would still need to re-derive which row/event it means, and
--     any such re-derivation (e.g. "the most recent event for this order") is itself racy under
--     concurrency. Returning the event's own stable id lets a caller (or, more precisely, the
--     notification-outbox dispatch logic in fulfillmentNotificationOutbox.ts) claim and track
--     delivery against ONE unambiguous row — see 018_fulfillment_notification_outbox.sql, which
--     adds the claim/delivery columns that id is claimed against.
--
-- NOT APPLIED to any live database by this commit -- prepared for review/approval only, same
-- convention as every other migration file in this directory. Intended target for approval is the
-- staging project (`mapleimprint-staging`) only; Production access remains paused and must not be
-- touched. The application code that would consume `transitioned`/`event_id` (the admin
-- fulfillment route) deliberately has NOT been changed to depend on either yet -- doing so before
-- this migration is actually applied to the environment that route runs against would break a
-- currently-working feature the instant it deployed. See fulfillmentNotificationGuard.ts for the
-- interim, migration-free mitigation (a same-process lock) that ships this round instead, and
-- fulfillmentNotificationOutbox.ts for the durable dispatch logic built AGAINST this migration's
-- shape but not yet wired into any live route for the same reason.
--
-- Postgres can't change a function's RETURNS TABLE column list via CREATE OR REPLACE -- this
-- requires DROP + CREATE, which means grants are NOT preserved automatically (the same lesson
-- 013's header already documents for a parameter-list change; a return-type change carries the
-- identical risk) -- re-asserted explicitly below rather than assumed.

drop function if exists transition_order_fulfillment_status(uuid, text, text, text);

create function transition_order_fulfillment_status(
  p_order_id uuid,
  p_to_status text,
  p_shipping_carrier text default null,
  p_tracking_number text default null
)
returns table (
  success boolean,
  error text,
  new_status text,
  transitioned boolean,
  event_id uuid
)
language plpgsql
as $$
declare
  v_payment_status text;
  v_current text;
  v_is_pickup boolean;
  v_allowed boolean := false;
  v_event_id uuid;
begin
  select "status", "fulfillmentStatus",
         coalesce(("shippingAddress"->>'fulfillmentMethod') = 'pickup', false)
    into v_payment_status, v_current, v_is_pickup
  from "MapleOrder"
  where id = p_order_id
  for update;

  if not found then
    return query select false, 'Order not found'::text, null::text, false, null::uuid;
    return;
  end if;

  if v_payment_status != 'PAID' then
    return query select false, 'Order is not paid -- fulfillment cannot start or change'::text, v_current, false, null::uuid;
    return;
  end if;

  if p_to_status not in ('AWAITING_PRODUCTION', 'IN_PRODUCTION', 'READY_FOR_PICKUP', 'SHIPPED', 'COMPLETED') then
    return query select false, format('Unknown fulfillment status: %s', p_to_status), v_current, false, null::uuid;
    return;
  end if;

  -- Idempotent no-op: a duplicate click/request for the exact status it's already at succeeds
  -- harmlessly rather than erroring or writing a second identical audit row. transitioned=false is
  -- the one new piece of information this migration adds: the caller can now tell this apart from
  -- the real state-changing path below without racing its own pre-fetched snapshot. event_id is
  -- null here -- there is no new event to notify about, by definition.
  if v_current = p_to_status then
    return query select true, null::text, v_current, false, null::uuid;
    return;
  end if;

  v_allowed := case
    when v_current is null and p_to_status = 'AWAITING_PRODUCTION' then true
    when v_current = 'AWAITING_PRODUCTION' and p_to_status = 'IN_PRODUCTION' then true
    when v_current = 'IN_PRODUCTION' and p_to_status = 'READY_FOR_PICKUP' and v_is_pickup then true
    when v_current = 'IN_PRODUCTION' and p_to_status = 'SHIPPED' and not v_is_pickup then true
    when v_current = 'READY_FOR_PICKUP' and p_to_status = 'COMPLETED' then true
    when v_current = 'SHIPPED' and p_to_status = 'COMPLETED' then true
    else false
  end;

  if not v_allowed then
    return query select false, format('Cannot move from %s to %s for this order''s fulfillment method', coalesce(v_current, '(none)'), p_to_status), v_current, false, null::uuid;
    return;
  end if;

  if p_to_status = 'SHIPPED' and (p_tracking_number is null or length(trim(p_tracking_number)) = 0) then
    return query select false, 'A tracking number is required to mark an order shipped'::text, v_current, false, null::uuid;
    return;
  end if;

  update "MapleOrder"
  set "fulfillmentStatus" = p_to_status,
      "fulfillmentStatusUpdatedAt" = now(),
      "shippingCarrier" = coalesce(p_shipping_carrier, "shippingCarrier"),
      "trackingNumber" = coalesce(p_tracking_number, "trackingNumber"),
      "updatedAt" = now()
  where id = p_order_id;

  insert into "MapleOrderFulfillmentEvent" ("orderId", "fromStatus", "toStatus", "shippingCarrier", "trackingNumber")
  values (p_order_id, v_current, p_to_status, p_shipping_carrier, p_tracking_number)
  returning id into v_event_id;

  return query select true, null::text, p_to_status, true, v_event_id;
end;
$$;

revoke all on function transition_order_fulfillment_status(uuid, text, text, text) from public;
revoke all on function transition_order_fulfillment_status(uuid, text, text, text) from anon;
revoke all on function transition_order_fulfillment_status(uuid, text, text, text) from authenticated;
grant execute on function transition_order_fulfillment_status(uuid, text, text, text) to service_role;

-- Once applied and verified in staging, the follow-up application change has two parts:
--   1. In src/app/api/admin/orders/[reference]/fulfillment/route.ts, replace the
--      `statusBefore !== result.new_status` diff with `result.transitioned` directly -- the
--      pre-fetch of order.fulfillmentStatus can be simplified to no longer need that field
--      (contact fields are still needed for the email itself).
--   2. Wire in fulfillmentNotificationOutbox.ts's claim/dispatch functions, keyed on
--      `result.event_id`, in place of the route's current direct `sendEmail(...)` calls -- see
--      018_fulfillment_notification_outbox.sql and that module's own header for why `transitioned`
--      alone (this migration, on its own) is NOT sufficient for durable notification delivery: it
--      correctly prevents a double-send under concurrent requests, but gives no durable, claimable,
--      retryable record of whether the ONE legitimate send attempt actually succeeded.
-- fulfillmentNotificationGuard.ts's same-process lock can stay layered on top regardless of either
-- -- it's a cheap, harmless nicety (collapsing genuinely-concurrent requests into one attempt
-- before they'd otherwise both reach the claim), not load-bearing once the outbox is live.

-- Rollback: `drop function transition_order_fulfillment_status(uuid, text, text, text);` followed
-- by re-running 014_order_fulfillment_status.sql's original 4-column CREATE FUNCTION block. Safe
-- at any time before the application code is updated to read `transitioned`/`event_id` (per this
-- file's own header, that change is deliberately not made yet) -- the one real call site
-- (the admin fulfillment route) destructures named fields (success/error/new_status) from the
-- RPC result, not positional ones, so it already tolerates this migration's two added columns
-- without modification; rolling back removes them just as cleanly. No data loss on rollback: this
-- migration touches no table data, only the function definition.
