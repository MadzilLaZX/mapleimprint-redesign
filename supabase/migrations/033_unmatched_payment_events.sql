-- Closes a real gap the Round 7 historical investigation surfaced: a completed Square payment
-- webhook with no resolvable local MapleOrder (by squareOrderId) was previously only
-- console.log'd -- nothing persisted it, so it was discoverable only by manual SQL investigation,
-- never automatically flagged, and Square was never given a reason to retry (the route still
-- answers 200, since there's no failed write to react to -- see route.ts's own comment on this
-- branch). This table gives both the webhook route and the new payment-reconciliation sweep
-- (src/lib/checkout/paymentReconciliation.ts) a durable, investigable record instead.
--
-- Keyed on squarePaymentId, not eventId -- this tracks a PAYMENT's match status, not a delivery.
-- A webhook redelivery or a later reconciliation sweep re-checking the same payment upserts onto
-- the same row (bumping lastCheckedAt/checkCount) rather than creating duplicates.
--
-- status transitions, all performed by application code (never by this migration):
--   'unresolved'         -- no matching MapleOrder found as of lastCheckedAt.
--   'recovered'          -- reconciliation sweep later found a matching order and recorded the
--                           payment via the existing idempotent markOrderPaidAndNotify path.
--   'flagged_for_review' -- a matching order was found but in an inconsistent state (e.g. already
--                           PAID under a DIFFERENT squarePaymentId) -- never auto-resolved, since
--                           that would risk silently overwriting a real payment record.
create table "UnmatchedPaymentEvent" (
  id uuid primary key default gen_random_uuid(),
  "squarePaymentId" text not null,
  "squareOrderId" text,
  "paymentStatus" text not null,
  "amountCents" integer,
  source text not null default 'webhook', -- 'webhook' | 'reconciliation_sweep'
  "firstSeenAt" timestamptz not null default now(),
  "lastCheckedAt" timestamptz not null default now(),
  "checkCount" integer not null default 1,
  status text not null default 'unresolved',
  "resolvedMapleOrderId" uuid references "MapleOrder"(id),
  "resolvedAt" timestamptz,
  "resolutionNote" text,
  "rawPayload" jsonb,
  constraint "UnmatchedPaymentEvent_squarePaymentId_key" unique ("squarePaymentId"),
  constraint "UnmatchedPaymentEvent_source_check" check (source in ('webhook', 'reconciliation_sweep')),
  constraint "UnmatchedPaymentEvent_status_check" check (status in ('unresolved', 'recovered', 'flagged_for_review'))
);

create index "UnmatchedPaymentEvent_status_idx" on "UnmatchedPaymentEvent" (status);

alter table "UnmatchedPaymentEvent" enable row level security;
-- No policy added, matching every other payment-adjacent table in this project (see
-- docs/technical-release-certificate.md row 58: RLS-enabled-no-policy is the correct
-- deny-all-by-default design here, not a gap) -- only service_role (granted explicit table
-- privileges below, which bypasses RLS per its BYPASSRLS attribute) ever touches this table.
grant select, insert, update on "UnmatchedPaymentEvent" to service_role;

-- Rollback:
--   drop table "UnmatchedPaymentEvent";
-- Safe at any time -- route.ts's and paymentReconciliation.ts's writes to this table must be
-- rolled back first, or they will error looking up a table that no longer exists.
