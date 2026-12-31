-- Closes the one residual double-charge window identified but deliberately deferred in
-- docs/payment-idempotency-design.md ("What this does NOT fully close"): a retry that fires
-- before the FIRST attempt for the same checkoutAttemptId has persisted its squareOrderId onto
-- MapleOrder. In that narrow window, decideCheckoutAttemptAction() returns
-- REUSE_ORDER_NEW_SQUARE_ORDER for BOTH requests -- each would independently call
-- square.orders.create(), producing two SEPARATE Square Orders for the same logical checkout
-- attempt, each payable independently. Migrations 012/013 already closed the adjacent case (two
-- requests racing a payment against the SAME, already-created squareOrderId -- Square itself
-- rejects the loser there, confirmed live). This migration closes the remaining case: before
-- creating a NEW Square Order, a request must atomically claim that right first.
--
-- Realistic trigger: NOT a double-click (the Pay button disables itself via `submitting` state,
-- and handleCardPay() re-checks it) -- it's a dropped/timed-out connection on the CLIENT side
-- while the SERVER continues processing the original request to completion. The client resets
-- `submitting` to false and the customer retries with a fresh card token but the SAME
-- checkoutAttemptId, exactly the scenario this whole attempt-id model exists to protect.

alter table "MapleOrder"
  add column if not exists "squareOrderCreationClaimedAt" timestamptz null;

-- Returns the CURRENT state either way (claimed or not) so the caller can always decide what to
-- do next without a second round-trip: proceed to create a Square Order (claimed), short-circuit
-- as already paid, reuse a squareOrderId a concurrent winner already set, or (claim contested,
-- not stale) tell the customer to wait a moment and retry -- never silently race forward.
create function claim_square_order_creation(
  p_order_id uuid,
  p_stale_after_seconds integer default 30
)
returns table (
  claimed boolean,
  current_status text,
  current_square_order_id text,
  order_reference text
)
language plpgsql
as $$
declare
  v_status text;
  v_square_order_id text;
  v_reference text;
begin
  update "MapleOrder"
  set "squareOrderCreationClaimedAt" = now()
  where id = p_order_id
    and "squareOrderId" is null
    and status not in ('PAID', 'CANCELLED')
    and ("squareOrderCreationClaimedAt" is null
         or "squareOrderCreationClaimedAt" < now() - (p_stale_after_seconds || ' seconds')::interval)
  returning status, "squareOrderId", reference
    into v_status, v_square_order_id, v_reference;

  if found then
    return query select true, v_status, v_square_order_id, v_reference;
    return;
  end if;

  -- Claim lost (or nothing to claim) -- re-read current state so the caller sees exactly why:
  -- already PAID, a concurrent winner's squareOrderId already landed, or a live (not stale) claim
  -- is still in flight. Order not existing at all (bad p_order_id) returns all-null, same as
  -- claimed=false with no further signal -- the route never calls this with an unknown id.
  select status, "squareOrderId", reference
    into v_status, v_square_order_id, v_reference
  from "MapleOrder"
  where id = p_order_id;

  return query select false, v_status, v_square_order_id, v_reference;
end;
$$;

-- Same posture as every other payment-critical function here (009, 013): never callable by
-- anon/authenticated, only the server's service-role client.
revoke all on function claim_square_order_creation(uuid, integer) from public;
revoke all on function claim_square_order_creation(uuid, integer) from anon;
revoke all on function claim_square_order_creation(uuid, integer) from authenticated;
grant execute on function claim_square_order_creation(uuid, integer) to service_role;

-- Rollback: `drop function if exists claim_square_order_creation(uuid, integer); alter table
-- "MapleOrder" drop column if exists "squareOrderCreationClaimedAt";` -- additive-only; no
-- existing column altered. Do not roll this back while the application code still calls
-- claim_square_order_creation() before creating a Square Order (per this file's own header) --
-- doing so reopens the double-Square-Order race window this migration exists to close; confirm
-- the call site has been reverted first if rollback is ever genuinely needed.
