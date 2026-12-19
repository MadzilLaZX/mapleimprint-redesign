-- Durable notification outbox for shipment/delivery emails -- built on top of
-- MapleOrderFulfillmentEvent (014_order_fulfillment_status.sql), not a new table, because that
-- table already has exactly the property an outbox needs: ONE row per genuine fulfillment
-- transition, inserted inside the RPC's own row lock, never duplicated for an idempotent repeat
-- (confirmed by 017's `transitioned`/`event_id` columns, which are null/false on every repeat
-- path). Each row's own `id` is already a stable, unique identifier for "the logical event that
-- might need a customer notification" -- this migration adds only what's needed to claim,
-- dispatch, and durably record that notification against it.
--
-- Why 017's `transitioned` flag is NOT enough on its own (the real gap this migration closes):
-- `transitioned=true` tells a caller "my request was the one that caused the real transition,"
-- which correctly prevents a CONCURRENT duplicate request from also sending a notification. But
-- it is a one-time, in-memory signal -- if the caller's process crashes, times out, or the
-- Resend API call itself fails AFTER that one moment, there is no durable record that a
-- notification is still owed, and no way for ANY later request (a retry, a different instance, a
-- manual "resend" action) to know to try again -- the RPC will correctly report
-- `transitioned=false` on every subsequent call for that order+status (it's genuinely not a new
-- transition), so a naive "only notify when transitioned=true" design loses the notification
-- forever if that one send attempt fails. This migration's `notifiedAt`/claim columns are what
-- make the notification itself -- not just the transition -- durable and retryable.
--
-- NOT APPLIED to any live database by this commit -- same convention as every other migration
-- file in this directory, prepared for staging review/approval only. The application code that
-- would use these columns (fulfillmentNotificationOutbox.ts) is fully implemented and unit-tested
-- against a fake client this round, but deliberately NOT wired into the live fulfillment route --
-- doing so before this migration (and 017) are actually applied to staging would reference
-- columns that don't exist yet and break a currently-working route the instant it deployed.

alter table "MapleOrderFulfillmentEvent"
  add column if not exists "notifiedAt" timestamptz null,
  add column if not exists "notificationClaimedAt" timestamptz null,
  add column if not exists "notificationClaimToken" text null,
  add column if not exists "notificationAttempts" integer not null default 0;

-- Partial index -- only unsent events are ever scanned by a claim attempt or a future retry
-- sweep; a fully-notified history (the overwhelming majority of rows over time) never needs to be
-- touched by that query path again.
create index if not exists "MapleOrderFulfillmentEvent_unnotified_idx"
  on "MapleOrderFulfillmentEvent" ("orderId")
  where "notifiedAt" is null;

-- No new function, no new grants -- the claim/release/markSent operations
-- (fulfillmentNotificationOutbox.ts) are plain conditional UPDATE...RETURNING statements via the
-- existing service-role Supabase client, the same pattern SupabaseChitChatsQuoteStore already
-- uses for its own compare-and-swap claims (chitChatsQuoteStore.ts) -- RLS on this table is
-- already deny-all/service-role-only (014's own comment), so no policy change is needed either.

-- Rollback: `alter table "MapleOrderFulfillmentEvent" drop column if exists "notifiedAt", drop
-- column if exists "notificationClaimedAt", drop column if exists "notificationClaimToken", drop
-- column if exists "notificationAttempts";` then `drop index if exists
-- "MapleOrderFulfillmentEvent_unnotified_idx";`. Safe at any time while
-- fulfillmentNotificationOutbox.ts remains unwired (per this file's header, it is this round) --
-- no application code reads these columns yet, so there is nothing to break. No data loss: the
-- append-only audit rows themselves (fromStatus/toStatus/changedAt etc.) are untouched either way.
