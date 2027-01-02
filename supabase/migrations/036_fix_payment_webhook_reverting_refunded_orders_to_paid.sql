-- REAL DEFECT FOUND 2027-01-02 during the owner's live Round 7 Sandbox refund validation (order
-- MO-A8ZQ5SRW): mark_order_paid_and_sync_attempt()'s idempotency guard was `status != 'PAID'`,
-- intended only to stop a duplicate payment.created/payment.updated delivery from re-sending the
-- "order confirmed" email. But Square legitimately re-sends payment.updated whenever the Payment
-- object changes for ANY reason -- including when a refund is applied against it, which does NOT
-- change the payment's own top-level status away from COMPLETED. Confirmed live: a payment.updated
-- event arrived at 02:59:12.848 (webhook event id 23dba6f7-...), 0.4s after the refund's own
-- refund.updated event had already correctly set the order to PARTIALLY_REFUNDED -- and because
-- 'PARTIALLY_REFUNDED' != 'PAID', the guard let the UPDATE through again, silently reverting the
-- order's status back to 'PAID' and resetting fulfillmentStatus back to 'AWAITING_PRODUCTION',
-- discarding real refund/fulfillment progress. refundedCents itself (tracked only by
-- record_order_refund, a separate function) was untouched, leaving the order in the inconsistent
-- state status='PAID' with refundedCents=500 > 0 that this investigation found.
--
-- Fix: only treat the order as "not yet paid" (i.e. still worth writing) when its status hasn't
-- progressed past PAID at all -- once it's PARTIALLY_REFUNDED or REFUNDED, a late/redelivered
-- payment.updated must never be allowed to regress it.
create or replace function public.mark_order_paid_and_sync_attempt(
  p_order_id uuid,
  p_square_order_id text,
  p_square_payment_id text,
  p_raw_response jsonb default null,
  p_idempotency_key text default null
)
returns table(newly_paid boolean, order_reference text, contact_name text, contact_email text, total_cents integer, already_emailed boolean)
language plpgsql
set search_path = 'public', 'pg_temp'
as $$
declare
  v_reference text;
  v_contact_name text;
  v_contact_email text;
  v_total_cents integer;
  v_email_sent_at timestamptz;
begin
  update "MapleOrder"
  set status = 'PAID',
      "squareOrderId" = p_square_order_id,
      "squarePaymentId" = p_square_payment_id,
      "fulfillmentStatus" = 'AWAITING_PRODUCTION',
      "fulfillmentStatusUpdatedAt" = now(),
      "updatedAt" = now()
  where id = p_order_id
    and status not in ('PAID', 'PARTIALLY_REFUNDED', 'REFUNDED')
  returning "reference", "contactName", "contactEmail", "totalCents", "emailSentAt"
    into v_reference, v_contact_name, v_contact_email, v_total_cents, v_email_sent_at;

  if not found then
    return query select false, null::text, null::text, null::text, null::integer, null::boolean;
    return;
  end if;

  if p_idempotency_key is not null then
    update "PaymentAttempt"
    set status = 'SUCCEEDED',
        "squarePaymentId" = p_square_payment_id,
        "rawResponse" = coalesce(p_raw_response, "rawResponse"),
        "failureReason" = null
    where "orderId" = p_order_id
      and "idempotencyKey" = p_idempotency_key;
  else
    update "PaymentAttempt"
    set status = 'SUCCEEDED',
        "squarePaymentId" = p_square_payment_id,
        "rawResponse" = coalesce(p_raw_response, "rawResponse"),
        "failureReason" = null
    where "orderId" = p_order_id
      and status = 'CREATED';
  end if;

  return query select true, v_reference, v_contact_name, v_contact_email, v_total_cents, (v_email_sent_at is not null);
end;
$$;
