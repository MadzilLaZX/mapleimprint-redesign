import { test } from "node:test";
import assert from "node:assert/strict";
import { createMigratedTestDb } from "../server/pgliteTestHarness.ts";

// REAL-DB-DIRECT (local disposable instance) evidence for migrations 021 and 023. 023 was added
// after stress-testing 021 against a scenario this round's directive explicitly asked about:
// Square sends refund.created AND refund.updated as SEPARATE webhook events (different event_id
// each) when a refund reaches status COMPLETED -- the webhook route's outer dedup (keyed on
// event_id, ProcessedWebhookEvent) does NOT prevent both from reaching record_order_refund(), so
// without 023's refund-id-level idempotency, one real $X refund would have been recorded as $2X.
// Nothing here, or anywhere else in this codebase, calls Square's refunds API or moves any real
// money -- this is passive bookkeeping only.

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
  "023_refund_idempotency_by_square_refund_id.sql",
];

interface RefundResult {
  order_reference: string | null;
  contact_name: string | null;
  contact_email: string | null;
  new_refunded_cents: number | null;
  new_status: string | null;
  already_processed: boolean;
}

async function makeOrder(db: Awaited<ReturnType<typeof createMigratedTestDb>>, reference: string, totalCents = 1000) {
  const result = await db.query<{ id: string }>(
    `insert into "MapleOrder" (reference, status, "contactName", "contactEmail", "contactPhone", "shippingAddress", "subtotalCents", "totalCents")
     values ($1, 'PAID', 'Jamie Customer', 'jamie@example.com', '+16135550100', '{}'::jsonb, $2, $2)
     returning id`,
    [reference, totalCents],
  );
  return result.rows[0].id;
}

function recordRefund(
  db: Awaited<ReturnType<typeof createMigratedTestDb>>,
  orderId: string,
  refundedCents: number,
  fullRefund: boolean,
  squareRefundId: string,
) {
  return db.query<RefundResult>("select * from record_order_refund($1, $2, $3, $4)", [orderId, refundedCents, fullRefund, squareRefundId]);
}

test("real Postgres: a partial refund moves the order to PARTIALLY_REFUNDED and tracks the exact amount", async () => {
  const db = await createMigratedTestDb(FULL_CHAIN);
  try {
    const orderId = await makeOrder(db, "MO-TEST-REFUND-PARTIAL");
    const result = await recordRefund(db, orderId, 400, false, "sq-refund-partial-1");
    assert.equal(result.rows[0].new_refunded_cents, 400);
    assert.equal(result.rows[0].new_status, "PARTIALLY_REFUNDED");
    assert.equal(result.rows[0].already_processed, false);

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

test("real Postgres: two separate partial refunds (different Square refund ids) accumulate correctly, never overwrite each other", async () => {
  const db = await createMigratedTestDb(FULL_CHAIN);
  try {
    const orderId = await makeOrder(db, "MO-TEST-REFUND-ACCUMULATE", 1000);
    await recordRefund(db, orderId, 300, false, "sq-refund-multi-1");
    const second = await recordRefund(db, orderId, 700, true, "sq-refund-multi-2");
    assert.equal(second.rows[0].new_refunded_cents, 1000, "both partial amounts must sum, not replace each other");
    assert.equal(second.rows[0].new_status, "REFUNDED");
  } finally {
    await db.close();
  }
});

test("real Postgres: THE DOUBLE-COUNT BUG THIS ROUND FOUND AND FIXED -- refund.created and refund.updated for the SAME Square refund id must only ever be recorded once", async () => {
  const db = await createMigratedTestDb(FULL_CHAIN);
  try {
    const orderId = await makeOrder(db, "MO-TEST-REFUND-SAME-ID-TWICE", 1000);

    // Simulates refund.created arriving with status already COMPLETED.
    const created = await recordRefund(db, orderId, 400, false, "sq-refund-same-id");
    assert.equal(created.rows[0].already_processed, false);
    assert.equal(created.rows[0].new_refunded_cents, 400);

    // Simulates refund.updated arriving moments later for the EXACT SAME refund id, also
    // COMPLETED -- a different webhook event_id (so the outer ProcessedWebhookEvent dedup alone
    // would NOT have caught this), but the identical underlying refund.
    const updated = await recordRefund(db, orderId, 400, false, "sq-refund-same-id");
    assert.equal(updated.rows[0].already_processed, true, "the second event for the same refund id must be recognized as already processed");
    assert.equal(updated.rows[0].order_reference, null, "no order data returned for an already-processed refund -- the caller must not send a second notification");

    const { rows } = await db.query<{ refundedCents: number; status: string }>(
      `select "refundedCents", status from "MapleOrder" where id = $1`,
      [orderId],
    );
    assert.equal(rows[0].refundedCents, 400, "refundedCents must still be 400, NOT 800 -- the bug this test guards against");
    assert.equal(rows[0].status, "PARTIALLY_REFUNDED");
  } finally {
    await db.close();
  }
});

test("real Postgres: a genuine webhook retry (same refund id redelivered a third time) is still a safe no-op", async () => {
  const db = await createMigratedTestDb(FULL_CHAIN);
  try {
    const orderId = await makeOrder(db, "MO-TEST-REFUND-TRIPLE-DELIVERY", 1000);
    await recordRefund(db, orderId, 1000, true, "sq-refund-retried");
    await recordRefund(db, orderId, 1000, true, "sq-refund-retried");
    const third = await recordRefund(db, orderId, 1000, true, "sq-refund-retried");
    assert.equal(third.rows[0].already_processed, true);

    const { rows } = await db.query<{ refundedCents: number }>(`select "refundedCents" from "MapleOrder" where id = $1`, [orderId]);
    assert.equal(rows[0].refundedCents, 1000, "three deliveries of the same refund id must still total exactly one refund's worth");
  } finally {
    await db.close();
  }
});

test("real Postgres: out-of-order events -- a later-arriving, SMALLER-amount duplicate attempt for an id already recorded never double-applies, regardless of amount", async () => {
  const db = await createMigratedTestDb(FULL_CHAIN);
  try {
    const orderId = await makeOrder(db, "MO-TEST-REFUND-OUT-OF-ORDER", 1000);
    await recordRefund(db, orderId, 600, false, "sq-refund-outoforder");
    // A hypothetical second delivery that (incorrectly, or due to a Square-side quirk) carries a
    // different amount for the SAME refund id -- the claim on squareRefundId fires before the
    // amount is ever applied a second time, so this must still be rejected as already_processed,
    // never silently applied with the new amount.
    const second = await recordRefund(db, orderId, 999, true, "sq-refund-outoforder");
    assert.equal(second.rows[0].already_processed, true);

    const { rows } = await db.query<{ refundedCents: number; status: string }>(
      `select "refundedCents", status from "MapleOrder" where id = $1`,
      [orderId],
    );
    assert.equal(rows[0].refundedCents, 600, "the original amount must stand; a same-id redelivery can never change it");
    assert.equal(rows[0].status, "PARTIALLY_REFUNDED", "must not have been pushed to REFUNDED by the rejected second call's isFullRefund=true");
  } finally {
    await db.close();
  }
});

test("real Postgres: a refund attempt on an order that was never PAID is a safe no-op, not an error -- but the refund id is still durably recorded", async () => {
  const db = await createMigratedTestDb(FULL_CHAIN);
  try {
    const orderId = await db.query<{ id: string }>(
      `insert into "MapleOrder" (reference, status, "contactName", "contactEmail", "contactPhone", "shippingAddress", "subtotalCents", "totalCents")
       values ('MO-TEST-REFUND-UNPAID', 'PENDING_PAYMENT', 'Jamie', 'jamie@example.com', '+16135550100', '{}'::jsonb, 1000, 1000)
       returning id`,
    );
    const result = await recordRefund(db, orderId.rows[0].id, 500, false, "sq-refund-unpaid-order");
    assert.equal(result.rows[0].order_reference, null);
    assert.equal(result.rows[0].already_processed, false);

    const { rows } = await db.query<{ status: string }>(`select status from "MapleOrder" where id = $1`, [orderId.rows[0].id]);
    assert.equal(rows[0].status, "PENDING_PAYMENT", "an unpaid order must never be marked refunded");

    // Re-delivering the SAME refund id again must still be recognized as already-seen, even
    // though the first call never actually touched MapleOrder (it was claimed before the UPDATE).
    const retried = await recordRefund(db, orderId.rows[0].id, 500, false, "sq-refund-unpaid-order");
    assert.equal(retried.rows[0].already_processed, true);
  } finally {
    await db.close();
  }
});

test("real Postgres: a second refund attempt (different refund id) after the order is ALREADY fully REFUNDED is a safe no-op", async () => {
  const db = await createMigratedTestDb(FULL_CHAIN);
  try {
    const orderId = await makeOrder(db, "MO-TEST-REFUND-ALREADY-DONE", 1000);
    await recordRefund(db, orderId, 1000, true, "sq-refund-done-1");

    const again = await recordRefund(db, orderId, 500, false, "sq-refund-done-2");
    assert.equal(again.rows[0].order_reference, null, "an already-fully-refunded order must reject further refund recording");
    assert.equal(again.rows[0].already_processed, false, "this is a genuinely new refund id, just rejected by the order's own status gate, not a duplicate");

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

test("real Postgres: two DIFFERENT orders refunding with the same-shaped (but distinct) Square refund ids never collide", async () => {
  const db = await createMigratedTestDb(FULL_CHAIN);
  try {
    const orderA = await makeOrder(db, "MO-TEST-REFUND-ORDER-A", 1000);
    const orderB = await makeOrder(db, "MO-TEST-REFUND-ORDER-B", 2000);
    await recordRefund(db, orderA, 400, false, "sq-refund-order-a");
    await recordRefund(db, orderB, 900, false, "sq-refund-order-b");

    const { rows: a } = await db.query<{ refundedCents: number }>(`select "refundedCents" from "MapleOrder" where id = $1`, [orderA]);
    const { rows: b } = await db.query<{ refundedCents: number }>(`select "refundedCents" from "MapleOrder" where id = $1`, [orderB]);
    assert.equal(a[0].refundedCents, 400);
    assert.equal(b[0].refundedCents, 900);
  } finally {
    await db.close();
  }
});
