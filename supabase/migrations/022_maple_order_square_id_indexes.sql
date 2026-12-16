-- Found during this round's database-consistency review: the Square webhook handler
-- (src/app/api/webhooks/square/route.ts) looks up "MapleOrder" by "squareOrderId" on every
-- payment.created/payment.updated delivery, and (as of this round's refund-tracking addition) by
-- "squarePaymentId" on every refund.created/refund.updated delivery -- neither column had an
-- index, so both webhook paths were a full sequential scan over the whole MapleOrder table. Not
-- a correctness bug and not yet a real latency problem at current order volume, but it only gets
-- worse as the table grows and every Square webhook delivery pays the cost -- a safe, purely
-- additive fix with zero behavior change.

create index if not exists "MapleOrder_squareOrderId_idx" on "MapleOrder" ("squareOrderId");
create index if not exists "MapleOrder_squarePaymentId_idx" on "MapleOrder" ("squarePaymentId");

-- Rollback:
--   drop index if exists "MapleOrder_squareOrderId_idx";
--   drop index if exists "MapleOrder_squarePaymentId_idx";
