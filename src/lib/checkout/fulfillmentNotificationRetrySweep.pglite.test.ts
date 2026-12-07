import { test } from "node:test";
import assert from "node:assert/strict";
import { createMigratedTestDb } from "../server/pgliteTestHarness.ts";
import { DEFAULT_NOTIFICATION_LEASE_MS } from "./fulfillmentNotificationOutbox.ts";

// REAL-DB-DIRECT (local disposable instance) evidence for the exact SQL conditions
// findPendingFulfillmentNotifications (fulfillmentNotificationRetrySweep.ts) is designed to
// issue -- hand-matched to that function's own two `.select()...is()/.lt()...in()` calls, same
// posture as every other *.pglite.test.ts file in this codebase: a raw PGlite instance speaks
// Postgres's wire protocol directly, not PostgREST/HTTP, so it cannot be handed to
// supabase-js-shaped application code directly (confirmed, not assumed, while writing this file)
// -- what CAN be verified here is that the underlying SQL conditions behave correctly under real
// Postgres. The function's own join-and-closure-building logic is covered separately, against a
// fake Supabase-shaped client, in fulfillmentNotificationRetrySweep.test.ts.

const MIGRATIONS = ["002_maple_orders.sql", "014_order_fulfillment_status.sql", "017_fulfillment_transition_flag.sql", "018_fulfillment_notification_outbox.sql"];

async function createShippedOrderWithEvent(db: Awaited<ReturnType<typeof createMigratedTestDb>>, reference: string): Promise<string> {
  const order = await db.query<{ id: string }>(
    `insert into "MapleOrder" (reference, status, "contactName", "contactEmail", "contactPhone", "shippingAddress", "subtotalCents", "totalCents", "fulfillmentStatus")
     values ($1, 'PAID', 'Jamie', 'jamie@example.com', '6135550123', '{"fulfillmentMethod":"delivery"}'::jsonb, 1000, 1000, 'IN_PRODUCTION')
     returning id`,
    [reference],
  );
  const transition = await db.query<{ event_id: string }>(`select * from transition_order_fulfillment_status($1, 'SHIPPED', 'UPS', 'TRACK1')`, [order.rows[0].id]);
  return transition.rows[0].event_id;
}

async function findUnclaimedOrStale(db: Awaited<ReturnType<typeof createMigratedTestDb>>, now: Date, leaseMs: number) {
  const staleBefore = new Date(now.getTime() - leaseMs).toISOString();
  const unclaimed = await db.query<{ id: string }>(
    `select id from "MapleOrderFulfillmentEvent" where "notifiedAt" is null and "notificationClaimedAt" is null and "toStatus" in ('SHIPPED', 'COMPLETED')`,
  );
  const stale = await db.query<{ id: string }>(
    `select id from "MapleOrderFulfillmentEvent" where "notifiedAt" is null and "notificationClaimedAt" < $1 and "toStatus" in ('SHIPPED', 'COMPLETED')`,
    [staleBefore],
  );
  return [...unclaimed.rows, ...stale.rows].map((r) => r.id);
}

test("real Postgres: an unclaimed, unsent SHIPPED event is found", async () => {
  const db = await createMigratedTestDb(MIGRATIONS);
  try {
    const eventId = await createShippedOrderWithEvent(db, "MO-TEST-SWEEP-1");
    const found = await findUnclaimedOrStale(db, new Date(), DEFAULT_NOTIFICATION_LEASE_MS);
    assert.ok(found.includes(eventId));
  } finally {
    await db.close();
  }
});

test("real Postgres: an event with a LIVE claim is excluded from both the unclaimed and stale queries", async () => {
  const db = await createMigratedTestDb(MIGRATIONS);
  try {
    const eventId = await createShippedOrderWithEvent(db, "MO-TEST-SWEEP-2");
    const now = new Date();
    await db.query(`update "MapleOrderFulfillmentEvent" set "notificationClaimedAt" = $1, "notificationClaimToken" = 'live' where id = $2`, [now.toISOString(), eventId]);
    const found = await findUnclaimedOrStale(db, now, DEFAULT_NOTIFICATION_LEASE_MS);
    assert.ok(!found.includes(eventId), "a live claim must not be swept");
  } finally {
    await db.close();
  }
});

test("real Postgres: an event with a STALE (lease-expired) claim is found by the stale query -- recoverable", async () => {
  const db = await createMigratedTestDb(MIGRATIONS);
  try {
    const eventId = await createShippedOrderWithEvent(db, "MO-TEST-SWEEP-3");
    const claimedAt = new Date("2026-01-01T00:00:00Z");
    await db.query(`update "MapleOrderFulfillmentEvent" set "notificationClaimedAt" = $1, "notificationClaimToken" = 'stale' where id = $2`, [claimedAt.toISOString(), eventId]);
    const muchLater = new Date(claimedAt.getTime() + DEFAULT_NOTIFICATION_LEASE_MS + 1);
    const found = await findUnclaimedOrStale(db, muchLater, DEFAULT_NOTIFICATION_LEASE_MS);
    assert.ok(found.includes(eventId), "a genuinely stale claim must be recoverable");
  } finally {
    await db.close();
  }
});

test("real Postgres: an already-notified event is excluded permanently, regardless of claim state", async () => {
  const db = await createMigratedTestDb(MIGRATIONS);
  try {
    const eventId = await createShippedOrderWithEvent(db, "MO-TEST-SWEEP-4");
    await db.query(`update "MapleOrderFulfillmentEvent" set "notifiedAt" = now() where id = $1`, [eventId]);
    const found = await findUnclaimedOrStale(db, new Date(), DEFAULT_NOTIFICATION_LEASE_MS);
    assert.ok(!found.includes(eventId), "an already-notified event must never be swept again");
  } finally {
    await db.close();
  }
});

test("real Postgres: a non-notification-eligible transition (e.g. IN_PRODUCTION) is never matched by the toStatus filter", async () => {
  const db = await createMigratedTestDb(MIGRATIONS);
  try {
    const order = await db.query<{ id: string }>(
      `insert into "MapleOrder" (reference, status, "contactName", "contactEmail", "contactPhone", "shippingAddress", "subtotalCents", "totalCents")
       values ('MO-TEST-SWEEP-5', 'PAID', 'Jamie', 'jamie@example.com', '6135550123', '{}'::jsonb, 1000, 1000)
       returning id`,
    );
    await db.query(`select * from transition_order_fulfillment_status($1, 'AWAITING_PRODUCTION', null, null)`, [order.rows[0].id]);
    const found = await findUnclaimedOrStale(db, new Date(), DEFAULT_NOTIFICATION_LEASE_MS);
    assert.equal(found.length, 0, "a transition that never emails a customer must never be swept as if it needed a notification");
  } finally {
    await db.close();
  }
});
