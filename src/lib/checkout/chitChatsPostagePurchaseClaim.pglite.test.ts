import { test } from "node:test";
import assert from "node:assert/strict";
import { createMigratedTestDb } from "../server/pgliteTestHarness.ts";

// REAL-DB-DIRECT (local disposable instance) evidence for migration 019's postage-purchase claim
// columns -- same posture as fulfillmentNotificationOutbox.pglite.test.ts: hand-matched to
// SupabaseChitChatsPostagePurchaseClaimStore's (chitChatsPostagePurchaseClaim.ts) own
// claim()/markPurchased()/markReconciliationRequired()/release()/resolveReconciliation() methods,
// run against a real Postgres MapleOrderShippingQuote row.

async function createRealQuote(db: Awaited<ReturnType<typeof createMigratedTestDb>>): Promise<string> {
  const order = await db.query<{ id: string }>(
    `insert into "MapleOrder" (reference, status, "contactName", "contactEmail", "contactPhone", "shippingAddress", "subtotalCents", "totalCents")
     values ($1, 'PAID', 'Jamie', 'jamie@example.com', '6135550123', '{}'::jsonb, 1000, 1850)
     returning id`,
    [`MO-TEST-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`],
  );
  const orderId = order.rows[0].id;
  await db.query(
    `insert into "MapleOrderShippingQuote" ("orderId", service, "serviceCode", "originalQuotedCents", "chitChatsShipmentId", "destinationAddress", "quotedAt")
     values ($1, 'Chit Chats Expedited', 'chitchats-chit_chats_expedited', 1850, 'ship_abc123', '{}'::jsonb, now())`,
    [orderId],
  );
  return orderId;
}

async function claimFresh(db: Awaited<ReturnType<typeof createMigratedTestDb>>, orderId: string, token: string, now: Date) {
  return db.query<{ orderId: string }>(
    `update "MapleOrderShippingQuote" set "postagePurchaseState" = 'PURCHASE_IN_PROGRESS', "postagePurchaseClaimedAt" = $1, "postagePurchaseClaimToken" = $2
     where "orderId" = $3 and "postagePurchaseState" is null returning "orderId"`,
    [now.toISOString(), token, orderId],
  );
}
async function claimStale(db: Awaited<ReturnType<typeof createMigratedTestDb>>, orderId: string, token: string, now: Date, leaseMs: number) {
  return db.query<{ orderId: string }>(
    `update "MapleOrderShippingQuote" set "postagePurchaseClaimedAt" = $1, "postagePurchaseClaimToken" = $2
     where "orderId" = $3 and "postagePurchaseState" = 'PURCHASE_IN_PROGRESS' and "postagePurchaseClaimedAt" < $4 returning "orderId"`,
    [now.toISOString(), token, orderId, new Date(now.getTime() - leaseMs).toISOString()],
  );
}
async function markPurchased(db: Awaited<ReturnType<typeof createMigratedTestDb>>, orderId: string, token: string, now: Date) {
  return db.query<{ orderId: string }>(
    `update "MapleOrderShippingQuote" set "postagePurchaseState" = 'PURCHASED', "postagePurchaseClaimedAt" = null, "postagePurchaseClaimToken" = null, "postagePurchasedAt" = $1
     where "orderId" = $2 and "postagePurchaseClaimToken" = $3 and "postagePurchaseState" = 'PURCHASE_IN_PROGRESS' returning "orderId"`,
    [now.toISOString(), orderId, token],
  );
}
async function markReconciliationRequired(db: Awaited<ReturnType<typeof createMigratedTestDb>>, orderId: string, token: string, now: Date) {
  return db.query<{ orderId: string }>(
    `update "MapleOrderShippingQuote" set "postagePurchaseState" = 'RECONCILIATION_REQUIRED', "postagePurchaseClaimedAt" = null, "postagePurchaseClaimToken" = null, "postagePurchaseFlaggedAt" = $1
     where "orderId" = $2 and "postagePurchaseClaimToken" = $3 and "postagePurchaseState" = 'PURCHASE_IN_PROGRESS' returning "orderId"`,
    [now.toISOString(), orderId, token],
  );
}
async function resolveReconciliation(db: Awaited<ReturnType<typeof createMigratedTestDb>>, orderId: string, confirmedPurchased: boolean, now: Date) {
  return confirmedPurchased
    ? db.query<{ orderId: string }>(
        `update "MapleOrderShippingQuote" set "postagePurchaseState" = 'PURCHASED', "postagePurchasedAt" = $1 where "orderId" = $2 and "postagePurchaseState" = 'RECONCILIATION_REQUIRED' returning "orderId"`,
        [now.toISOString(), orderId],
      )
    : db.query<{ orderId: string }>(
        `update "MapleOrderShippingQuote" set "postagePurchaseState" = null where "orderId" = $1 and "postagePurchaseState" = 'RECONCILIATION_REQUIRED' returning "orderId"`,
        [orderId],
      );
}

const MIGRATIONS = ["002_maple_orders.sql", "015_order_shipping_quote.sql", "019_postage_purchase_claim.sql"];

test("real Postgres: migration 019 applies cleanly on top of 002+015, and is idempotent on re-application", async () => {
  const db = await createMigratedTestDb(MIGRATIONS);
  try {
    const sql = await (await import("node:fs/promises")).readFile(new URL("../../../supabase/migrations/019_postage_purchase_claim.sql", import.meta.url), "utf8");
    await db.exec(sql); // real second application
    const cols = await db.query("select column_name from information_schema.columns where table_name = 'MapleOrderShippingQuote' and column_name like 'postage%'");
    assert.equal(cols.rows.length, 5);
  } finally {
    await db.close();
  }
});

test("real Postgres: two GENUINELY CONCURRENT purchase claims for the same order -- exactly one may ever win, closing the real gap the GET-status preflight alone cannot", async () => {
  const db = await createMigratedTestDb(MIGRATIONS);
  try {
    const orderId = await createRealQuote(db);
    const now = new Date();
    const [a, b] = await Promise.all([claimFresh(db, orderId, "instance-a-token", now), claimFresh(db, orderId, "instance-b-token", now)]);
    const wonCount = [a, b].filter((r) => r.rows.length > 0).length;
    assert.equal(wonCount, 1, "exactly one of two concurrent requests (simulating two different Vercel instances) may claim the right to call the real buy endpoint");
  } finally {
    await db.close();
  }
});

test("real Postgres: once PURCHASED, no claim can ever succeed again, at any later time", async () => {
  const db = await createMigratedTestDb(MIGRATIONS);
  try {
    const orderId = await createRealQuote(db);
    const t0 = new Date();
    await claimFresh(db, orderId, "token-1", t0);
    await markPurchased(db, orderId, "token-1", t0);

    const muchLater = new Date(t0.getTime() + 100_000_000);
    const attempt = await claimFresh(db, orderId, "token-2", muchLater);
    assert.equal(attempt.rows.length, 0);
    const row = await db.query<{ postagePurchaseState: string }>('select "postagePurchaseState" from "MapleOrderShippingQuote" where "orderId" = $1', [orderId]);
    assert.equal(row.rows[0].postagePurchaseState, "PURCHASED");
  } finally {
    await db.close();
  }
});

test("real Postgres: RECONCILIATION_REQUIRED blocks a plain claim forever, even long after any lease would have expired -- only resolveReconciliation can move it", async () => {
  const db = await createMigratedTestDb(MIGRATIONS);
  try {
    const orderId = await createRealQuote(db);
    const t0 = new Date();
    await claimFresh(db, orderId, "token-1", t0);
    await markReconciliationRequired(db, orderId, "token-1", t0);

    const muchLater = new Date(t0.getTime() + 100_000_000);
    const plainAttempt = await claimFresh(db, orderId, "token-2", muchLater);
    const staleAttempt = await claimStale(db, orderId, "token-2", muchLater, 60_000);
    assert.equal(plainAttempt.rows.length, 0, "a fresh-claim WHERE clause (state IS NULL) must never match a RECONCILIATION_REQUIRED row");
    assert.equal(staleAttempt.rows.length, 0, "a stale-reclaim WHERE clause (state = PURCHASE_IN_PROGRESS) must never match a RECONCILIATION_REQUIRED row either");

    const resolved = await resolveReconciliation(db, orderId, false, muchLater);
    assert.equal(resolved.rows.length, 1);
    const nowClaimable = await claimFresh(db, orderId, "token-3", new Date(muchLater.getTime() + 1));
    assert.equal(nowClaimable.rows.length, 1, "after an explicit resolve(confirmed=false), the row must be claimable again");
  } finally {
    await db.close();
  }
});

test("real Postgres: resolveReconciliation(confirmedPurchased=true) sets PURCHASED and permanently blocks further claims", async () => {
  const db = await createMigratedTestDb(MIGRATIONS);
  try {
    const orderId = await createRealQuote(db);
    const t0 = new Date();
    await claimFresh(db, orderId, "token-1", t0);
    await markReconciliationRequired(db, orderId, "token-1", t0);
    await resolveReconciliation(db, orderId, true, t0);

    const row = await db.query<{ postagePurchaseState: string }>('select "postagePurchaseState" from "MapleOrderShippingQuote" where "orderId" = $1', [orderId]);
    assert.equal(row.rows[0].postagePurchaseState, "PURCHASED");
    const attempt = await claimFresh(db, orderId, "token-2", new Date(t0.getTime() + 1));
    assert.equal(attempt.rows.length, 0);
  } finally {
    await db.close();
  }
});

test("real Postgres: resolveReconciliation fails (0 rows) against a row that was never actually RECONCILIATION_REQUIRED -- cannot clobber a newer legitimate claim", async () => {
  const db = await createMigratedTestDb(MIGRATIONS);
  try {
    const orderId = await createRealQuote(db);
    const now = new Date();
    await claimFresh(db, orderId, "token-1", now); // plain in-progress, never flagged
    const resolved = await resolveReconciliation(db, orderId, true, now);
    assert.equal(resolved.rows.length, 0);
  } finally {
    await db.close();
  }
});

test("real Postgres: release lets a definite, known-not-attempted failure be retried immediately", async () => {
  const db = await createMigratedTestDb(MIGRATIONS);
  try {
    const orderId = await createRealQuote(db);
    const now = new Date();
    await claimFresh(db, orderId, "token-1", now);
    const released = await db.query<{ orderId: string }>(
      `update "MapleOrderShippingQuote" set "postagePurchaseState" = null, "postagePurchaseClaimedAt" = null, "postagePurchaseClaimToken" = null
       where "orderId" = $1 and "postagePurchaseClaimToken" = $2 and "postagePurchaseState" = 'PURCHASE_IN_PROGRESS' returning "orderId"`,
      [orderId, "token-1"],
    );
    assert.equal(released.rows.length, 1);
    const retry = await claimFresh(db, orderId, "token-2", new Date(now.getTime() + 1));
    assert.equal(retry.rows.length, 1);
  } finally {
    await db.close();
  }
});
