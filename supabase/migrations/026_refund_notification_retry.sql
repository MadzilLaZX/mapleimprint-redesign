-- Fixes a real gap in 023's own fix, found this round by stress-testing the exact question this
-- round's directive asked: "An atomic claim must not permanently suppress a refund event if
-- processing fails afterward."
--
-- 023's claim-on-squareRefundId correctly prevents double-APPLYING a refund amount. But it also
-- had a side effect nobody intended: if the owner notification email (sent by the application
-- layer, AFTER record_order_refund's own transaction has already committed the claim + the
-- MapleOrder update) fails -- a Resend outage, a bad OWNER_NOTIFICATION_EMAIL, anything -- there
-- was NO way to ever retry it. The financial state (refundedCents/status) is correct and safe
-- either way (that part committed atomically and is never re-applied), but the OWNER would simply
-- never be told, forever, even though Square often delivers a second real event for the same
-- refund (refund.created then refund.updated) that could have been used as a free retry
-- opportunity -- 023's claim swallowed that second event as "already_processed" with no
-- distinction between "already recorded AND already notified" and "already recorded but the
-- notification never actually succeeded."
--
-- Fix: track notifiedAt separately from the claim itself. A second (or third...) delivery for an
-- already-claimed refund id now re-reads the CURRENT MapleOrder state (never re-applies the
-- amount -- that would be the exact bug 023 fixed) and returns it again for a retry, UNLESS
-- notifiedAt is already set, in which case it's correctly still a no-op.
--
-- Also tracks "applied" explicitly (not inferred from MapleOrder's current state) -- caught by
-- this file's own pglite test before this ever shipped: the first call for an order that was
-- never PAID correctly returns 'order_not_eligible' (the UPDATE matches nothing), but a SECOND
-- call for that same (never-applied) refund id hit the unique_violation branch and, without an
-- explicit "applied" flag, had no way to tell "claimed and successfully applied, just not yet
-- notified" apart from "claimed but never applied at all" -- it was reading MapleOrder's CURRENT
-- state regardless and incorrectly reporting retry_notification with that order's unrelated data,
-- even though no refund was ever actually recorded against it.

alter table "ProcessedSquareRefund" add column "notifiedAt" timestamptz null;
alter table "ProcessedSquareRefund" add column "applied" boolean not null default false;

drop function if exists record_order_refund(uuid, integer, boolean, text);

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
  -- 'applied'            -- fresh claim; just applied the amount to MapleOrder. Notify, then call
  --                          mark_square_refund_notified() once the notification succeeds.
  -- 'retry_notification' -- already claimed+applied by an earlier call, but notifiedAt is still
  --                          null -- notify again using this row's CURRENT (not re-applied) order
  --                          state, then mark notified on success. Never touches refundedCents.
  -- 'already_notified'   -- already claimed, applied, AND successfully notified. True no-op.
  -- 'order_not_eligible' -- the order was never PAID/PARTIALLY_REFUNDED (defensive case, same as
  --                          023's original "not found" branch) -- the refund id is still recorded
  --                          so a later delivery of the exact same refund doesn't re-attempt the
  --                          (already known to be invalid) UPDATE, but there is nothing to notify.
  outcome text
)
language plpgsql
as $$
declare
  v_reference text;
  v_contact_name text;
  v_contact_email text;
  v_refunded_cents integer;
  v_status text;
  v_existing_order_id uuid;
  v_existing_applied boolean;
  v_existing_notified_at timestamptz;
begin
  begin
    insert into "ProcessedSquareRefund" ("squareRefundId", "orderId", "refundedCents")
    values (p_square_refund_id, p_order_id, p_refunded_cents);
  exception when unique_violation then
    -- Not a fresh claim -- find out whether this refund id was ever actually APPLIED to an order
    -- (as opposed to claimed by a call whose order turned out to be order_not_eligible), and if
    -- so, whether the notification half of the job ever finished.
    select "orderId", "applied", "notifiedAt" into v_existing_order_id, v_existing_applied, v_existing_notified_at
    from "ProcessedSquareRefund" where "squareRefundId" = p_square_refund_id;

    if not v_existing_applied then
      -- The earlier call(s) for this refund id never matched an eligible order -- nothing was
      -- ever recorded, so there is nothing to retry notifying. Re-reading MapleOrder's CURRENT
      -- state here would be wrong: that order might by now be in some unrelated state that has
      -- nothing to do with this refund id at all.
      return query select null::text, null::text, null::text, null::integer, null::text, 'order_not_eligible'::text;
      return;
    end if;

    if v_existing_notified_at is not null then
      return query select null::text, null::text, null::text, null::integer, null::text, 'already_notified'::text;
      return;
    end if;

    -- Re-read CURRENT state -- never re-run the UPDATE, never re-add p_refunded_cents. The amount
    -- was already applied by whichever earlier call won the claim; this call only needs enough
    -- information to retry the NOTIFICATION.
    select "reference", "contactName", "contactEmail", "refundedCents", status
      into v_reference, v_contact_name, v_contact_email, v_refunded_cents, v_status
      from "MapleOrder" where id = v_existing_order_id;

    return query select v_reference, v_contact_name, v_contact_email, v_refunded_cents, v_status, 'retry_notification'::text;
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
    return query select null::text, null::text, null::text, null::integer, null::text, 'order_not_eligible'::text;
    return;
  end if;

  update "ProcessedSquareRefund" set "applied" = true where "squareRefundId" = p_square_refund_id;

  return query select v_reference, v_contact_name, v_contact_email, v_refunded_cents, v_status, 'applied'::text;
end;
$$;

revoke all on function record_order_refund(uuid, integer, boolean, text) from public;
revoke all on function record_order_refund(uuid, integer, boolean, text) from anon;
revoke all on function record_order_refund(uuid, integer, boolean, text) from authenticated;
grant execute on function record_order_refund(uuid, integer, boolean, text) to service_role;

alter function record_order_refund(uuid, integer, boolean, text) set search_path = public, pg_temp;

-- Marks the notification half of the job done -- called only after a real send succeeds (or there
-- was nothing to send, e.g. no OWNER_NOTIFICATION_EMAIL configured), mirroring exactly how
-- MapleOrder.emailSentAt is only ever set on a CONFIRMED send (fulfillOrder.ts). A failed send must
-- leave this null so the NEXT real Square event for this refund (if one ever arrives) gets to
-- retry -- and if none ever arrives, that's the same honestly-disclosed limit this codebase
-- already has for the PAID-order path (no durable retry exists there either).
create function mark_square_refund_notified(p_square_refund_id text)
returns void
language sql
as $$
  update "ProcessedSquareRefund" set "notifiedAt" = now() where "squareRefundId" = p_square_refund_id;
$$;

revoke all on function mark_square_refund_notified(text) from public;
revoke all on function mark_square_refund_notified(text) from anon;
revoke all on function mark_square_refund_notified(text) from authenticated;
grant execute on function mark_square_refund_notified(text) to service_role;

alter function mark_square_refund_notified(text) set search_path = public, pg_temp;

-- Rollback:
--   drop function if exists mark_square_refund_notified(text);
--   drop function if exists record_order_refund(uuid, integer, boolean, text);
--   alter table "ProcessedSquareRefund" drop column "applied";
--   alter table "ProcessedSquareRefund" drop column "notifiedAt";
--   -- then recreate 023's version of record_order_refund if reverting fully.
