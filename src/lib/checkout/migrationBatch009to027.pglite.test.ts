import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";
import { createProductionBaselineDb, applyMigration } from "../server/pgliteTestHarness.ts";

// REAL-DB-DIRECT (local disposable instance) rehearsal of the outstanding Production migration
// batch, per the 2026-12-22 Phase 2 directive: "rehearse 009-027 individually and sequentially"
// against "the exact Production starting state through migration 008" -- NOT a fresh/empty schema.
// `before()` builds that starting state ONCE (fixtures/productionBaselineThroughMigration008.sql +
// a real replay of 001-008 from disk); every test below applies exactly one more migration on top
// of whatever the previous test left behind, in file order -- tests in a node:test file run
// sequentially by default, which this relies on.
//
// Each test checks what's realistic to check in this sandbox for that migration: schema/function
// existence, grants (service_role only, never anon/authenticated), and -- for 011, 021, and 024
// specifically, called out in the directive -- real synthetic data moving through the exact
// behavior change each one makes. Idempotency (safe to apply twice) is checked wherever a
// migration's own header claims it, since that claim is a testable fact, not a given.
//
// Round 3C added a 028 test below (order notes) on top of this same running db, past the file's
// own 009-to-027 name -- left unrenamed rather than cascading the rename through package.json and
// the two docs that already reference this exact filename.

let db: PGlite;

before(async () => {
  db = await createProductionBaselineDb();
});

after(async () => {
  await db.close();
});

// "postgres" (the function owner in this harness, same as the migration-runner role in real
// Supabase) always appears here regardless of any REVOKE statement -- Postgres grants an owner
// full implicit privileges on their own objects, and information_schema.routine_privileges
// reports that as a real row. That's correct Postgres behavior, not a gap: the owner role is never
// reachable by a customer request either way. Filtered out so assertions can focus on what
// actually matters here -- which customer-facing roles (anon/authenticated/public) can call this.
async function grantees(fn: string): Promise<string[]> {
  const { rows } = await db.query<{ grantee: string }>(
    `select distinct grantee from information_schema.routine_privileges
     where routine_name = $1 and privilege_type = 'EXECUTE'`,
    [fn],
  );
  return rows.map((r) => r.grantee).filter((g) => g !== "postgres").sort();
}

async function overloadCount(fn: string): Promise<number> {
  const { rows } = await db.query<{ n: string }>(`select count(*)::text as n from pg_proc where proname = $1`, [fn]);
  return Number(rows[0].n);
}

test("009: revokes PUBLIC/anon/authenticated EXECUTE on mark_order_paid_and_sync_attempt, service_role keeps it", async () => {
  await applyMigration(db, "009_restrict_payment_function_permissions.sql");
  assert.deepEqual(await grantees("mark_order_paid_and_sync_attempt"), ["service_role"]);
  assert.equal(await overloadCount("mark_order_paid_and_sync_attempt"), 1, "009 must not create a second overload");
});

test("010: ChitChatsShippingQuote is created, deny-all RLS, no app code touches it yet", async () => {
  await applyMigration(db, "010_chit_chats_shipping_quotes.sql");
  const { rows } = await db.query<{ relrowsecurity: boolean }>(
    `select relrowsecurity from pg_class where relname = 'ChitChatsShippingQuote'`,
  );
  assert.equal(rows[0].relrowsecurity, true);
  const { rows: policies } = await db.query(`select * from pg_policies where tablename = 'ChitChatsShippingQuote'`);
  assert.equal(policies.length, 0, "deny-all means zero policies, not a permissive one");
  // Idempotency claim in the file's own prose ("create table if not exists") -- verify directly.
  await applyMigration(db, "010_chit_chats_shipping_quotes.sql");
});

test("011: checkoutAttemptId column + partial unique index -- the live code/schema gap", async () => {
  // Baseline-through-008 has real existing MapleOrder rows in Production (confirmed via a live
  // row-count query, 2026-12-22: 4 orders) -- simulate one here to prove the ADD COLUMN is truly
  // additive and doesn't disturb a pre-existing row.
  const pre = await db.query<{ id: string }>(
    `insert into "MapleOrder" (reference, status, "contactName", "contactEmail", "contactPhone", "shippingAddress", "subtotalCents", "totalCents")
     values ('MO-PRE-011', 'PAID', 'Existing Customer', 'existing@example.com', '+16135550100', '{}'::jsonb, 1000, 1000)
     returning id`,
  );
  const preOrderId = pre.rows[0].id;

  await applyMigration(db, "011_checkout_attempt_id.sql");

  const { rows: col } = await db.query<{ checkoutAttemptId: string | null }>(
    `select "checkoutAttemptId" from "MapleOrder" where id = $1`,
    [preOrderId],
  );
  assert.equal(col[0].checkoutAttemptId, null, "pre-existing row must get NULL, not an error, not a fabricated value");

  // The partial unique index must allow unlimited NULLs (every pre-migration order) but reject a
  // real duplicate once two orders DO set the same checkoutAttemptId -- this is the exact
  // constraint the deployed /api/checkout/pay code relies on for its "reuse existing order for
  // this attempt" lookup to be safe under a race.
  await db.query(`insert into "MapleOrder" (reference, status, "contactName", "contactEmail", "contactPhone", "shippingAddress", "subtotalCents", "totalCents") values ('MO-NULL-1', 'PENDING_PAYMENT', 'A', 'a@example.com', '+1', '{}'::jsonb, 100, 100)`);
  await db.query(`insert into "MapleOrder" (reference, status, "contactName", "contactEmail", "contactPhone", "shippingAddress", "subtotalCents", "totalCents") values ('MO-NULL-2', 'PENDING_PAYMENT', 'B', 'b@example.com', '+1', '{}'::jsonb, 100, 100)`);
  await db.query(`update "MapleOrder" set "checkoutAttemptId" = 'attempt-abc' where reference = 'MO-NULL-1'`);
  await assert.rejects(
    db.query(`update "MapleOrder" set "checkoutAttemptId" = 'attempt-abc' where reference = 'MO-NULL-2'`),
    /duplicate key value violates unique constraint/,
    "two different orders must never be able to share one checkoutAttemptId",
  );

  // Idempotency claim ("add column if not exists" / "create unique index if not exists").
  await applyMigration(db, "011_checkout_attempt_id.sql");
});

test("012: in-place fix to mark_order_paid_and_sync_attempt, same 4-arg signature, grants untouched", async () => {
  const before = await grantees("mark_order_paid_and_sync_attempt");
  await applyMigration(db, "012_scope_payment_reconciliation_to_in_flight_attempt.sql");
  assert.deepEqual(await grantees("mark_order_paid_and_sync_attempt"), before, "CREATE OR REPLACE with an unchanged signature must not touch grants");
  assert.equal(await overloadCount("mark_order_paid_and_sync_attempt"), 1);
});

test("013: new 5-arg overload replaces the 4-arg one; old overload fully gone, new one correctly locked down", async () => {
  await applyMigration(db, "013_scope_payment_reconciliation_by_idempotency_key.sql");
  assert.equal(await overloadCount("mark_order_paid_and_sync_attempt"), 1, "013 drops the 4-arg overload first -- must never leave two live overloads behind");
  assert.deepEqual(await grantees("mark_order_paid_and_sync_attempt"), ["service_role"]);
});

test("014: fulfillment lifecycle columns + MapleOrderFulfillmentEvent + transition function, all additive", async () => {
  const { rows: orderCountBefore } = await db.query<{ n: string }>(`select count(*)::text as n from "MapleOrder"`);
  await applyMigration(db, "014_order_fulfillment_status.sql");
  const { rows: orderCountAfter } = await db.query<{ n: string }>(`select count(*)::text as n from "MapleOrder"`);
  assert.equal(orderCountAfter[0].n, orderCountBefore[0].n, "adding nullable columns must never drop or duplicate existing rows");
  assert.deepEqual(await grantees("transition_order_fulfillment_status"), ["service_role"]);
  assert.deepEqual(await grantees("mark_order_paid_and_sync_attempt"), ["service_role"], "re-creating this function (same 5-arg signature) must preserve its grants");
});

test("015: MapleOrderShippingQuote created, deny-all RLS, additive", async () => {
  await applyMigration(db, "015_order_shipping_quote.sql");
  const { rows } = await db.query<{ relrowsecurity: boolean }>(
    `select relrowsecurity from pg_class where relname = 'MapleOrderShippingQuote'`,
  );
  assert.equal(rows[0].relrowsecurity, true);
});

test("016: squareOrderCreationClaimedAt + claim_square_order_creation, locked to service_role", async () => {
  await applyMigration(db, "016_square_order_creation_claim.sql");
  assert.deepEqual(await grantees("claim_square_order_creation"), ["service_role"]);
});

test("017: transition_order_fulfillment_status return shape grows by 2 columns, old caller shape still works", async () => {
  await applyMigration(db, "017_fulfillment_transition_flag.sql");
  assert.equal(await overloadCount("transition_order_fulfillment_status"), 1, "DROP+CREATE must not leave the old 3-column-return overload behind");
  assert.deepEqual(await grantees("transition_order_fulfillment_status"), ["service_role"]);
  // The real admin route (src/app/api/admin/orders/[reference]/fulfillment/route.ts) destructures
  // success/error/new_status by NAME -- confirm that named access still works unmodified even
  // though the function now also returns transitioned/event_id.
  const order = await db.query<{ id: string }>(
    `insert into "MapleOrder" (reference, status, "contactName", "contactEmail", "contactPhone", "shippingAddress", "subtotalCents", "totalCents")
     values ('MO-017', 'PAID', 'C', 'c@example.com', '+1', '{"fulfillmentMethod":"pickup"}'::jsonb, 100, 100) returning id`,
  );
  const { rows } = await db.query<{ success: boolean; error: string | null; new_status: string; transitioned: boolean; event_id: string | null }>(
    `select * from transition_order_fulfillment_status($1, 'AWAITING_PRODUCTION')`,
    [order.rows[0].id],
  );
  assert.equal(rows[0].success, true);
  assert.equal(rows[0].new_status, "AWAITING_PRODUCTION");
  assert.equal(rows[0].transitioned, true);
  assert.ok(rows[0].event_id, "a real transition must return a claimable event id");
});

test("018: notification-outbox columns on MapleOrderFulfillmentEvent, additive, dormant until the app flag is set", async () => {
  await applyMigration(db, "018_fulfillment_notification_outbox.sql");
  const { rows } = await db.query<{ column_name: string }>(
    `select column_name from information_schema.columns where table_name = 'MapleOrderFulfillmentEvent' and column_name = 'notifiedAt'`,
  );
  assert.equal(rows.length, 1);
});

test("019: postage-purchase-claim columns on MapleOrderShippingQuote, additive", async () => {
  await applyMigration(db, "019_postage_purchase_claim.sql");
  const { rows } = await db.query<{ column_name: string }>(
    `select column_name from information_schema.columns where table_name = 'MapleOrderShippingQuote' and column_name = 'postagePurchaseState'`,
  );
  assert.equal(rows.length, 1);
});

test("020: search_path pinned on the 3 existing payment/fulfillment functions, config-only", async () => {
  await applyMigration(db, "020_pin_function_search_path.sql");
  const { rows } = await db.query<{ proconfig: string[] | null }>(
    `select proconfig from pg_proc where proname = 'mark_order_paid_and_sync_attempt'`,
  );
  assert.ok(rows[0].proconfig?.some((c) => c.startsWith("search_path=")), "020 must actually set search_path, not just claim to");
});

test("021: widens MapleOrder status constraint (superset, not a narrowing) -- existing rows unaffected", async () => {
  // Real pre-existing order with a pre-021 status value, inserted BEFORE 021 runs.
  const pre = await db.query<{ id: string; status: string }>(
    `insert into "MapleOrder" (reference, status, "contactName", "contactEmail", "contactPhone", "shippingAddress", "subtotalCents", "totalCents")
     values ('MO-PRE-021', 'CANCELLED', 'D', 'd@example.com', '+1', '{}'::jsonb, 100, 100) returning id, status`,
  );

  await applyMigration(db, "021_refund_tracking.sql");

  const { rows: after } = await db.query<{ status: string; refundedCents: number }>(
    `select status, "refundedCents" from "MapleOrder" where id = $1`,
    [pre.rows[0].id],
  );
  assert.equal(after[0].status, "CANCELLED", "021's constraint swap must not change any existing row's status value");
  assert.equal(after[0].refundedCents, 0, "the new column's default must apply retroactively, not leave existing rows NULL");

  // The new values must now be accepted (this is the whole point of 021), and the old ones must
  // still be accepted too -- proving the new constraint is a strict superset, not a replacement.
  for (const s of ["PENDING_PAYMENT", "PAID", "PAYMENT_FAILED", "CANCELLED", "PARTIALLY_REFUNDED", "REFUNDED"]) {
    await db.query(`update "MapleOrder" set status = $1 where id = $2`, [s, pre.rows[0].id]);
  }
  await assert.rejects(
    db.query(`update "MapleOrder" set status = 'NOT_A_REAL_STATUS' where id = $1`, [pre.rows[0].id]),
    /violates check constraint/,
  );

  assert.deepEqual(await grantees("record_order_refund"), ["service_role"]);
});

test("022: two new indexes on MapleOrder, zero behavior change", async () => {
  await applyMigration(db, "022_maple_order_square_id_indexes.sql");
  const { rows } = await db.query<{ indexname: string }>(
    `select indexname from pg_indexes where tablename = 'MapleOrder' and indexname in ('MapleOrder_squareOrderId_idx', 'MapleOrder_squarePaymentId_idx')`,
  );
  assert.equal(rows.length, 2);
});

test("023: ProcessedSquareRefund + record_order_refund grows to 4 args, dedupes a genuine double-delivery", async () => {
  await applyMigration(db, "023_refund_idempotency_by_square_refund_id.sql");
  assert.equal(await overloadCount("record_order_refund"), 1, "the old 3-arg overload must be gone, not just shadowed");

  const order = await db.query<{ id: string }>(
    `insert into "MapleOrder" (reference, status, "contactName", "contactEmail", "contactPhone", "shippingAddress", "subtotalCents", "totalCents")
     values ('MO-023', 'PAID', 'E', 'e@example.com', '+1', '{}'::jsonb, 2000, 2000) returning id`,
  );
  const first = await db.query<{ new_refunded_cents: number }>(
    `select new_refunded_cents from record_order_refund($1, 500, false, 'sq-refund-dup-1')`,
    [order.rows[0].id],
  );
  assert.equal(first.rows[0].new_refunded_cents, 500);
  // Simulates Square delivering refund.created AND refund.updated for the SAME refund -- both
  // naming the same squareRefundId. Without 023 this is exactly how one $5 refund becomes $10.
  const second = await db.query<{ new_refunded_cents: number | null }>(
    `select new_refunded_cents from record_order_refund($1, 500, false, 'sq-refund-dup-1')`,
    [order.rows[0].id],
  );
  assert.equal(second.rows[0].new_refunded_cents, null, "a second delivery of the SAME refund id must not re-apply the amount");
  const { rows: finalAmount } = await db.query<{ refundedCents: number }>(`select "refundedCents" from "MapleOrder" where id = $1`, [order.rows[0].id]);
  assert.equal(finalAmount[0].refundedCents, 500, "must stay 500, never 1000, after the duplicate delivery");
});

test("024: RateLimitBucket + check_rate_limit -- signature matches the real app's call site exactly", async () => {
  await applyMigration(db, "024_rate_limit_bucket.sql");
  assert.deepEqual(await grantees("check_rate_limit"), ["service_role"]);

  // src/lib/server/rateLimit.ts calls supabaseAdmin.rpc("check_rate_limit", { p_key, p_max_count,
  // p_window_seconds }) -- exactly 3 named args, relying on p_now's default. Confirm that exact
  // call shape works, then confirm the limit itself actually trips on the 4th call within a window.
  for (let i = 1; i <= 3; i++) {
    const { rows } = await db.query<{ allowed: boolean; current_count: number }>(
      `select * from check_rate_limit($1, $2, $3)`,
      ["contact-form:203.0.113.5", 3, 60],
    );
    assert.equal(rows[0].allowed, true, `call ${i} of 3 must be allowed`);
    assert.equal(rows[0].current_count, i);
  }
  const { rows: fourth } = await db.query<{ allowed: boolean }>(`select * from check_rate_limit($1, $2, $3)`, ["contact-form:203.0.113.5", 3, 60]);
  assert.equal(fourth[0].allowed, false, "the 4th call within the same window must be rejected, matching maxCount=3");

  const { rows: otherKey } = await db.query<{ allowed: boolean }>(`select * from check_rate_limit($1, $2, $3)`, ["contact-form:198.51.100.9", 3, 60]);
  assert.equal(otherKey[0].allowed, true, "a different key must have its own independent bucket");
});

test("025: FormSubmissionIdempotency rejects a real duplicate idempotencyKey", async () => {
  await applyMigration(db, "025_form_submission_idempotency.sql");
  await db.query(`insert into "FormSubmissionIdempotency" ("idempotencyKey", "formType") values ('key-1', 'contact')`);
  await assert.rejects(
    db.query(`insert into "FormSubmissionIdempotency" ("idempotencyKey", "formType") values ('key-1', 'contact')`),
    /duplicate key value/,
  );
  await assert.rejects(
    db.query(`insert into "FormSubmissionIdempotency" ("idempotencyKey", "formType") values ('key-2', 'quote')`),
    /violates check constraint/,
    "formType is constrained to contact/appointment only -- 'quote' has its own separate QuoteRequest.idempotencyKey mechanism",
  );
});

test("026: notifiedAt/applied on ProcessedSquareRefund, record_order_refund grows to new 4-outcome shape, old grants re-asserted", async () => {
  await applyMigration(db, "026_refund_notification_retry.sql");
  assert.equal(await overloadCount("record_order_refund"), 1);
  assert.deepEqual(await grantees("record_order_refund"), ["service_role"]);
  assert.deepEqual(await grantees("mark_square_refund_notified"), ["service_role"]);
});

test("027: rls_auto_enable() grant revocation -- documented local-only limitation, not a migration defect", async () => {
  await assert.rejects(
    applyMigration(db, "027_revoke_public_rls_auto_enable.sql"),
    /function public\.rls_auto_enable\(\) does not exist/,
    "027 only works where Supabase's own platform function already exists -- this bare PGlite instance genuinely doesn't have it, same documented gap as the first full-batch rehearsal",
  );
});

test("028: orderNotes column on MapleOrder, additive, optional, length-capped at 500", async () => {
  const pre = await db.query<{ id: string }>(
    `insert into "MapleOrder" (reference, status, "contactName", "contactEmail", "contactPhone", "shippingAddress", "subtotalCents", "totalCents")
     values ('MO-PRE-028', 'PAID', 'Pre Existing', 'pre028@example.com', '+1', '{}'::jsonb, 100, 100) returning id`,
  );

  await applyMigration(db, "028_order_notes.sql");

  const { rows: preAfter } = await db.query<{ orderNotes: string | null }>(
    `select "orderNotes" from "MapleOrder" where id = $1`,
    [pre.rows[0].id],
  );
  assert.equal(preAfter[0].orderNotes, null, "a pre-existing row must get NULL, not an error, not a fabricated value");

  await db.query(`update "MapleOrder" set "orderNotes" = 'Please leave at the back door.' where id = $1`, [pre.rows[0].id]);
  const { rows: updated } = await db.query<{ orderNotes: string | null }>(
    `select "orderNotes" from "MapleOrder" where id = $1`,
    [pre.rows[0].id],
  );
  assert.equal(updated[0].orderNotes, "Please leave at the back door.");

  await assert.rejects(
    db.query(`update "MapleOrder" set "orderNotes" = $1 where id = $2`, ["x".repeat(501), pre.rows[0].id]),
    /violates check constraint "MapleOrder_orderNotes_length_check"/,
    "the database's own cap must reject text past 500 chars even if the app-level check were ever bypassed",
  );
  await db.query(`update "MapleOrder" set "orderNotes" = $1 where id = $2`, ["x".repeat(500), pre.rows[0].id]);

  // Idempotency claim ("add column if not exists").
  await applyMigration(db, "028_order_notes.sql");
});

test("029: four supplier-reference columns on MapleOrderLine, additive, every existing/new row stays null until the export script resolves them", async () => {
  const order = await db.query<{ id: string }>(
    `insert into "MapleOrder" (reference, status, "contactName", "contactEmail", "contactPhone", "shippingAddress", "subtotalCents", "totalCents")
     values ('MO-PRE-029', 'PAID', 'Pre Existing', 'pre029@example.com', '+1', '{}'::jsonb, 100, 100) returning id`,
  );
  const line = await db.query<{ id: string }>(
    `insert into "MapleOrderLine" ("orderId", "cartItemId", "productName", "categorySlug", quantity, "unitPriceCents", "lineTotalCents")
     values ($1, 'item-pre-029', 'Test Product', 'apparel', 1, 100, 100) returning id`,
    [order.rows[0].id],
  );

  await applyMigration(db, "029_order_line_supplier_reference.sql");

  const { rows: preAfter } = await db.query<{ supplierCode: string | null; supplierName: string | null }>(
    `select "supplierCode", "supplierName" from "MapleOrderLine" where id = $1`,
    [line.rows[0].id],
  );
  assert.equal(preAfter[0].supplierCode, null, "a pre-existing line must get NULL, not a fabricated supplier reference");
  assert.equal(preAfter[0].supplierName, null);

  await db.query(
    `update "MapleOrderLine" set "supplierCode" = 'SANMAR', "supplierName" = 'SanMar Canada', "supplierProductReference" = 'PC61', "supplierSku" = 'PC61-NAVY-L' where id = $1`,
    [line.rows[0].id],
  );
  const { rows: updated } = await db.query<{ supplierSku: string | null }>(`select "supplierSku" from "MapleOrderLine" where id = $1`, [line.rows[0].id]);
  assert.equal(updated[0].supplierSku, "PC61-NAVY-L");

  // Idempotency claim ("add column if not exists").
  await applyMigration(db, "029_order_line_supplier_reference.sql");
});

test("030/031: service_role's table-level grants are actually present (REAL-DB-DIRECT enforcement is separately confirmed in paymentTableGrants.pglite.test.ts)", async () => {
  await applyMigration(db, "030_grant_service_role_table_privileges_for_refund_and_rate_limit.sql");
  await applyMigration(db, "031_systematic_service_role_table_grants.sql");

  const { rows } = await db.query<{ table_name: string; privilege_type: string }>(
    `select table_name, privilege_type from information_schema.role_table_grants
     where grantee = 'service_role' and table_schema = 'public'
       and table_name in ('MapleOrder', 'MapleOrderLine', 'PaymentAttempt', 'ProcessedWebhookEvent',
                           'ChitChatsShippingQuote', 'MapleOrderFulfillmentEvent', 'MapleOrderShippingQuote',
                           'ProcessedSquareRefund', 'RateLimitBucket')`,
  );
  const byTable = new Map<string, Set<string>>();
  for (const r of rows) {
    if (!byTable.has(r.table_name)) byTable.set(r.table_name, new Set());
    byTable.get(r.table_name)!.add(r.privilege_type);
  }
  const expectSub = (table: string, verbs: string[]) => {
    const got = byTable.get(table) ?? new Set();
    for (const v of verbs) assert.ok(got.has(v), `service_role must have ${v} on ${table}, has: ${[...got].join(", ")}`);
  };
  expectSub("MapleOrder", ["SELECT", "INSERT", "UPDATE", "DELETE"]);
  expectSub("MapleOrderLine", ["SELECT", "INSERT"]);
  expectSub("PaymentAttempt", ["SELECT", "INSERT", "UPDATE"]);
  expectSub("ProcessedWebhookEvent", ["SELECT", "INSERT", "UPDATE"]);
  expectSub("ChitChatsShippingQuote", ["SELECT", "INSERT", "UPDATE", "DELETE"]);
  expectSub("MapleOrderFulfillmentEvent", ["SELECT", "INSERT", "UPDATE"]);
  expectSub("MapleOrderShippingQuote", ["SELECT", "INSERT", "UPDATE"]);
  expectSub("ProcessedSquareRefund", ["SELECT", "INSERT", "UPDATE"]);
  expectSub("RateLimitBucket", ["SELECT", "INSERT", "UPDATE"]);
});

test("032: processedSuccessfully column on ProcessedWebhookEvent -- existing rows backfill to true, new rows default to false", async () => {
  const pre = await db.query<{ id: string }>(
    `insert into "ProcessedWebhookEvent" ("squareEventId", "eventType", payload) values ('evt-pre-032', 'payment.updated', '{}'::jsonb) returning id`,
  );

  await applyMigration(db, "032_webhook_event_processed_successfully.sql");

  const { rows: preAfter } = await db.query<{ processedSuccessfully: boolean }>(
    `select "processedSuccessfully" from "ProcessedWebhookEvent" where id = $1`,
    [pre.rows[0].id],
  );
  assert.equal(preAfter[0].processedSuccessfully, true, "a pre-existing, already-delivered event really did succeed -- must backfill to true, not false");

  const post = await db.query<{ id: string }>(
    `insert into "ProcessedWebhookEvent" ("squareEventId", "eventType", payload) values ('evt-post-032', 'refund.updated', '{}'::jsonb) returning id`,
  );
  const { rows: postAfter } = await db.query<{ processedSuccessfully: boolean }>(
    `select "processedSuccessfully" from "ProcessedWebhookEvent" where id = $1`,
    [post.rows[0].id],
  );
  assert.equal(postAfter[0].processedSuccessfully, false, "a NEW row from this point forward must default to false until the webhook route explicitly marks it true");

  await db.query(`update "ProcessedWebhookEvent" set "processedSuccessfully" = true where id = $1`, [post.rows[0].id]);
  const { rows: marked } = await db.query<{ processedSuccessfully: boolean }>(
    `select "processedSuccessfully" from "ProcessedWebhookEvent" where id = $1`,
    [post.rows[0].id],
  );
  assert.equal(marked[0].processedSuccessfully, true);
});

test("033: UnmatchedPaymentEvent table -- shape, unique constraint, and service_role grants", async () => {
  await applyMigration(db, "033_unmatched_payment_events.sql");

  const inserted = await db.query<{ id: string; status: string; "checkCount": number }>(
    `insert into "UnmatchedPaymentEvent" ("squarePaymentId", "paymentStatus", source)
     values ('sq-pay-033-test', 'COMPLETED', 'webhook')
     returning id, status, "checkCount"`,
  );
  assert.equal(inserted.rows[0].status, "unresolved", "must default to unresolved");
  assert.equal(inserted.rows[0].checkCount, 1, "must default checkCount to 1");

  await assert.rejects(
    () => db.query(`insert into "UnmatchedPaymentEvent" ("squarePaymentId", "paymentStatus") values ('sq-pay-033-test', 'COMPLETED')`),
    /duplicate key|unique/i,
    "squarePaymentId must be unique -- this tracks a payment's match status, not a delivery",
  );

  await assert.rejects(
    () => db.query(`insert into "UnmatchedPaymentEvent" ("squarePaymentId", "paymentStatus", status) values ('sq-pay-033-other', 'COMPLETED', 'bogus_status')`),
    /check constraint/i,
  );

  const grants = await db.query<{ privilege_type: string }>(
    `select privilege_type from information_schema.role_table_grants where table_name = 'UnmatchedPaymentEvent' and grantee = 'service_role'`,
  );
  const privileges = new Set(grants.rows.map((r) => r.privilege_type));
  for (const v of ["SELECT", "INSERT", "UPDATE"]) {
    assert.ok(privileges.has(v), `service_role must have ${v} on UnmatchedPaymentEvent, has: ${[...privileges].join(", ")}`);
  }
  assert.ok(!privileges.has("DELETE"), "service_role must NOT have DELETE on UnmatchedPaymentEvent -- investigation records are never deleted by application code");
});

test("034: UnmatchedRefundEvent table -- shape and unique constraint", async () => {
  await applyMigration(db, "034_refund_reconciliation_and_run_lock.sql");

  const inserted = await db.query<{ id: string; status: string }>(
    `insert into "UnmatchedRefundEvent" ("squareRefundId", "squarePaymentId", "refundStatus")
     values ('sq-refund-034-test', 'sq-pay-034-test', 'COMPLETED')
     returning id, status`,
  );
  assert.equal(inserted.rows[0].status, "unresolved");

  await assert.rejects(
    () => db.query(`insert into "UnmatchedRefundEvent" ("squareRefundId", "squarePaymentId", "refundStatus") values ('sq-refund-034-test', 'sq-pay-034-other', 'COMPLETED')`),
    /duplicate key|unique/i,
  );

  const grants = await db.query<{ privilege_type: string }>(
    `select privilege_type from information_schema.role_table_grants where table_name = 'UnmatchedRefundEvent' and grantee = 'service_role'`,
  );
  const privileges = new Set(grants.rows.map((r) => r.privilege_type));
  for (const v of ["SELECT", "INSERT", "UPDATE"]) assert.ok(privileges.has(v));
  assert.ok(!privileges.has("DELETE"));
});

test("034: claim_reconciliation_run -- fresh claim succeeds, a second immediate claim is blocked, self-heals once stale", async () => {
  const first = await db.query<{ claimed: boolean; run_id: string }>(
    `select * from claim_reconciliation_run('payments', now() - interval '2 hours', now(), 600)`,
  );
  assert.equal(first.rows[0].claimed, true, "first claim of this kind must succeed");
  const firstRunId = first.rows[0].run_id;

  const second = await db.query<{ claimed: boolean; run_id: string }>(
    `select * from claim_reconciliation_run('payments', now() - interval '2 hours', now(), 600)`,
  );
  assert.equal(second.rows[0].claimed, false, "a second claim while the first is still within its staleness window must be blocked");
  assert.equal(second.rows[0].run_id, firstRunId, "must report the SAME still-running run, not a new one");

  const otherKind = await db.query<{ claimed: boolean; run_id: string }>(
    `select * from claim_reconciliation_run('refunds', now() - interval '2 hours', now(), 600)`,
  );
  assert.equal(otherKind.rows[0].claimed, true, "a DIFFERENT kind ('refunds') must not be blocked by 'payments' holding its own running claim");
  // Clean up -- otherwise this dangling 'refunds' claim would block/confuse later tests in this
  // file that also exercise the 'refunds' kind.
  await db.query(`update "PaymentReconciliationRun" set status = 'completed', "completedAt" = now() where id = $1`, [otherKind.rows[0].run_id]);

  // Completing the first run must free the lock for a brand new claim of the same kind.
  await db.query(`update "PaymentReconciliationRun" set status = 'completed', "completedAt" = now() where id = $1`, [firstRunId]);
  const afterComplete = await db.query<{ claimed: boolean; run_id: string }>(
    `select * from claim_reconciliation_run('payments', now() - interval '2 hours', now(), 600)`,
  );
  assert.equal(afterComplete.rows[0].claimed, true, "once the prior run is marked completed, a new claim must succeed");

  // That new claim is itself now 'running' and fresh -- a further immediate attempt must still
  // be correctly blocked (same guarantee as the very first `second` assertion above, re-confirmed
  // after a full claim/complete/reclaim cycle, not just on the very first run ever created).
  const thirdWhileRunning = await db.query<{ claimed: boolean }>(
    `select * from claim_reconciliation_run('payments', now() - interval '2 hours', now(), 600)`,
  );
  assert.equal(thirdWhileRunning.rows[0].claimed, false, "the freshly-claimed run above must still block a further immediate attempt");

  // Self-heal: a run stuck in 'running' (e.g. the process crashed mid-sweep) past its staleness
  // window must not permanently block every future attempt -- same posture as
  // claim_square_order_creation's 30s self-heal.
  await db.query(`update "PaymentReconciliationRun" set "startedAt" = now() - interval '11 minutes' where id = $1`, [afterComplete.rows[0].run_id]);
  const selfHealed = await db.query<{ claimed: boolean }>(
    `select * from claim_reconciliation_run('payments', now() - interval '2 hours', now(), 600)`,
  );
  assert.equal(selfHealed.rows[0].claimed, true, "a run still 'running' but older than p_stale_after_seconds must be treated as abandoned and reclaimable");
});

test("035: ReconciliationCheckpoint table + lastHeartbeatAt/advancesCheckpoint columns", async () => {
  await applyMigration(db, "035_reconciliation_checkpoints_and_heartbeat.sql");

  const inserted = await db.query<{ kind: string }>(
    `insert into "ReconciliationCheckpoint" (kind, "lastCompletedEndTime") values ('payments', now()) returning kind`,
  );
  assert.equal(inserted.rows[0].kind, "payments");
  await assert.rejects(
    () => db.query(`insert into "ReconciliationCheckpoint" (kind, "lastCompletedEndTime") values ('payments', now())`),
    /duplicate key|unique/i,
    "kind is the primary key -- one checkpoint row per kind",
  );
  await assert.rejects(
    () => db.query(`insert into "ReconciliationCheckpoint" (kind, "lastCompletedEndTime") values ('bogus', now())`),
    /check constraint/i,
  );

  const claim = await db.query<{ run_id: string }>(
    `select * from claim_reconciliation_run('refunds', now() - interval '2 hours', now(), 600, true)`,
  );
  const { rows } = await db.query<{ lastHeartbeatAt: string | null; advancesCheckpoint: boolean }>(
    `select "lastHeartbeatAt", "advancesCheckpoint" from "PaymentReconciliationRun" where id = $1`,
    [claim.rows[0].run_id],
  );
  assert.ok(rows[0].lastHeartbeatAt, "a freshly claimed run must start with a live heartbeat, not null");
  assert.equal(rows[0].advancesCheckpoint, true, "must record the caller's own advancesCheckpoint declaration");
});

test("035: heartbeat keeps a genuinely long-running claim alive past the staleness window", async () => {
  const claim = await db.query<{ run_id: string }>(
    `select * from claim_reconciliation_run('payments', now() - interval '2 hours', now(), 1)`, // 1-second staleness for a fast test
  );
  const runId = claim.rows[0].run_id;

  // Without a heartbeat, 1 second of staleness would already have elapsed by the time of the
  // next claim attempt below -- but a heartbeat issued just before that resets the clock, so the
  // run must still be correctly recognized as alive.
  await new Promise((resolve) => setTimeout(resolve, 1100));
  const beat = await db.query<{ heartbeat_reconciliation_run: boolean }>(`select heartbeat_reconciliation_run($1)`, [runId]);
  assert.equal(beat.rows[0].heartbeat_reconciliation_run, true, "heartbeating a genuinely running claim must succeed");

  const stillBlocked = await db.query<{ claimed: boolean; run_id: string }>(
    `select * from claim_reconciliation_run('payments', now() - interval '2 hours', now(), 1)`,
  );
  assert.equal(stillBlocked.rows[0].claimed, false, "a run that just heartbeat must NOT be reclaimed as abandoned, even past the old startedAt-based threshold");
  assert.equal(stillBlocked.rows[0].run_id, runId);

  await db.query(`select complete_reconciliation_run($1, 'completed')`, [runId]); // clean up for the next test
});

test("035: an abandoned run is explicitly classified, and its late completion/heartbeat are safely ignored (fencing)", async () => {
  const claim = await db.query<{ run_id: string }>(
    `select * from claim_reconciliation_run('refunds', now() - interval '2 hours', now(), 1)`,
  );
  const runId = claim.rows[0].run_id;
  await new Promise((resolve) => setTimeout(resolve, 1100)); // let it go stale, no heartbeat issued

  const reclaim = await db.query<{ claimed: boolean; run_id: string }>(
    `select * from claim_reconciliation_run('refunds', now() - interval '2 hours', now(), 1)`,
  );
  assert.equal(reclaim.rows[0].claimed, true, "a new claim must succeed once the prior one has gone stale");
  assert.notEqual(reclaim.rows[0].run_id, runId, "must be a genuinely NEW run, not the old one");

  const { rows: abandonedRow } = await db.query<{ status: string; "errorMessage": string | null }>(
    `select status, "errorMessage" from "PaymentReconciliationRun" where id = $1`,
    [runId],
  );
  assert.equal(abandonedRow[0].status, "abandoned", "the stale run must be EXPLICITLY marked abandoned, not just silently ignored");
  assert.ok(abandonedRow[0].errorMessage, "must record why it was abandoned");

  // Fencing: the original (zombie) run waking up and trying to report success must not be able
  // to overwrite the 'abandoned' classification a later claimant already assigned.
  const lateComplete = await db.query<{ complete_reconciliation_run: boolean | null }>(
    `select complete_reconciliation_run($1, 'completed')`,
    [runId],
  );
  assert.equal(lateComplete.rows[0].complete_reconciliation_run, null, "a late completion attempt on an already-abandoned run must be a no-op, reported as such");
  const { rows: stillAbandoned } = await db.query<{ status: string }>(`select status from "PaymentReconciliationRun" where id = $1`, [runId]);
  assert.equal(stillAbandoned[0].status, "abandoned", "must still read 'abandoned' -- never overwritten to 'completed' by the zombie");

  const lateHeartbeat = await db.query<{ heartbeat_reconciliation_run: boolean | null }>(`select heartbeat_reconciliation_run($1)`, [runId]);
  assert.equal(lateHeartbeat.rows[0].heartbeat_reconciliation_run, null, "a late heartbeat on an already-abandoned run must also be a no-op");

  await db.query(`select complete_reconciliation_run($1, 'completed')`, [reclaim.rows[0].run_id]); // clean up for later tests
});

test("end-to-end: full lifecycle on the fully-migrated (009-035) schema still behaves correctly", async () => {
  const order = await db.query<{ id: string; reference: string }>(
    `insert into "MapleOrder" (reference, status, "contactName", "contactEmail", "contactPhone", "shippingAddress", "subtotalCents", "totalCents", "checkoutAttemptId")
     values ('MO-E2E-FINAL', 'PENDING_PAYMENT', 'Final Customer', 'final@example.com', '+16135550199', '{"fulfillmentMethod":"pickup"}'::jsonb, 5000, 5000, 'attempt-e2e-final')
     returning id, reference`,
  );
  await db.query(
    `insert into "PaymentAttempt" ("orderId", "idempotencyKey", status, "sourceType") values ($1, 'idem-e2e-final', 'CREATED', 'CARD')`,
    [order.rows[0].id],
  );

  const paid = await db.query<{ newly_paid: boolean }>(
    `select newly_paid from mark_order_paid_and_sync_attempt($1, 'sq-order-e2e', 'sq-payment-e2e', null, 'idem-e2e-final')`,
    [order.rows[0].id],
  );
  assert.equal(paid.rows[0].newly_paid, true);

  // mark_order_paid_and_sync_attempt (014) auto-initializes fulfillmentStatus to
  // AWAITING_PRODUCTION the instant payment succeeds -- so the FIRST real transition this order
  // can make is to IN_PRODUCTION, not AWAITING_PRODUCTION again (that would be the idempotent
  // no-op path, transitioned=false, which is a different, already-covered case in the "017" test
  // above).
  const fulfilled = await db.query<{ success: boolean; transitioned: boolean }>(
    `select success, transitioned from transition_order_fulfillment_status($1, 'IN_PRODUCTION')`,
    [order.rows[0].id],
  );
  assert.equal(fulfilled.rows[0].success, true);
  assert.equal(fulfilled.rows[0].transitioned, true);

  const refunded = await db.query<{ outcome: string }>(
    `select outcome from record_order_refund($1, 5000, true, 'sq-refund-e2e-final')`,
    [order.rows[0].id],
  );
  assert.equal(refunded.rows[0].outcome, "applied");

  // record_order_refund's full-refund path moves MapleOrder.status to 'REFUNDED' -- and
  // transition_order_fulfillment_status's own precondition is `status = 'PAID'` exactly, so a
  // fully-refunded order can no longer have its fulfillment progressed at all. This matches the
  // first full-batch rehearsal's own finding ("fulfillment transition correctly blocked once
  // refunded") -- confirmed again here against the real per-migration sequence, not assumed.
  const blockedTransition = await db.query<{ success: boolean; error: string | null }>(
    `select success, error from transition_order_fulfillment_status($1, 'READY_FOR_PICKUP')`,
    [order.rows[0].id],
  );
  assert.equal(blockedTransition.rows[0].success, false, "a fully-refunded order must not be able to progress fulfillment further");
  assert.match(blockedTransition.rows[0].error ?? "", /not paid/);

  const rate = await db.query<{ allowed: boolean }>(`select allowed from check_rate_limit('final-check', 1000, 60)`);
  assert.equal(rate.rows[0].allowed, true);
});
