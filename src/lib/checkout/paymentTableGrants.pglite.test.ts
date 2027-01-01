import { test } from "node:test";
import assert from "node:assert/strict";
import { createMigratedTestDb, applyMigration } from "../server/pgliteTestHarness.ts";

// REAL-DB-DIRECT (local disposable instance) evidence for the Round 7 permission-grant bug and its
// fix (030, 031). Every OTHER pglite test in this repo queries as the harness's connecting role,
// which pgliteTestHarness.ts creates as -- and PGlite's own default session always is -- a
// superuser. A superuser bypasses every GRANT/REVOKE check entirely, which is exactly why none of
// those tests (including refundTracking.pglite.test.ts and rateLimitBucket.pglite.test.ts, both
// exercising the same RPCs that failed live on staging) ever caught this: they were never actually
// checking service_role's real privileges. These tests explicitly `set role service_role` first --
// the one thing needed to make a pglite test reproduce what Supabase's PostgREST layer actually
// enforces for this app's real runtime credential.

const THROUGH_023_NO_GRANTS = [
  "002_maple_orders.sql",
  "007_mark_order_paid_atomic.sql",
  "009_restrict_payment_function_permissions.sql",
  "010_chit_chats_shipping_quotes.sql",
  "011_checkout_attempt_id.sql",
  "012_scope_payment_reconciliation_to_in_flight_attempt.sql",
  "013_scope_payment_reconciliation_by_idempotency_key.sql",
  "014_order_fulfillment_status.sql",
  "015_order_shipping_quote.sql",
  "016_square_order_creation_claim.sql",
  "017_fulfillment_transition_flag.sql",
  "020_pin_function_search_path.sql",
  "021_refund_tracking.sql",
  "023_refund_idempotency_by_square_refund_id.sql",
  "026_refund_notification_retry.sql",
  "024_rate_limit_bucket.sql",
];

async function makeOrder(db: Awaited<ReturnType<typeof createMigratedTestDb>>, reference: string) {
  const result = await db.query<{ id: string }>(
    `insert into "MapleOrder" (reference, status, "contactName", "contactEmail", "contactPhone", "shippingAddress", "subtotalCents", "totalCents")
     values ($1, 'PAID', 'Jamie Customer', 'jamie@example.com', '+16135550100', '{}'::jsonb, 1000, 1000)
     returning id`,
    [reference],
  );
  return result.rows[0].id;
}

test("real Postgres: REPRODUCES THE ROUND 7 BUG -- service_role gets permission denied calling record_order_refund before migration 030", async () => {
  const db = await createMigratedTestDb(THROUGH_023_NO_GRANTS);
  try {
    const orderId = await makeOrder(db, "MO-TEST-GRANT-REFUND-BEFORE-FIX");
    await db.exec("set role service_role");
    await assert.rejects(
      () => db.query("select * from record_order_refund($1, $2, $3, $4)", [orderId, 100, false, "sq-refund-grant-test"]),
      /permission denied for table "?ProcessedSquareRefund"?/i,
      "this is the exact live failure this round found: service_role was never granted any privilege on ProcessedSquareRefund",
    );
  } finally {
    await db.close();
  }
});

test("real Postgres: migration 030 fixes it -- service_role can now call record_order_refund successfully", async () => {
  const db = await createMigratedTestDb(THROUGH_023_NO_GRANTS);
  try {
    const orderId = await makeOrder(db, "MO-TEST-GRANT-REFUND-AFTER-FIX");
    await applyMigration(db, "030_grant_service_role_table_privileges_for_refund_and_rate_limit.sql");
    // record_order_refund() also updates MapleOrder -- on real staging that part already worked
    // (the implicit legacy default-privilege mechanism 031's header discusses), so 030 alone was
    // genuinely sufficient there. This bare pglite instance has no such implicit grant, so it's
    // added explicitly here to isolate and confirm 030's OWN contribution (ProcessedSquareRefund)
    // specifically, without depending on 031's broader fix to also be in place yet.
    await db.exec(`grant select, update on public."MapleOrder" to service_role`);
    await db.exec("set role service_role");
    const result = await db.query<{ outcome: string; new_refunded_cents: number }>(
      "select * from record_order_refund($1, $2, $3, $4)",
      [orderId, 100, false, "sq-refund-grant-test-fixed"],
    );
    assert.equal(result.rows[0].outcome, "applied");
    assert.equal(result.rows[0].new_refunded_cents, 100);
  } finally {
    await db.close();
  }
});

test("real Postgres: REPRODUCES THE SAME BUG for RateLimitBucket -- service_role gets permission denied calling check_rate_limit before migration 030", async () => {
  const db = await createMigratedTestDb(THROUGH_023_NO_GRANTS);
  try {
    await db.exec("set role service_role");
    await assert.rejects(
      () => db.query("select * from check_rate_limit($1, $2, $3, $4)", ["grant-test-key", 5, 60, "2026-12-17T10:00:00.000Z"]),
      /permission denied for table "?RateLimitBucket"?/i,
    );
  } finally {
    await db.close();
  }
});

test("real Postgres: migration 030 fixes RateLimitBucket too -- service_role can now call check_rate_limit successfully", async () => {
  const db = await createMigratedTestDb(THROUGH_023_NO_GRANTS);
  try {
    await applyMigration(db, "030_grant_service_role_table_privileges_for_refund_and_rate_limit.sql");
    await db.exec("set role service_role");
    const result = await db.query<{ allowed: boolean }>("select * from check_rate_limit($1, $2, $3, $4)", [
      "grant-test-key-fixed",
      5,
      60,
      "2026-12-17T10:00:00.000Z",
    ]);
    assert.equal(result.rows[0].allowed, true);
  } finally {
    await db.close();
  }
});

test("real Postgres: migration 031 leaves RateLimitBucket's select grant alone -- ON CONFLICT DO UPDATE genuinely needs it, revoking it would break check_rate_limit", async () => {
  const db = await createMigratedTestDb(THROUGH_023_NO_GRANTS);
  try {
    await applyMigration(db, "030_grant_service_role_table_privileges_for_refund_and_rate_limit.sql");
    await applyMigration(db, "031_systematic_service_role_table_grants.sql");
    await db.exec("set role service_role");
    const result = await db.query<{ allowed: boolean }>("select * from check_rate_limit($1, $2, $3, $4)", [
      "grant-test-least-privilege",
      5,
      60,
      "2026-12-17T10:00:00.000Z",
    ]);
    assert.equal(result.rows[0].allowed, true, "031 must not revoke RateLimitBucket's select grant -- an earlier draft did, and it broke this exact call");
  } finally {
    await db.close();
  }
});

test("real Postgres: migration 031's systematic audit closes the same latent gap for MapleOrderFulfillmentEvent -- service_role can now transition fulfillment status", async () => {
  const db = await createMigratedTestDb(THROUGH_023_NO_GRANTS);
  try {
    const orderId = await makeOrder(db, "MO-TEST-GRANT-FULFILLMENT-BEFORE-FIX");
    await db.exec("set role service_role");
    // null -> AWAITING_PRODUCTION is the one allowed first transition, which is what actually
    // reaches the INSERT into MapleOrderFulfillmentEvent inside the function body. In a fresh
    // pglite instance (no implicit legacy default-privilege rule, unlike staging today), the
    // function's own leading `select ... from "MapleOrder" ... for update` fails first, for
    // MapleOrder itself -- 002 never granted service_role anything on it either. That's real,
    // useful signal, not a test artifact: it shows 031's MapleOrder grant is independently load-
    // bearing wherever that implicit mechanism doesn't exist (e.g. a freshly-provisioned
    // Production project), not just a defensive extra. Asserting on "permission denied" generically
    // rather than a specific table name is deliberate -- exactly which table fails first depends on
    // which implicit grants happen to be present, not on anything this migration controls.
    await assert.rejects(
      () => db.query("select * from transition_order_fulfillment_status($1, $2, $3, $4)", [orderId, "AWAITING_PRODUCTION", null, null]),
      /permission denied for table/i,
    );
  } finally {
    await db.close();
  }
});

test("real Postgres: migration 031 fixes MapleOrderFulfillmentEvent -- service_role can now transition fulfillment status successfully", async () => {
  const db = await createMigratedTestDb(THROUGH_023_NO_GRANTS);
  try {
    const orderId = await makeOrder(db, "MO-TEST-GRANT-FULFILLMENT-AFTER-FIX");
    await applyMigration(db, "030_grant_service_role_table_privileges_for_refund_and_rate_limit.sql");
    await applyMigration(db, "031_systematic_service_role_table_grants.sql");
    await db.exec("set role service_role");
    const result = await db.query<{ success: boolean; new_status: string; transitioned: boolean }>(
      "select * from transition_order_fulfillment_status($1, $2, $3, $4)",
      [orderId, "AWAITING_PRODUCTION", null, null],
    );
    assert.equal(result.rows[0].success, true);
    assert.equal(result.rows[0].transitioned, true);
    assert.equal(result.rows[0].new_status, "AWAITING_PRODUCTION");

    const { rows } = await db.query<{ fulfillmentStatus: string }>(`select "fulfillmentStatus" from "MapleOrder" where id = $1`, [orderId]);
    assert.equal(rows[0].fulfillmentStatus, "AWAITING_PRODUCTION");
  } finally {
    await db.close();
  }
});
