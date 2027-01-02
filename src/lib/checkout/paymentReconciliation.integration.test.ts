// Integration tests against a REAL Supabase project -- same opt-in convention as
// fulfillOrder.integration.test.ts (read that file's own header for the exact env vars/safety
// gates; not repeated verbatim here). NOT run by `npm test` or any automatic/CI path.
//
// Written per the owner's 2027-01-02 "final test plan must prove both duplicate protection and
// genuine recovery" directive. The Square SIDE of every scenario below is a synthetic, in-memory
// fake (fakeSquareClient) -- not a real Sandbox network call -- because what these tests verify is
// this app's OWN reconciliation orchestration (paymentReconciliation.ts/refundReconciliation.ts)
// against a REAL Postgres database, not the Square SDK's own HTTP behavior (already confirmed
// separately, by reading the installed SDK's own retry/backoff source, in
// docs/ROUND-7-PAYMENT-READINESS.md section 28). A real end-to-end Sandbox run remains a genuinely
// separate, still-needed verification (see that same document's "final supervised testing
// procedure") -- this file proves the recovery LOGIC is correct; it does not substitute for
// actually exercising a live webhook+Sandbox delivery.
//
// Prepared, not executed this round: these tests require INTEGRATION_TEST_SUPABASE_URL +
// SUPABASE_SERVICE_ROLE_KEY + RUN_LIVE_PAYMENT_INTEGRATION_TESTS=1 (same as
// fulfillOrder.integration.test.ts), which this session does not have. Skipped, not fabricated.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { SquareClient } from "square";
import { isProductionSupabaseUrl } from "../server/knownProductionSupabaseProject.ts";
import { runPaymentReconciliationSweep } from "./paymentReconciliation.ts";
import { runRefundReconciliationSweep } from "./refundReconciliation.ts";

const targetUrl = process.env.INTEGRATION_TEST_SUPABASE_URL;
const hasBaseOptIn = Boolean(targetUrl) && Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY) && process.env.RUN_LIVE_PAYMENT_INTEGRATION_TESTS === "1";
const targetsProduction = isProductionSupabaseUrl(targetUrl);
const hasCredentials = hasBaseOptIn && (!targetsProduction || process.env.ALLOW_PRODUCTION_DB_WRITES === "i-understand-this-writes-to-production");

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let supabaseAdmin: SupabaseClient<any, any, any>;
const createdOrderIds: string[] = [];
const LOCATION_ID = "L_TEST";

before(() => {
  if (hasBaseOptIn && targetsProduction && process.env.ALLOW_PRODUCTION_DB_WRITES !== "i-understand-this-writes-to-production") {
    throw new Error("INTEGRATION_TEST_SUPABASE_URL resolves to the production Supabase project -- see fulfillOrder.integration.test.ts's header.");
  }
  if (!hasCredentials) return;
  supabaseAdmin = createClient(targetUrl!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
});

after(async () => {
  if (!hasCredentials || createdOrderIds.length === 0) return;
  await supabaseAdmin.from("UnmatchedPaymentEvent").delete().in("squareOrderId", createdOrderIds.map((id) => `sq-order-${id}`));
  await supabaseAdmin.from("UnmatchedRefundEvent").delete().in("squarePaymentId", createdOrderIds.map((id) => `sq-payment-${id}`));
  await supabaseAdmin.from("PaymentAttempt").delete().in("orderId", createdOrderIds);
  await supabaseAdmin.from("MapleOrder").delete().in("id", createdOrderIds);
});

async function makeSyntheticOrder(reference: string, overrides: Record<string, unknown> = {}): Promise<string> {
  const { data: order, error } = await supabaseAdmin
    .from("MapleOrder")
    .insert({
      reference,
      status: "PENDING_PAYMENT",
      contactName: "Test Synthetic",
      contactEmail: "test-synthetic@example.invalid",
      contactPhone: "+16135550100",
      shippingAddress: { province: "ON", country: "CA" },
      subtotalCents: 1000,
      taxCents: 0,
      shippingCents: 0,
      totalCents: 1000,
      currency: "CAD",
      squareLocationId: LOCATION_ID,
      ...overrides,
    })
    .select("id")
    .single();
  if (error || !order) throw new Error(`failed to create synthetic order: ${error?.message}`);
  createdOrderIds.push(order.id);
  return order.id as string;
}

/** An in-memory fake satisfying only the exact shape this app's code actually calls:
 *  square.payments.list()/square.refunds.list() returning something async-iterable. Deliberately
 *  ignores its own filter arguments (locationId/updatedAtBeginTime/etc.) -- these tests control
 *  exactly which synthetic items exist, not Square's own filtering behavior (that's the SDK's
 *  concern, not this app's). `failAfter` simulates a Square API interruption partway through
 *  pagination, for the "Square API interruption and subsequent recovery" scenario. */
function fakeSquareClient(items: { payments?: unknown[]; refunds?: unknown[] }, failAfter?: number): SquareClient {
  function makePage(list: unknown[]) {
    return {
      async *[Symbol.asyncIterator]() {
        for (let i = 0; i < list.length; i++) {
          if (failAfter !== undefined && i >= failAfter) throw new Error("Simulated Square API interruption.");
          yield list[i];
        }
      },
    };
  }
  return {
    payments: { list: async () => makePage(items.payments ?? []) },
    refunds: { list: async () => makePage(items.refunds ?? []) },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
}

function fakePayment(overrides: Record<string, unknown>) {
  return { status: "COMPLETED", amountMoney: { amount: BigInt(1000) }, ...overrides };
}
function fakeRefund(overrides: Record<string, unknown>) {
  return { status: "COMPLETED", amountMoney: { amount: BigInt(100) }, ...overrides };
}

test("payment recovery: a completed payment whose webhook never recorded it is found and recovered by the sweep", { skip: !hasCredentials }, async () => {
  const orderId = await makeSyntheticOrder("MO-TEST-RECON-PAY-1");
  const squareOrderId = `sq-order-${orderId}`;
  await supabaseAdmin.from("MapleOrder").update({ squareOrderId }).eq("id", orderId); // as if checkout persisted this, webhook then failed to record the payment

  const square = fakeSquareClient({ payments: [fakePayment({ id: `sq-payment-${orderId}`, orderId: squareOrderId })] });
  const result = await runPaymentReconciliationSweep(supabaseAdmin, square, { locationId: LOCATION_ID, beginTime: "2020-01-01T00:00:00Z", endTime: "2030-01-01T00:00:00Z" });

  assert.equal(result.recovered, 1);
  const { data: after } = await supabaseAdmin.from("MapleOrder").select("status, squarePaymentId").eq("id", orderId).single();
  assert.equal(after!.status, "PAID");
  assert.equal(after!.squarePaymentId, `sq-payment-${orderId}`);
});

test("repeated reconciliation: running the identical sweep twice never double-processes the same payment", { skip: !hasCredentials }, async () => {
  const orderId = await makeSyntheticOrder("MO-TEST-RECON-PAY-2");
  const squareOrderId = `sq-order-${orderId}`;
  await supabaseAdmin.from("MapleOrder").update({ squareOrderId }).eq("id", orderId);
  const square = fakeSquareClient({ payments: [fakePayment({ id: `sq-payment-${orderId}`, orderId: squareOrderId })] });

  const first = await runPaymentReconciliationSweep(supabaseAdmin, square, { locationId: LOCATION_ID, beginTime: "2020-01-01T00:00:00Z", endTime: "2030-01-01T00:00:00Z" });
  assert.equal(first.recovered, 1);
  const second = await runPaymentReconciliationSweep(supabaseAdmin, square, { locationId: LOCATION_ID, beginTime: "2020-01-01T00:00:00Z", endTime: "2030-01-01T00:00:00Z" });
  assert.equal(second.recovered, 0, "must not re-recover an already-PAID order");
  assert.equal(second.alreadyResolved, 1, "must recognize it as already correctly linked, not unresolved/flagged");
});

test("webhook redelivery after successful reconciliation: the same RPC path called again is still a safe no-op", { skip: !hasCredentials }, async () => {
  const orderId = await makeSyntheticOrder("MO-TEST-RECON-PAY-3");
  const squareOrderId = `sq-order-${orderId}`;
  const squarePaymentId = `sq-payment-${orderId}`;
  await supabaseAdmin.from("MapleOrder").update({ squareOrderId }).eq("id", orderId);
  const square = fakeSquareClient({ payments: [fakePayment({ id: squarePaymentId, orderId: squareOrderId })] });
  await runPaymentReconciliationSweep(supabaseAdmin, square, { locationId: LOCATION_ID, beginTime: "2020-01-01T00:00:00Z", endTime: "2030-01-01T00:00:00Z" });

  // Simulates the webhook finally being delivered (or redelivered) AFTER the sweep already
  // recovered this payment -- same RPC the webhook route itself calls.
  const { data: rpcRows } = await supabaseAdmin.rpc("mark_order_paid_and_sync_attempt", {
    p_order_id: orderId,
    p_square_order_id: squareOrderId,
    p_square_payment_id: squarePaymentId,
    p_raw_response: null,
    p_idempotency_key: null,
  });
  assert.equal(rpcRows?.[0]?.newly_paid, false, "a webhook arriving after the sweep already recovered it must see newly_paid=false, not re-apply anything");
});

test("refund recovery: multiple partial refunds followed by a full remaining-balance refund, all via the sweep, accumulate correctly", { skip: !hasCredentials }, async () => {
  const orderId = await makeSyntheticOrder("MO-TEST-RECON-REFUND-1");
  const squarePaymentId = `sq-payment-${orderId}`;
  await supabaseAdmin.from("MapleOrder").update({ squarePaymentId, status: "PAID" }).eq("id", orderId);

  const square1 = fakeSquareClient({ refunds: [fakeRefund({ id: `sq-refund-${orderId}-a`, paymentId: squarePaymentId, amountMoney: { amount: BigInt(300) } })] });
  const r1 = await runRefundReconciliationSweep(supabaseAdmin, square1, { locationId: LOCATION_ID, beginTime: "2020-01-01T00:00:00Z", endTime: "2030-01-01T00:00:00Z" });
  assert.equal(r1.recorded, 1);

  const square2 = fakeSquareClient({ refunds: [fakeRefund({ id: `sq-refund-${orderId}-b`, paymentId: squarePaymentId, amountMoney: { amount: BigInt(700) } })] }); // remaining balance -> full refund
  const r2 = await runRefundReconciliationSweep(supabaseAdmin, square2, { locationId: LOCATION_ID, beginTime: "2020-01-01T00:00:00Z", endTime: "2030-01-01T00:00:00Z" });
  assert.equal(r2.recorded, 1);

  const { data: after } = await supabaseAdmin.from("MapleOrder").select("status, refundedCents").eq("id", orderId).single();
  assert.equal(after!.refundedCents, 1000);
  assert.equal(after!.status, "REFUNDED");

  // Duplicate protection: re-running the FIRST sweep again (same squareRefundId) must not
  // double-count the 300-cent partial on top of the already-applied 1000.
  const r1Again = await runRefundReconciliationSweep(supabaseAdmin, square1, { locationId: LOCATION_ID, beginTime: "2020-01-01T00:00:00Z", endTime: "2030-01-01T00:00:00Z" });
  assert.equal(r1Again.recorded, 1, "record_order_refund is still called (it's a safe no-op by design), not skipped");
  const { data: stillCorrect } = await supabaseAdmin.from("MapleOrder").select("refundedCents").eq("id", orderId).single();
  assert.equal(stillCorrect!.refundedCents, 1000, "must NOT have become 1300 -- record_order_refund's own squareRefundId claim prevents the double-count");
});

test("Square API interruption and subsequent recovery: a sweep that fails partway through pagination recovers nothing extra, and a later clean sweep still finds everything", { skip: !hasCredentials }, async () => {
  const orderA = await makeSyntheticOrder("MO-TEST-RECON-INTERRUPT-A");
  const orderB = await makeSyntheticOrder("MO-TEST-RECON-INTERRUPT-B");
  await supabaseAdmin.from("MapleOrder").update({ squareOrderId: `sq-order-${orderA}` }).eq("id", orderA);
  await supabaseAdmin.from("MapleOrder").update({ squareOrderId: `sq-order-${orderB}` }).eq("id", orderB);

  const interruptedSquare = fakeSquareClient(
    { payments: [fakePayment({ id: `sq-payment-${orderA}`, orderId: `sq-order-${orderA}` }), fakePayment({ id: `sq-payment-${orderB}`, orderId: `sq-order-${orderB}` })] },
    1, // throws on the SECOND item -- orderA gets recovered, orderB's payment is never reached
  );
  await assert.rejects(() => runPaymentReconciliationSweep(supabaseAdmin, interruptedSquare, { locationId: LOCATION_ID, beginTime: "2020-01-01T00:00:00Z", endTime: "2030-01-01T00:00:00Z" }));

  const { data: midState } = await supabaseAdmin.from("MapleOrder").select("id, status").in("id", [orderA, orderB]);
  const statusByid = Object.fromEntries(midState!.map((r: { id: string; status: string }) => [r.id, r.status]));
  assert.equal(statusByid[orderA], "PAID", "what was processed before the interruption must still be durably recorded, not rolled back");
  assert.equal(statusByid[orderB], "PENDING_PAYMENT", "what came after the interruption point must genuinely not have been reached yet");

  // The "next scheduled run" -- same (overlapping) window, no interruption this time -- must pick
  // up exactly what the first run missed, and safely re-touch what it already recovered.
  const cleanSquare = fakeSquareClient({ payments: [fakePayment({ id: `sq-payment-${orderA}`, orderId: `sq-order-${orderA}` }), fakePayment({ id: `sq-payment-${orderB}`, orderId: `sq-order-${orderB}` })] });
  const recovered = await runPaymentReconciliationSweep(supabaseAdmin, cleanSquare, { locationId: LOCATION_ID, beginTime: "2020-01-01T00:00:00Z", endTime: "2030-01-01T00:00:00Z" });
  assert.equal(recovered.alreadyResolved, 1, "orderA, already recovered");
  assert.equal(recovered.recovered, 1, "orderB, recovered only now");
  const { data: finalState } = await supabaseAdmin.from("MapleOrder").select("id, status").in("id", [orderA, orderB]);
  for (const row of finalState! as { id: string; status: string }[]) assert.equal(row.status, "PAID");
});
