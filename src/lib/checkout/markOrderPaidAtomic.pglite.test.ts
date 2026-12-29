import { test } from "node:test";
import assert from "node:assert/strict";
import { createMigratedTestDb } from "../server/pgliteTestHarness.ts";

// REAL-DB-DIRECT (local disposable instance) evidence for the three scenarios that
// fulfillOrder.integration.test.ts's own header documents as credentials-gated (requires a real
// remote Supabase project, RUN_LIVE_PAYMENT_INTEGRATION_TESTS=1, and isn't wired into `npm test`
// at all -- so it's never actually run in CI). Round 5C Final Completion Directive, Phase 1 item
// "duplicate payment prevention" and Phase 3's "duplicate events don't duplicate fulfillment" /
// "retry behavior is safe": this file closes that CI gap using the same disposable, real,
// in-process Postgres (@electric-sql/pglite) approach already proven by refundTracking.pglite.test.ts,
// applying the REAL migration SQL and calling the REAL mark_order_paid_and_sync_attempt() function
// directly (no RPC wrapper needed -- that's just Supabase's REST layer over the same SQL function
// this file calls with a plain query), including real row-level locking for the concurrency case.
// Nothing here moves real money or touches any real order -- the database is created fresh in
// memory for this test file and discarded when it ends.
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
];

interface MarkPaidResult {
  newly_paid: boolean;
  order_reference: string | null;
  contact_name: string | null;
  contact_email: string | null;
  total_cents: number | null;
  already_emailed: boolean | null;
}

async function makeOrder(db: Awaited<ReturnType<typeof createMigratedTestDb>>, reference: string, cents = 1000) {
  const result = await db.query<{ id: string }>(
    `insert into "MapleOrder"
       (reference, status, "contactName", "contactEmail", "contactPhone", "shippingAddress",
        "subtotalCents", "taxCents", "shippingCents", "totalCents", currency, "squareLocationId")
     values ($1, 'PENDING_PAYMENT', 'Test Synthetic', 'test-synthetic@example.invalid', '+16135550100',
             '{"province":"ON","country":"CA"}'::jsonb, $2, 0, 0, $2, 'CAD', 'L_TEST')
     returning id`,
    [reference, cents],
  );
  return result.rows[0].id;
}

async function makeAttempt(
  db: Awaited<ReturnType<typeof createMigratedTestDb>>,
  orderId: string,
  idempotencyKey: string,
  status: "CREATED" | "FAILED",
  failureReason: string | null = null,
) {
  await db.query(
    `insert into "PaymentAttempt" ("orderId", "idempotencyKey", status, "sourceType", "failureReason")
     values ($1, $2, $3, 'CARD', $4)`,
    [orderId, idempotencyKey, status, failureReason],
  );
}

function markPaid(
  db: Awaited<ReturnType<typeof createMigratedTestDb>>,
  args: { orderId: string; squareOrderId: string; squarePaymentId: string; rawResponse?: object; idempotencyKey?: string },
) {
  return db.query<MarkPaidResult>(
    `select * from mark_order_paid_and_sync_attempt($1, $2, $3, $4, $5)`,
    [
      args.orderId,
      args.squareOrderId,
      args.squarePaymentId,
      args.rawResponse ? JSON.stringify(args.rawResponse) : null,
      args.idempotencyKey ?? null,
    ],
  );
}

test("decline followed by a successful retry: the failed attempt stays failed, the retry's own attempt becomes SUCCEEDED", async () => {
  // Real route.ts inserts a BRAND NEW PaymentAttempt row (its own fresh idempotencyKey) on every
  // POST to /api/checkout/pay -- a retry after a decline is never the SAME row updated in place.
  // markOrderPaidAndNotify is always called with that retry POST's own idempotencyKey (route.ts:578),
  // so mark_order_paid_and_sync_attempt takes its idempotencyKey-scoped branch, which correctly
  // touches ONLY the retry's own attempt row -- the earlier declined attempt is left exactly as
  // FAILED, which is correct (it genuinely was a failed charge, not the one that succeeded).
  // A single-attempt-row version of this scenario (no idempotencyKey passed, relying on the
  // RPC's "any still-CREATED attempt" webhook-only fallback) does not match how this route is
  // ever actually called for a synchronous retry, and was the original, never-executed version of
  // this test's mistaken premise -- corrected here.
  const db = await createMigratedTestDb(FULL_CHAIN);
  const orderId = await makeOrder(db, "MO-TEST-PGLITE-DECLINE");
  await makeAttempt(db, orderId, "test-idem-decline-1", "FAILED", "Card declined (synthetic)");
  await makeAttempt(db, orderId, "test-idem-decline-2", "CREATED");

  await markPaid(db, {
    orderId,
    squareOrderId: "sq-order-pglite-1",
    squarePaymentId: "sq-payment-pglite-1",
    rawResponse: { test: "retry success" },
    idempotencyKey: "test-idem-decline-2",
  });

  const { rows: orderRows } = await db.query<{ status: string }>(`select status from "MapleOrder" where id = $1`, [orderId]);
  const { rows: attemptRows } = await db.query<{ idempotencyKey: string; status: string; failureReason: string | null }>(
    `select "idempotencyKey", status, "failureReason" from "PaymentAttempt" where "orderId" = $1 order by "idempotencyKey"`,
    [orderId],
  );

  assert.equal(orderRows[0].status, "PAID");
  const failedAttempt = attemptRows.find((a) => a.idempotencyKey === "test-idem-decline-1")!;
  const retryAttempt = attemptRows.find((a) => a.idempotencyKey === "test-idem-decline-2")!;
  assert.equal(failedAttempt.status, "FAILED", "the original declined attempt must stay FAILED, not get swept up by the retry's success");
  assert.equal(retryAttempt.status, "SUCCEEDED");
  assert.equal(retryAttempt.failureReason, null);
  await db.close();
});

test("duplicate webhook delivery for an already-PAID order is a safe no-op", async () => {
  const db = await createMigratedTestDb(FULL_CHAIN);
  const orderId = await makeOrder(db, "MO-TEST-PGLITE-DUPWEBHOOK");
  await makeAttempt(db, orderId, "test-idem-dup", "CREATED");

  await markPaid(db, { orderId, squareOrderId: "sq-order-pglite-2", squarePaymentId: "sq-payment-pglite-2" });
  const { rows: afterFirst } = await db.query<{ updatedAt: Date }>(`select "updatedAt" from "MapleOrder" where id = $1`, [orderId]);

  // Simulates a second webhook delivery for the same payment (e.g. payment.created then
  // payment.updated, or a genuine retry) arriving after the order is already PAID.
  const second = await markPaid(db, { orderId, squareOrderId: "sq-order-pglite-2", squarePaymentId: "sq-payment-pglite-2" });
  const { rows: afterSecond } = await db.query<{ status: string; updatedAt: Date }>(
    `select status, "updatedAt" from "MapleOrder" where id = $1`,
    [orderId],
  );

  assert.equal(second.rows[0].newly_paid, false, "a second delivery for an already-PAID order must not report a fresh transition");
  assert.equal(afterSecond[0].status, "PAID");
  // The second call's UPDATE (status != 'PAID') must match zero rows, leaving updatedAt exactly
  // as the first call left it. pg/pglite returns a real Date object for timestamptz, not a
  // string -- comparing by .getTime() (two distinct Date instances for the same instant are
  // never === or Object.is-equal, which assert.equal uses for non-primitives).
  assert.equal(afterSecond[0].updatedAt.getTime(), afterFirst[0].updatedAt.getTime());
  await db.close();
});

test("two concurrent callbacks for the same order never both win the transition", async () => {
  const db = await createMigratedTestDb(FULL_CHAIN);
  const orderId = await makeOrder(db, "MO-TEST-PGLITE-CONCURRENT");
  await makeAttempt(db, orderId, "test-idem-concurrent", "CREATED");

  // Simulates the synchronous /pay response path and the webhook path both learning about the
  // same successful payment at nearly the same time -- fired as genuinely parallel queries
  // against the SAME real Postgres instance (real row-level locking, not a JS-level simulation),
  // not sequential awaits.
  const [a, b] = await Promise.all([
    markPaid(db, { orderId, squareOrderId: "sq-order-pglite-3", squarePaymentId: "sq-payment-pglite-3", rawResponse: { source: "sync_pay_response" } }),
    markPaid(db, { orderId, squareOrderId: "sq-order-pglite-3", squarePaymentId: "sq-payment-pglite-3", rawResponse: { source: "webhook" } }),
  ]);

  const winners = [a.rows[0]?.newly_paid, b.rows[0]?.newly_paid].filter(Boolean);
  assert.equal(winners.length, 1, "exactly one of the two concurrent callbacks must win the PAID transition");

  const { rows: orderRows } = await db.query<{ status: string }>(`select status from "MapleOrder" where id = $1`, [orderId]);
  const { rows: attemptRows } = await db.query<{ status: string }>(`select status from "PaymentAttempt" where "orderId" = $1`, [orderId]);
  assert.equal(orderRows[0].status, "PAID");
  assert.equal(attemptRows[0].status, "SUCCEEDED");
  await db.close();
});

test("an order that never existed returns newly_paid=false rather than erroring", async () => {
  const db = await createMigratedTestDb(FULL_CHAIN);
  const { rows } = await markPaid(db, {
    orderId: "00000000-0000-0000-0000-000000000000",
    squareOrderId: "sq-order-nonexistent",
    squarePaymentId: "sq-payment-nonexistent",
  });
  assert.equal(rows[0].newly_paid, false);
  await db.close();
});
