import { test } from "node:test";
import assert from "node:assert/strict";
import { recordUnmatchedRefundEvent } from "./refundReconciliation.ts";

/** Same scoped fake as paymentReconciliation.test.ts's createFakeAdminClient, against
 *  "UnmatchedRefundEvent" / squareRefundId instead. */
function createFakeAdminClient() {
  const rows = new Map<string, Record<string, unknown>>();
  let nextId = 1;
  const client = {
    from(table: string) {
      assert.equal(table, "UnmatchedRefundEvent");
      return {
        select() {
          return {
            eq(column: string, value: string) {
              assert.equal(column, "squareRefundId");
              return { async maybeSingle() { return { data: [...rows.values()].find((r) => r.squareRefundId === value) ?? null, error: null }; } };
            },
          };
        },
        async insert(values: Record<string, unknown>) {
          if ([...rows.values()].some((r) => r.squareRefundId === values.squareRefundId)) return { error: { code: "23505" } };
          const id = String(nextId++);
          rows.set(id, { id, status: "unresolved", checkCount: 1, ...values });
          return { error: null };
        },
        update(values: Record<string, unknown>) {
          return {
            eq(column: string, value: string) {
              const row = [...rows.values()].find((r) => r[column === "id" ? "id" : "squareRefundId"] === value);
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

test("recordUnmatchedRefundEvent: fresh refund -- inserts a new unresolved row", async () => {
  const admin = createFakeAdminClient();
  await recordUnmatchedRefundEvent(admin, { squareRefundId: "ref_1", squarePaymentId: "pay_1", refundStatus: "COMPLETED", amountCents: 100, source: "webhook" });
  const row = [...admin._rows.values()][0];
  assert.equal(row.status, "unresolved");
  assert.equal(row.checkCount, 1);
});

test("recordUnmatchedRefundEvent: redelivery bumps checkCount, never duplicates", async () => {
  const admin = createFakeAdminClient();
  await recordUnmatchedRefundEvent(admin, { squareRefundId: "ref_1", squarePaymentId: "pay_1", refundStatus: "COMPLETED", amountCents: null, source: "webhook" });
  await recordUnmatchedRefundEvent(admin, { squareRefundId: "ref_1", squarePaymentId: "pay_1", refundStatus: "COMPLETED", amountCents: null, source: "reconciliation_sweep" });
  assert.equal(admin._rows.size, 1);
  assert.equal([...admin._rows.values()][0].checkCount, 2);
});

test("recordUnmatchedRefundEvent: a late redelivery after recovery is a no-op", async () => {
  const admin = createFakeAdminClient();
  await recordUnmatchedRefundEvent(admin, { squareRefundId: "ref_1", squarePaymentId: "pay_1", refundStatus: "COMPLETED", amountCents: null, source: "webhook" });
  const row = [...admin._rows.values()][0];
  row.status = "recovered";
  await recordUnmatchedRefundEvent(admin, { squareRefundId: "ref_1", squarePaymentId: "pay_1", refundStatus: "COMPLETED", amountCents: null, source: "webhook" });
  assert.equal(row.status, "recovered");
  assert.equal(row.checkCount, 1);
});
