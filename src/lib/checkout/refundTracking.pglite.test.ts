import { test } from "node:test";
import assert from "node:assert/strict";
import { createMigratedTestDb } from "../server/pgliteTestHarness.ts";

// REAL-DB-DIRECT (local disposable instance) evidence for migration 021 -- written during this
// round's Square payments audit after finding ZERO refund-handling code anywhere in src/ (grepped
// for "refund"/"REFUND", only matches were product-description text and the static returns-policy
// page). This migration adds PASSIVE bookkeeping only: nothing here, or anywhere else in this
// round's changes, calls Square's refunds API or moves any real money -- it only lets the app
// correctly reflect a refund Square tells us already happened (via its own dashboard/API).

const FULL_CHAIN = [
  "002_maple_orders.sql",
  "007_mark_order_paid_atomic.sql",
  "009_restrict_payment_function_permissions.sql",
  "011_checkout_attempt_id.sql",
  "012_scope_payment_reconciliation_to_in_flight_attempt.sql",
  "013_scope_payment_reconciliation_by_idempotency_key.sql",
  "014_order_fulfillment_status.sql",
  "016_square_order_creation_claim.sql",
  "017_fulfillment_transition_flag.sql",
  "020_pin_function_search_path.sql",
  "021_refund_tracking.sql",
];

async function makeOrder(db: Awaited<ReturnType<typeof createMigratedTestDb>>, reference: string, totalCents = 1000) {
  const result = await db.query<{ id: string }>(
    `insert into "MapleOrder" (reference, status, "contactName", "contactEmail", "contactPhone", "shippingAddress", "subtotalCents", "totalCents")
     values ($1, 'PAID', 'Jamie Customer', 'jamie@example.com', '+16135550100', '{}'::jsonb, $2, $2)
     returning id`,
    [reference, totalCents],
  );
  return result.rows[0].id;
}

test("real Postgres: a partial refund moves the order to PARTIALLY_REFUNDED and tracks the exact amount", async () => {
  const db = await createMigratedTestDb(FULL_CHAIN);
  try {
    const orderId = await makeOrder(db, "MO-TEST-REFUND-PARTIAL");
    const result = await db.query<{ new_refunded_cents: number; new_status: string }>(
      "select * from record_order_refund($1, $2, $3)",
      [orderId, 400, false],
    );
    assert.equal(result.rows[0].new_refunded_cents, 400);
    assert.equal(result.rows[0].new_status, "PARTIALLY_REFUNDED");

    const { rows } = await db.query<{ status: string; refundedCents: number }>(
      `select status, "refundedCents" from "MapleOrder" where id = $1`,
      [orderId],
    );
    assert.equal(rows[0].status, "PARTIALLY_REFUNDED");
    assert.equal(rows[0].refundedCents, 400);
  } finally {
    await db.close();
  }
});

test("real Postgres: two separate partial refunds for the same order accumulate correctly, never overwrite each other", async () => {
  const db = await createMigratedTestDb(FULL_CHAIN);
  try {
    const orderId = await makeOrder(db, "MO-TEST-REFUND-ACCUMULATE", 1000);
    await db.query("select * from record_order_refund($1, $2, $3)", [orderId, 300, false]);
    const second = await db.query<{ new_refunded_cents: number; new_status: string }>(
      "select * from record_order_refund($1, $2, $3)",
      [orderId, 700, true],
    );
    assert.equal(second.rows[0].new_refunded_cents, 1000, "both partial amounts must sum, not replace each other");
    assert.equal(second.rows[0].new_status, "REFUNDED");
  } finally {
    await db.close();
  }
});

test("real Postgres: a refund attempt on an order that was never PAID is a safe no-op, not an error", async () => {
  const db = await createMigratedTestDb(FULL_CHAIN);
  try {
    const orderId = await db.query<{ id: string }>(
      `insert into "MapleOrder" (reference, status, "contactName", "contactEmail", "contactPhone", "shippingAddress", "subtotalCents", "totalCents")
       values ('MO-TEST-REFUND-UNPAID', 'PENDING_PAYMENT', 'Jamie', 'jamie@example.com', '+16135550100', '{}'::jsonb, 1000, 1000)
       returning id`,
    );
    const result = await db.query<{ order_reference: string | null }>(
      "select * from record_order_refund($1, $2, $3)",
      [orderId.rows[0].id, 500, false],
    );
    assert.equal(result.rows[0].order_reference, null);

    const { rows } = await db.query<{ status: string }>(`select status from "MapleOrder" where id = $1`, [orderId.rows[0].id]);
    assert.equal(rows[0].status, "PENDING_PAYMENT", "an unpaid order must never be marked refunded");
  } finally {
    await db.close();
  }
});

test("real Postgres: a second refund attempt after the order is ALREADY fully REFUNDED is a safe no-op", async () => {
  const db = await createMigratedTestDb(FULL_CHAIN);
  try {
    const orderId = await makeOrder(db, "MO-TEST-REFUND-ALREADY-DONE", 1000);
    await db.query("select * from record_order_refund($1, $2, $3)", [orderId, 1000, true]);

    const again = await db.query<{ order_reference: string | null }>(
      "select * from record_order_refund($1, $2, $3)",
      [orderId, 500, false],
    );
    assert.equal(again.rows[0].order_reference, null, "an already-fully-refunded order must reject further refund recording");

    const { rows } = await db.query<{ refundedCents: number }>(`select "refundedCents" from "MapleOrder" where id = $1`, [orderId]);
    assert.equal(rows[0].refundedCents, 1000, "refundedCents must not have changed from the rejected second call");
  } finally {
    await db.close();
  }
});

test("real Postgres: refundedCents can never go negative -- the check constraint rejects a direct attempt to force it", async () => {
  const db = await createMigratedTestDb(FULL_CHAIN);
  try {
    const orderId = await makeOrder(db, "MO-TEST-REFUND-NEGATIVE-GUARD", 1000);
    await assert.rejects(() => db.query(`update "MapleOrder" set "refundedCents" = -1 where id = $1`, [orderId]));
  } finally {
    await db.close();
  }
});

test("real Postgres: migration 021's new status values are the only additions -- the original four remain valid", async () => {
  const db = await createMigratedTestDb(FULL_CHAIN);
  try {
    for (const status of ["PENDING_PAYMENT", "PAID", "PAYMENT_FAILED", "CANCELLED", "PARTIALLY_REFUNDED", "REFUNDED"]) {
      const result = await db.query<{ id: string }>(
        `insert into "MapleOrder" (reference, status, "contactName", "contactEmail", "contactPhone", "shippingAddress", "subtotalCents", "totalCents")
         values ($1, $2, 'Jamie', 'jamie@example.com', '+16135550100', '{}'::jsonb, 1000, 1000) returning id`,
        [`MO-TEST-STATUS-${status}`, status],
      );
      assert.ok(result.rows[0].id);
    }
    await assert.rejects(() =>
      db.query(
        `insert into "MapleOrder" (reference, status, "contactName", "contactEmail", "contactPhone", "shippingAddress", "subtotalCents", "totalCents")
         values ('MO-TEST-STATUS-INVALID', 'NOT_A_REAL_STATUS', 'Jamie', 'jamie@example.com', '+16135550100', '{}'::jsonb, 1000, 1000)`,
      ),
    );
  } finally {
    await db.close();
  }
});
