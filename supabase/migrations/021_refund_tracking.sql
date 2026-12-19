-- Records refunds Square tells us about -- PASSIVE bookkeeping only. This migration does NOT give
-- the app any ability to ISSUE a refund (no Square refunds.create() call exists anywhere in this
-- codebase, and this migration adds none) -- it only lets the app correctly REFLECT a refund that
-- already happened via Square's own dashboard/API, which is a real gap: before this, a staff
-- member refunding a customer through Square directly would leave that order showing "PAID"
-- forever in our own database, our owner-paid-order Sheet, and (if a customer-facing order-status
-- page is ever built) the customer's own view -- with no record a refund occurred at all.
--
-- Found during this round's Square payments audit: grepped the entire src/ tree for
-- "refund"/"REFUND" and found zero application code referencing Square refunds in any way -- not
-- a webhook handler, not a status value, not a notification. The client's requirement to audit
-- "refunds...fix safe defects" surfaced this as a genuine missing piece, not a previously-known gap
-- being re-described.

alter table "MapleOrder"
  drop constraint "MapleOrder_status_check";

alter table "MapleOrder"
  add constraint "MapleOrder_status_check"
  check (status in ('PENDING_PAYMENT', 'PAID', 'PAYMENT_FAILED', 'CANCELLED', 'PARTIALLY_REFUNDED', 'REFUNDED'));

-- Cumulative total refunded so far, in cents -- additive across however many separate Square
-- refund events arrive for the same order (Square supports multiple partial refunds against one
-- payment). Never decremented; a refund is never "undone" at the database level even if Square
-- itself ever reversed one (that would arrive as its own distinct event with its own id).
alter table "MapleOrder" add column "refundedCents" integer not null default 0;
alter table "MapleOrder" add constraint "MapleOrder_refundedCents_non_negative" check ("refundedCents" >= 0);

-- Mirrors mark_order_paid_and_sync_attempt's shape and safety reasoning (007/012/013/014's
-- headers): a single atomic UPDATE, SECURITY INVOKER (default), callable only by service_role.
-- Idempotency for a given Square refund event is NOT this function's job -- it's already handled
-- one layer up, by the webhook route's existing ProcessedWebhookEvent unique-constraint-on-
-- squareEventId insert (square/route.ts), which guarantees this function body runs at most once
-- per distinct Square refund id/event delivery before this is ever called. This function just
-- needs to be a single atomic statement so two DIFFERENT refund events for the same order (a real,
-- valid case -- partial refund now, another partial refund later) can never race each other's
-- read-modify-write of refundedCents.
create function record_order_refund(
  p_order_id uuid,
  p_refunded_cents integer,
  p_full_refund boolean
)
returns table (
  order_reference text,
  contact_name text,
  contact_email text,
  new_refunded_cents integer,
  new_status text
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
  update "MapleOrder"
  set "refundedCents" = "refundedCents" + p_refunded_cents,
      status = case when p_full_refund then 'REFUNDED' else 'PARTIALLY_REFUNDED' end,
      "updatedAt" = now()
  where id = p_order_id
    and status in ('PAID', 'PARTIALLY_REFUNDED')
  returning "reference", "contactName", "contactEmail", "refundedCents", status
    into v_reference, v_contact_name, v_contact_email, v_refunded_cents, v_status;

  if not found then
    return query select null::text, null::text, null::text, null::integer, null::text;
    return;
  end if;

  return query select v_reference, v_contact_name, v_contact_email, v_refunded_cents, v_status;
end;
$$;

revoke all on function record_order_refund(uuid, integer, boolean) from public;
revoke all on function record_order_refund(uuid, integer, boolean) from anon;
revoke all on function record_order_refund(uuid, integer, boolean) from authenticated;
grant execute on function record_order_refund(uuid, integer, boolean) to service_role;

alter function record_order_refund(uuid, integer, boolean) set search_path = public, pg_temp;

-- Rollback:
--   alter table "MapleOrder" drop constraint "MapleOrder_refundedCents_non_negative";
--   alter table "MapleOrder" drop column "refundedCents";
--   alter table "MapleOrder" drop constraint "MapleOrder_status_check";
--   alter table "MapleOrder" add constraint "MapleOrder_status_check"
--     check (status in ('PENDING_PAYMENT', 'PAID', 'PAYMENT_FAILED', 'CANCELLED'));
--   drop function if exists record_order_refund(uuid, integer, boolean);
