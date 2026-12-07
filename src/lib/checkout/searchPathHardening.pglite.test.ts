import { test } from "node:test";
import assert from "node:assert/strict";
import { createMigratedTestDb } from "../server/pgliteTestHarness.ts";
import { readFile } from "node:fs/promises";

// REAL-DB-DIRECT (local disposable instance) evidence for migration 020 -- a static Supabase-
// compatibility review (round 14) found none of this codebase's three live RPC functions pinned
// `search_path`, despite referencing unqualified table names. Verified here against the FULL real
// migration chain (not just 017/018/019 in isolation), since 020 must apply correctly whether or
// not a target project already has 007-016 applied.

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

test("real Postgres: migration 020 applies cleanly on top of the full real migration chain (002 through 017)", async () => {
  const db = await createMigratedTestDb(FULL_CHAIN);
  try {
    const rows = await db.query<{ proname: string; proconfig: string[] | null }>(
      `select proname, proconfig from pg_proc where proname in ('mark_order_paid_and_sync_attempt', 'claim_square_order_creation', 'transition_order_fulfillment_status')`,
    );
    assert.equal(rows.rows.length, 3);
    for (const row of rows.rows) {
      assert.ok(row.proconfig?.some((c) => c.startsWith("search_path=")), `${row.proname} must have search_path pinned`);
    }
  } finally {
    await db.close();
  }
});

test("real Postgres: migration 020 is idempotent -- re-applying it a second time does not error", async () => {
  const db = await createMigratedTestDb(FULL_CHAIN);
  try {
    const sql = await readFile(new URL("../../../supabase/migrations/020_pin_function_search_path.sql", import.meta.url), "utf8");
    await db.exec(sql);
    const rows = await db.query<{ proname: string }>(
      `select proname from pg_proc where proname = 'transition_order_fulfillment_status' and proconfig is not null`,
    );
    assert.equal(rows.rows.length, 1);
  } finally {
    await db.close();
  }
});

test("real Postgres: migration 020's rollback (RESET search_path) executes cleanly and genuinely removes the setting", async () => {
  const db = await createMigratedTestDb(FULL_CHAIN);
  try {
    await db.exec(`
      alter function mark_order_paid_and_sync_attempt(uuid, text, text, jsonb, text) reset search_path;
      alter function claim_square_order_creation(uuid, integer) reset search_path;
      alter function transition_order_fulfillment_status(uuid, text, text, text) reset search_path;
    `);
    const rows = await db.query<{ proname: string; proconfig: string[] | null }>(
      `select proname, proconfig from pg_proc where proname in ('mark_order_paid_and_sync_attempt', 'claim_square_order_creation', 'transition_order_fulfillment_status')`,
    );
    for (const row of rows.rows) {
      assert.equal(row.proconfig, null, `${row.proname} must have no proconfig after rollback`);
    }
  } finally {
    await db.close();
  }
});

test("real Postgres: pinning search_path does not change the real function's behavior -- the fulfillment transition still works identically after migration 020", async () => {
  const db = await createMigratedTestDb(FULL_CHAIN);
  try {
    const order = await db.query<{ id: string }>(
      `insert into "MapleOrder" (reference, status, "contactName", "contactEmail", "contactPhone", "shippingAddress", "subtotalCents", "totalCents", "fulfillmentStatus")
       values ('MO-TEST-SEARCHPATH', 'PAID', 'Jamie', 'jamie@example.com', '6135550123', '{"fulfillmentMethod":"delivery"}'::jsonb, 1000, 1000, 'IN_PRODUCTION')
       returning id`,
    );
    const result = await db.query<{ success: boolean; transitioned: boolean }>(
      `select * from transition_order_fulfillment_status($1, 'SHIPPED', 'UPS', 'TRACK1')`,
      [order.rows[0].id],
    );
    assert.equal(result.rows[0].success, true);
    assert.equal(result.rows[0].transitioned, true);
  } finally {
    await db.close();
  }
});
