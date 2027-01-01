-- Found live on staging this round: a real Sandbox partial refund (Round 7 refund retest,
-- 2027-01-01T22:30:54Z) reached the webhook route, verified its signature, and called
-- record_order_refund() exactly as designed -- but the RPC itself failed with
-- "permission denied for table ProcessedSquareRefund" (code 42501), because service_role was
-- never explicitly GRANTed any privilege on that table. recordRefundAndNotify() (fulfillOrder.ts)
-- catches this error and returns silently, so the webhook still answered Square with 200 -- the
-- refund was correctly verified and "processed" at the HTTP layer, but never actually recorded
-- against the order. A second, independent instance of the exact same root cause was found
-- earlier this round against "RateLimitBucket" (024_rate_limit_bucket.sql).
--
-- Root cause, as far as this can be determined without deeper Postgres introspection this
-- session has no access to: every earlier table-creating migration in this directory (002, 003,
-- 004, 010, 014, 015) also never grants table-level privileges explicitly, and those tables are
-- confirmed working today (ProcessedWebhookEvent, from 002, has recorded every webhook event this
-- whole round) -- so this was never a blanket requirement, some default privilege grant has
-- covered every table until recently. 023 and 024 are the first two tables confirmed broken by
-- this; 025 (FormSubmissionIdempotency) is unverified (never yet exercised against staging) and
-- may carry the same latent gap -- flagged here rather than silently assumed fine, not
-- separately audited this round per the standing instruction to stay scoped to payments.
--
-- This migration is purely additive privilege grants -- touches no data, no table structure, no
-- function body. Safe to apply immediately and safe to replay.

grant select, insert, update on public."ProcessedSquareRefund" to service_role;
grant select, insert, update on public."RateLimitBucket" to service_role;

-- Rollback: `revoke select, insert, update on public."ProcessedSquareRefund" from service_role;
-- revoke select, insert, update on public."RateLimitBucket" from service_role;` -- reopens both
-- the refund-recording and rate-limiting failures this migration fixes; there is no good reason
-- to ever roll this back.
