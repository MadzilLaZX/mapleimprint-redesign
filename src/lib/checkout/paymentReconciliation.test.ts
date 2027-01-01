import { test } from "node:test";
import assert from "node:assert/strict";
import { recordUnmatchedPaymentEvent } from "./paymentReconciliation.ts";

/**
 * Minimal in-memory fake of the one Supabase-client shape recordUnmatchedPaymentEvent actually
 * uses against "UnmatchedPaymentEvent" (.select().eq().maybeSingle(), .insert(), .update().eq()).
 * Not a general PostgREST fake -- scoped exactly to this module's real call shape, same spirit as
 * this repo's other in-memory fakes (e.g. InMemoryFulfillmentNotificationOutbox). Real schema-level
 * behavior (the unique constraint, check constraints, grants) is covered separately, against real
 * Postgres, by migrationBatch009to027.pglite.test.ts's "033" test.
 */
function createFakeAdminClient() {
  const rows = new Map<string, Record<string, unknown>>();
  let nextId = 1;

  const client = {
    from(table: string) {
      assert.equal(table, "UnmatchedPaymentEvent");
      return {
        select() {
          return {
            eq(column: string, value: string) {
              assert.equal(column, "squarePaymentId");
              return {
                async maybeSingle() {
                  const row = [...rows.values()].find((r) => r.squarePaymentId === value);
                  return { data: row ?? null, error: null };
                },
              };
            },
          };
        },
        async insert(values: Record<string, unknown>) {
          const existing = [...rows.values()].find((r) => r.squarePaymentId === values.squarePaymentId);
          if (existing) return { error: { code: "23505", message: "duplicate key" } };
          const id = String(nextId++);
          rows.set(id, { id, status: "unresolved", checkCount: 1, ...values });
          return { error: null };
        },
        update(values: Record<string, unknown>) {
          return {
            eq(column: string, value: string) {
              const key = column === "id" ? "id" : "squarePaymentId";
              const row = [...rows.values()].find((r) => r[key] === value);
              if (row) Object.assign(row, values);
              return Promise.resolve({ error: null });
            },
          };
        },
      };
    },
    _rows: rows,
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return client as any;
}

test("recordUnmatchedPaymentEvent: fresh payment -- inserts a new unresolved row", async () => {
  const admin = createFakeAdminClient();
  await recordUnmatchedPaymentEvent(admin, {
    squarePaymentId: "pay_1",
    squareOrderId: "order_1",
    paymentStatus: "COMPLETED",
    amountCents: 1000,
    source: "webhook",
  });
  const row = [...admin._rows.values()][0];
  assert.equal(row.status, "unresolved");
  assert.equal(row.checkCount, 1);
  assert.equal(row.source, "webhook");
});

test("recordUnmatchedPaymentEvent: a redelivery of the same still-unresolved payment bumps checkCount, never duplicates", async () => {
  const admin = createFakeAdminClient();
  await recordUnmatchedPaymentEvent(admin, { squarePaymentId: "pay_1", squareOrderId: null, paymentStatus: "COMPLETED", amountCents: null, source: "webhook" });
  await recordUnmatchedPaymentEvent(admin, { squarePaymentId: "pay_1", squareOrderId: null, paymentStatus: "COMPLETED", amountCents: null, source: "reconciliation_sweep" });
  assert.equal(admin._rows.size, 1, "must never create a second row for the same squarePaymentId");
  const row = [...admin._rows.values()][0];
  assert.equal(row.checkCount, 2);
});

test("recordUnmatchedPaymentEvent: a late redelivery after the row was already recovered is a no-op -- never un-resolves it", async () => {
  const admin = createFakeAdminClient();
  await recordUnmatchedPaymentEvent(admin, { squarePaymentId: "pay_1", squareOrderId: null, paymentStatus: "COMPLETED", amountCents: null, source: "webhook" });
  const row = [...admin._rows.values()][0];
  row.status = "recovered";
  row.checkCount = 1;

  await recordUnmatchedPaymentEvent(admin, { squarePaymentId: "pay_1", squareOrderId: null, paymentStatus: "COMPLETED", amountCents: null, source: "webhook" });

  assert.equal(row.status, "recovered", "a late duplicate delivery must never flip a resolved row back to unresolved");
  assert.equal(row.checkCount, 1, "bookkeeping on an already-resolved row must not change");
});
