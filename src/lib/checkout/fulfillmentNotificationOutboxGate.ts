// Activation gate for the durable notification outbox (fulfillmentNotificationOutbox.ts) --
// defaults OFF. The outbox's columns (migration 018) and the RPC's `event_id` column
// (migration 017) are NOT applied to any real Supabase project yet -- this gate is what lets the
// fulfillment route's call site exist and be reviewed NOW, safely, without requiring those
// migrations to be applied first: the route itself double-checks `result.event_id` is actually
// present (see fulfillment/route.ts) before ever trusting the new path, so even an operator
// mistakenly enabling this gate before the migration lands falls back to the existing,
// currently-deployed behavior rather than breaking.
//
// Same case/whitespace-tolerant comparison as checkoutKillSwitch.ts/chitChatsPostagePurchaseGate.ts,
// for the same reason: set by hand in an env var, must not silently misread an operator typo.
export function isFulfillmentNotificationOutboxEnabled(): boolean {
  return process.env.FULFILLMENT_NOTIFICATION_OUTBOX_ENABLED?.trim().toLowerCase() === "true";
}
