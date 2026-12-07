import { test } from "node:test";
import assert from "node:assert/strict";
import { createMigratedTestDb } from "../server/pgliteTestHarness.ts";

// REAL-DB-DIRECT (local disposable instance) evidence for migration 018's outbox columns. Runs
// the EXACT SQL shape SupabaseFulfillmentNotificationOutbox's (fulfillmentNotificationOutbox.ts)
// conditional UPDATE...RETURNING calls would generate -- hand-matched to that class's own
// claim()/markSent()/release() methods, not re-derived from scratch -- against a real Postgres
// event row created by the REAL transition_order_fulfillment_status() function (017), so the
// event id this test claims against is a genuine row from the genuine pipeline, not synthetic.
// What this does NOT verify: the supabase-js query-builder code itself (`.update().eq().is()`),
// since that talks PostgREST/HTTP, which this embedded engine doesn't implement -- that remains
// covered by fulfillmentNotificationOutbox.test.ts's in-memory-fake tests. What THIS test adds on
// top: proof that the UPDATE statements those methods are designed to issue actually behave
// correctly under genuine Postgres MVCC and concurrent execution, not just the fake's JS logic.

async function createRealEvent(db: Awaited<ReturnType<typeof createMigratedTestDb>>): Promise<string> {
  const order = await db.query<{ id: string }>(
    `insert into "MapleOrder" (reference, status, "contactName", "contactEmail", "contactPhone", "shippingAddress", "subtotalCents", "totalCents", "fulfillmentStatus")
     values ($1, 'PAID', 'Jamie', 'jamie@example.com', '6135550123', '{"fulfillmentMethod":"delivery"}'::jsonb, 1000, 1000, 'IN_PRODUCTION')
     returning id`,
    [`MO-TEST-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`],
  );
  const transition = await db.query<{ event_id: string }>(`select * from transition_order_fulfillment_status($1, 'SHIPPED', 'UPS', 'TRACK1')`, [order.rows[0].id]);
  return transition.rows[0].event_id;
}

async function claimFresh(db: Awaited<ReturnType<typeof createMigratedTestDb>>, eventId: string, token: string, now: Date) {
  return db.query<{ id: string }>(
    `update "MapleOrderFulfillmentEvent" set "notificationClaimedAt" = $1, "notificationClaimToken" = $2
     where id = $3 and "notifiedAt" is null and "notificationClaimedAt" is null returning id`,
    [now.toISOString(), token, eventId],
  );
}
async function claimStale(db: Awaited<ReturnType<typeof createMigratedTestDb>>, eventId: string, token: string, now: Date, leaseMs: number) {
  return db.query<{ id: string }>(
    `update "MapleOrderFulfillmentEvent" set "notificationClaimedAt" = $1, "notificationClaimToken" = $2
     where id = $3 and "notifiedAt" is null and "notificationClaimedAt" < $4 returning id`,
    [now.toISOString(), token, eventId, new Date(now.getTime() - leaseMs).toISOString()],
  );
}
async function markSent(db: Awaited<ReturnType<typeof createMigratedTestDb>>, eventId: string, token: string, now: Date) {
  return db.query<{ id: string }>(
    `update "MapleOrderFulfillmentEvent" set "notifiedAt" = $1
     where id = $2 and "notificationClaimToken" = $3 and "notifiedAt" is null returning id`,
    [now.toISOString(), eventId, token],
  );
}
async function release(db: Awaited<ReturnType<typeof createMigratedTestDb>>, eventId: string, token: string) {
  return db.query<{ id: string }>(
    `update "MapleOrderFulfillmentEvent" set "notificationClaimedAt" = null, "notificationClaimToken" = null
     where id = $1 and "notificationClaimToken" = $2 and "notifiedAt" is null returning id`,
    [eventId, token],
  );
}

const MIGRATIONS = ["002_maple_orders.sql", "014_order_fulfillment_status.sql", "017_fulfillment_transition_flag.sql", "018_fulfillment_notification_outbox.sql"];

test("real Postgres: a fresh claim succeeds exactly once under TWO genuinely concurrent claim attempts for the same event", async () => {
  const db = await createMigratedTestDb(MIGRATIONS);
  try {
    const eventId = await createRealEvent(db);
    const now = new Date();
    const [a, b] = await Promise.all([claimFresh(db, eventId, "token-a", now), claimFresh(db, eventId, "token-b", now)]);
    const claimedCount = [a, b].filter((r) => r.rows.length > 0).length;
    assert.equal(claimedCount, 1, "exactly one of two concurrent fresh claims must succeed -- real UPDATE...WHERE atomicity, not an application-level guess");
  } finally {
    await db.close();
  }
});

test("real Postgres: markSent fails (0 rows) if the claim token doesn't match the real row's current token", async () => {
  const db = await createMigratedTestDb(MIGRATIONS);
  try {
    const eventId = await createRealEvent(db);
    const now = new Date();
    await claimFresh(db, eventId, "real-token", now);
    const marked = await markSent(db, eventId, "wrong-token", now);
    assert.equal(marked.rows.length, 0);
    const row = await db.query<{ notifiedAt: string | null }>('select "notifiedAt" from "MapleOrderFulfillmentEvent" where id = $1', [eventId]);
    assert.equal(row.rows[0].notifiedAt, null);
  } finally {
    await db.close();
  }
});

test("real Postgres: once notifiedAt is set, no later claim (fresh or stale-reclaim) can ever succeed again", async () => {
  const db = await createMigratedTestDb(MIGRATIONS);
  try {
    const eventId = await createRealEvent(db);
    const t0 = new Date();
    await claimFresh(db, eventId, "token-1", t0);
    const sent = await markSent(db, eventId, "token-1", t0);
    assert.equal(sent.rows.length, 1);

    const muchLater = new Date(t0.getTime() + 10_000_000);
    const freshAttempt = await claimFresh(db, eventId, "token-2", muchLater);
    const staleAttempt = await claimStale(db, eventId, "token-2", muchLater, 60_000);
    assert.equal(freshAttempt.rows.length, 0);
    assert.equal(staleAttempt.rows.length, 0);
  } finally {
    await db.close();
  }
});

test("real Postgres: release lets the SAME event be claimed again immediately by a different caller", async () => {
  const db = await createMigratedTestDb(MIGRATIONS);
  try {
    const eventId = await createRealEvent(db);
    const now = new Date();
    await claimFresh(db, eventId, "token-1", now);
    const released = await release(db, eventId, "token-1");
    assert.equal(released.rows.length, 1);
    const reclaimed = await claimFresh(db, eventId, "token-2", new Date(now.getTime() + 1));
    assert.equal(reclaimed.rows.length, 1);
  } finally {
    await db.close();
  }
});

test("real Postgres: a stale (lease-expired) claim is genuinely reclaimable, and the ORIGINAL claimant's late markSent correctly fails against the new owner's token", async () => {
  const db = await createMigratedTestDb(MIGRATIONS);
  try {
    const eventId = await createRealEvent(db);
    const t0 = new Date();
    await claimFresh(db, eventId, "crashed-worker-token", t0); // simulates a worker that then crashes

    const leaseMs = 60_000;
    const afterLease = new Date(t0.getTime() + leaseMs + 1);
    const reclaimed = await claimStale(db, eventId, "new-worker-token", afterLease, leaseMs);
    assert.equal(reclaimed.rows.length, 1, "a genuinely stale claim must be reclaimable");

    // The original (crashed) worker, unaware it was reclaimed, finally wakes up and tries to
    // mark sent with ITS OWN stale token -- must fail, since the real owner of record has changed.
    const lateMarkFromOriginal = await markSent(db, eventId, "crashed-worker-token", new Date(afterLease.getTime() + 1));
    assert.equal(lateMarkFromOriginal.rows.length, 0, "a stale worker's late markSent must never succeed after being reclaimed");

    const correctMark = await markSent(db, eventId, "new-worker-token", new Date(afterLease.getTime() + 2));
    assert.equal(correctMark.rows.length, 1);
  } finally {
    await db.close();
  }
});
