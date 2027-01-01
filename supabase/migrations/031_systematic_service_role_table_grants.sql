-- Round 7 systematic follow-up to 030. That migration fixed the two tables a live Sandbox test
-- had already proven broken (ProcessedSquareRefund, RateLimitBucket: "permission denied", 42501).
-- The owner asked for the same audit done systematically across every payment/refund/webhook/
-- checkout/rate-limiting table, rather than waiting to hit each remaining instance one at a time.
--
-- Scope: every table created by a payment/refund/webhook/checkout/rate-limiting migration --
-- MapleOrder, MapleOrderLine, PaymentAttempt, ProcessedWebhookEvent (002), ChitChatsShippingQuote
-- (010), MapleOrderFulfillmentEvent (014), MapleOrderShippingQuote (015). (ProcessedSquareRefund
-- and RateLimitBucket already covered by 030 -- not repeated here. QuoteRequest/QuoteRequestLine
-- (003), Asset (004) and FormSubmissionIdempotency (025) are out of scope: those serve the quote
-- wizard and contact/appointment forms, not payment/refund/webhook/checkout/rate-limiting.)
--
-- None of 002/010/014/015 ever granted explicit table-level privileges to service_role either --
-- the same gap pattern as 023/024, just not yet proven to fail live. MapleOrder/MapleOrderLine/
-- PaymentAttempt/ProcessedWebhookEvent (002) are confirmed working today, so some mechanism
-- (almost certainly a role-level default-privileges rule from this project's early setup) is
-- currently covering them -- but relying on an unverified implicit default, that already silently
-- stopped covering two later tables, is exactly the fragility being fixed here. These grants are
-- purely additive and idempotent (granting an already-held privilege is a no-op), so applying them
-- explicitly is safe regardless of whether a default already covers a given table, and removes the
-- dependency on that default ever existing in Production's own, separate Supabase project.
--
-- Each grant below is scoped to the exact verbs that table's own code (application REST calls or
-- the SQL inside this schema's RPC functions) actually uses -- checked against source, not assumed:
--   MapleOrder: select/insert/update/delete (src/app/api/checkout/pay/route.ts deletes a
--     newly-inserted order row on a same-request rollback after a payment failure)
--   MapleOrderLine: select/insert only -- no code path updates or deletes a line row
--   PaymentAttempt: select/insert/update -- no production code path deletes a payment-attempt row
--     (only this repo's own integration-test cleanup does; that's test-harness housekeeping, not
--     something Production's least-privilege grant needs to support)
--   ProcessedWebhookEvent: select/insert/update -- select and update are newly required by the
--     accompanying retry-safety fix in route.ts (032_webhook_event_processed_successfully.sql),
--     which needs to distinguish "delivery already fully succeeded" from "delivery was seen before
--     but failed, safe and necessary to retry" instead of treating every redelivery as a duplicate
--   ChitChatsShippingQuote: select/insert/update/delete -- chitChatsQuoteStore.ts runs a genuine
--     production cleanup sweep that deletes expired, never-purchased quote rows
--   MapleOrderFulfillmentEvent: select/insert/update -- insert happens inside
--     transition_order_fulfillment_status() (014), not a direct REST call, so it was easy to miss;
--     this table has never yet been exercised against staging this round, so this is a proactive
--     fix for a latent risk of the same kind, not (yet) a confirmed live failure
--   MapleOrderShippingQuote: select/insert/update -- no code path deletes a shipping-quote row
--
-- RateLimitBucket (024) is deliberately NOT touched here, despite 030 granting it select in
-- addition to insert/update. That looked like an over-grant worth tightening -- it is not:
-- check_rate_limit()'s upsert is `insert ... on conflict (...) do update set count = count + 1
-- returning count`, and Postgres genuinely requires SELECT privilege on the target table for an
-- ON CONFLICT DO UPDATE whose SET/RETURNING clause reads the table's own existing column value,
-- not just INSERT+UPDATE. Verified directly this round: revoking select here (an earlier draft of
-- this migration tried exactly that) breaks check_rate_limit with a genuine permission error on
-- its own insert statement. 030's grant for this table was already correct as written.

grant select, insert, update, delete on public."MapleOrder" to service_role;
grant select, insert on public."MapleOrderLine" to service_role;
grant select, insert, update on public."PaymentAttempt" to service_role;
grant select, insert, update on public."ProcessedWebhookEvent" to service_role;
grant select, insert, update, delete on public."ChitChatsShippingQuote" to service_role;
grant select, insert, update on public."MapleOrderFulfillmentEvent" to service_role;
grant select, insert, update on public."MapleOrderShippingQuote" to service_role;

-- Rollback:
--   revoke select, insert, update, delete on public."MapleOrder" from service_role;
--   revoke select, insert on public."MapleOrderLine" from service_role;
--   revoke select, insert, update on public."PaymentAttempt" from service_role;
--   revoke select, insert, update on public."ProcessedWebhookEvent" from service_role;
--   revoke select, insert, update, delete on public."ChitChatsShippingQuote" from service_role;
--   revoke select, insert, update on public."MapleOrderFulfillmentEvent" from service_role;
--   revoke select, insert, update on public."MapleOrderShippingQuote" from service_role;
-- There is no good reason to ever roll this back -- every grant here is required by code already
-- live, and revoking would reopen the exact class of silent-failure bug this migration closes.
