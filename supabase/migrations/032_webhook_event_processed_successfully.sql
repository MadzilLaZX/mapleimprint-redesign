-- Closes a real structural gap the Round 7 refund investigation surfaced: the webhook route's
-- idempotency check (insert into ProcessedWebhookEvent, keyed on Square's event_id) currently
-- treats ANY unique-constraint hit as "already handled, acknowledge and stop" -- including an
-- event that was received before but whose business logic (markOrderPaidAndNotify /
-- recordRefundAndNotify) actually FAILED that first time. That is precisely what happened with
-- the ProcessedSquareRefund permission error 030/031 fix: the event row was inserted, the refund
-- was never actually recorded, and the route still answered Square with 200 -- so Square has no
-- reason to ever redeliver that event again. This column lets the route tell those two cases
-- apart and deliberately allow a retry in the second case, per the owner's explicit instruction:
-- "Ensure retryable failures trigger appropriate webhook retries without introducing duplicate
-- processing." (Duplicate processing is still prevented -- by the unrelated, already-existing
-- atomic claim in record_order_refund()/mark_order_paid_and_sync_attempt(), keyed on
-- squareRefundId/squareOrderId, not by this flag. This flag only governs the OUTER dedup that
-- decides whether route.ts even attempts reprocessing.)
--
-- Backfill semantics: every row already in this table today really did finish successfully --
-- that's consistent with every verification this round (the one known counter-example, the
-- 2027-01-01T22:30:54Z refund, never made it past the webhook route's early insert because the
-- insert itself isn't what failed -- the RPC call after it failed, and that happened on every one
-- of the 5 delivery attempts logged for that event, all already accounted for in
-- docs/ROUND-7-PAYMENT-READINESS.md §21). So existing rows backfill to true; only rows inserted
-- from this migration forward default to false until route.ts explicitly marks them true after
-- genuinely completing.

alter table "ProcessedWebhookEvent" add column "processedSuccessfully" boolean not null default true;
alter table "ProcessedWebhookEvent" alter column "processedSuccessfully" set default false;

-- Rollback:
--   alter table "ProcessedWebhookEvent" drop column "processedSuccessfully";
-- Safe at any time -- route.ts's retry-safety check (see the accompanying code change) must be
-- rolled back first, or it will error looking up a column that no longer exists.
