-- Owner-approved (2027-01-03, "N8N AND ASSET FULFILLMENT", development/staging only): "Ensure
-- production-ready artwork and mockup previews become accessible to staff after export
-- completes. Use secure access and retryable, idempotent delivery... Use the existing
-- asynchronous fulfillment/outbox infrastructure where appropriate."
--
-- Gap this closes: markOrderPaidAndNotify (fulfillOrder.ts) fires the real n8n production-handoff
-- webhook SYNCHRONOUSLY, once, immediately after payment -- before triggerDesignExport (fired in
-- the same function, fire-and-forget, a few lines earlier) has any realistic chance to finish. The
-- payload it sends carries each line's raw designSnapshot but NEVER the 300dpi production
-- PNG/SVG or the mockup preview image (DesignProject.exportedFiles/previewFiles,
-- migrations 005/006) -- not because they're omitted from the payload shape, but because they
-- don't exist yet at the moment this fires. There is also no retry: if the fetch fails (n8n
-- outage) or the export is simply still running, nothing ever tries again.
--
-- Fix (this migration's half): a durable, claimable, retryable dispatch record on MapleOrder
-- itself -- same compare-and-swap outbox pattern migration 018 already established for shipment
-- notifications (see fulfillmentNotificationOutbox.ts), applied here via a sibling module
-- (n8nDispatchOutbox.ts) and a new sweep route/cron entry instead of the one-shot inline call.
-- The inline call in fulfillOrder.ts is removed by this same round's application-code change --
-- see that file's own comment at the removal site.
--
-- Purely additive -- no existing column changed, no data loss. Every existing MapleOrder row
-- gets n8nDispatchedAt = null (meaning "not yet durably dispatched under the new mechanism," which
-- is also now the ONLY mechanism -- a pre-existing PAID order from before this migration was
-- applied will be picked up and dispatched by the first sweep run after activation, exactly once,
-- same as a brand-new order).
--
-- Applied to the staging project (`mapleimprint-staging`) 2027-01-03, matching this round's
-- owner-approved "development and staging testing only" scope. NOT applied to Production. The
-- sweep route/cron this enables stays gated by canDispatchRealFulfillmentSideEffect exactly like
-- the inline call it replaces -- so even once applied and swept, it never fires a REAL webhook
-- call outside a genuine Production deployment with a genuine Production Square environment; see
-- docs/production-automation-activation-plan.md for the separate, still-pending Production
-- activation steps (none of which this migration performs).

alter table "MapleOrder"
  add column if not exists "n8nDispatchedAt" timestamptz null,
  add column if not exists "n8nDispatchClaimedAt" timestamptz null,
  add column if not exists "n8nDispatchClaimToken" text null,
  add column if not exists "n8nDispatchAttempts" integer not null default 0;

-- Rollback: `alter table "MapleOrder" drop column if exists "n8nDispatchedAt", drop column if
-- exists "n8nDispatchClaimedAt", drop column if exists "n8nDispatchClaimToken", drop column if
-- exists "n8nDispatchAttempts";` -- additive only, no existing column altered, no data loss for
-- any row other than these four columns' own values.
