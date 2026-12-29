// Integration tests against a REAL Supabase project -- not mocks, and NOT run by `npm test` or
// any automatic/CI path. These perform real INSERT/UPDATE/DELETE writes (via real RPC calls with
// service-role credentials). As of this round, the target project is read from
// INTEGRATION_TEST_SUPABASE_URL rather than hardcoded -- point it at a staging project once one
// exists (see docs/staging-schema-setup.md); running against production is still possible but
// requires an EXTRA explicit confirmation on top of the base opt-in, checked dynamically (not by
// a hardcoded URL comparison) via isProductionSupabaseUrl():
//
//   Against staging (once it exists):
//     INTEGRATION_TEST_SUPABASE_URL=<staging project URL> \
//     SUPABASE_SERVICE_ROLE_KEY=<staging service_role key> \
//     RUN_LIVE_PAYMENT_INTEGRATION_TESTS=1 \
//     node --test src/lib/checkout/fulfillOrder.integration.test.ts
//
//   Against production (not recommended -- prefer staging):
//     INTEGRATION_TEST_SUPABASE_URL=<production project URL> \
//     SUPABASE_SERVICE_ROLE_KEY=<production service_role key> \
//     RUN_LIVE_PAYMENT_INTEGRATION_TESTS=1 \
//     ALLOW_PRODUCTION_DB_WRITES=i-understand-this-writes-to-production \
//     node --test src/lib/checkout/fulfillOrder.integration.test.ts
//
// Exercises the real mark_order_paid_and_sync_attempt() Postgres function and the real
// markOrderPaidAndNotify() code path through it, via the same service-role REST/RPC access the
// app itself uses (no raw Postgres DATABASE_URL needed for this, unlike catalogue-engine's
// integration tests). All rows created here are synthetic, clearly marked (reference prefix
// MO-TEST-INTEGRATION-), and deleted in an `after` hook regardless of pass/fail.
//
// The three scenarios below (decline-then-retry, duplicate webhook, concurrent callbacks) were
// already verified live, manually, on 2026-11-10 (against production, before this file existed or
// staging was planned) -- all passing. This file exists so the same coverage is repeatable later
// without needing another manual pass, not because it's unverified.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { markOrderPaidAndNotify } from "./fulfillOrder.ts";
import { isProductionSupabaseUrl } from "../server/knownProductionSupabaseProject.ts";

const targetUrl = process.env.INTEGRATION_TEST_SUPABASE_URL;
const hasBaseOptIn = Boolean(targetUrl) && Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY) && process.env.RUN_LIVE_PAYMENT_INTEGRATION_TESTS === "1";
const targetsProduction = isProductionSupabaseUrl(targetUrl);
const hasCredentials = hasBaseOptIn && (!targetsProduction || process.env.ALLOW_PRODUCTION_DB_WRITES === "i-understand-this-writes-to-production");

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let supabaseAdmin: SupabaseClient<any, any, any>;
const createdOrderIds: string[] = [];

before(() => {
  if (hasBaseOptIn && targetsProduction && process.env.ALLOW_PRODUCTION_DB_WRITES !== "i-understand-this-writes-to-production") {
    throw new Error(
      "INTEGRATION_TEST_SUPABASE_URL resolves to the production Supabase project. Set " +
        "ALLOW_PRODUCTION_DB_WRITES=i-understand-this-writes-to-production explicitly if this is " +
        "really intended, or point INTEGRATION_TEST_SUPABASE_URL at a staging project instead.",
    );
  }
  if (!hasCredentials) return;
  supabaseAdmin = createClient(targetUrl!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  });
});

after(async () => {
  if (!hasCredentials || createdOrderIds.length === 0) return;
  await supabaseAdmin.from("PaymentAttempt").delete().in("orderId", createdOrderIds);
  await supabaseAdmin.from("MapleOrder").delete().in("id", createdOrderIds);
});

async function makeSyntheticOrder(reference: string, cents = 1000) {
  const { data: order, error } = await supabaseAdmin
    .from("MapleOrder")
    .insert({
      reference,
      status: "PENDING_PAYMENT",
      contactName: "Test Synthetic",
      contactEmail: "test-synthetic@example.invalid",
      contactPhone: "+16135550100",
      shippingAddress: { province: "ON", country: "CA" },
      subtotalCents: cents,
      taxCents: 0,
      shippingCents: 0,
      totalCents: cents,
      currency: "CAD",
      squareLocationId: "L_TEST",
    })
    .select("id")
    .single();
  if (error || !order) throw new Error(`failed to create synthetic order: ${error?.message}`);
  createdOrderIds.push(order.id);
  return order.id as string;
}

async function makeAttempt(orderId: string, idempotencyKey: string, status: "CREATED" | "FAILED", failureReason?: string) {
  await supabaseAdmin
    .from("PaymentAttempt")
    .insert({ orderId, idempotencyKey, status, sourceType: "CARD", failureReason: failureReason ?? null });
}

test("decline followed by a successful retry: the failed attempt stays failed, the retry's own attempt becomes SUCCEEDED", { skip: !hasCredentials }, async () => {
  // Real route.ts inserts a BRAND NEW PaymentAttempt row (its own fresh idempotencyKey) on every
  // POST to /api/checkout/pay -- a retry after a decline is never the SAME row updated in place,
  // and markOrderPaidAndNotify is always called with that retry's own idempotencyKey (route.ts,
  // the synchronous /pay success path). A single-attempt-row version of this scenario (no
  // idempotencyKey passed) does not match how this is ever actually called for a synchronous
  // retry -- it only matches the webhook path's "any still-CREATED attempt" fallback, a different
  // scenario. This was the original, never-executed version of this test's mistaken premise,
  // caught and corrected via its real-Postgres twin, markOrderPaidAtomic.pglite.test.ts (Round 5C
  // Final Completion Directive, Phase 1/3).
  const orderId = await makeSyntheticOrder(`MO-TEST-INTEGRATION-DECLINE-${Date.now()}`);
  await makeAttempt(orderId, "test-idem-decline-1", "FAILED", "Card declined (synthetic)");
  await makeAttempt(orderId, "test-idem-decline-2", "CREATED");

  await markOrderPaidAndNotify(supabaseAdmin, {
    orderId,
    squareOrderId: "sq-order-itest-1",
    squarePaymentId: "sq-payment-itest-1",
    rawResponse: { test: "retry success" },
    idempotencyKey: "test-idem-decline-2",
  });

  const { data: order } = await supabaseAdmin.from("MapleOrder").select("status").eq("id", orderId).single();
  const { data: attempts } = await supabaseAdmin
    .from("PaymentAttempt")
    .select("idempotencyKey, status, failureReason")
    .eq("orderId", orderId);

  assert.equal(order?.status, "PAID");
  const failedAttempt = attempts?.find((a) => a.idempotencyKey === "test-idem-decline-1");
  const retryAttempt = attempts?.find((a) => a.idempotencyKey === "test-idem-decline-2");
  assert.equal(failedAttempt?.status, "FAILED", "the original declined attempt must stay FAILED, not get swept up by the retry's success");
  assert.equal(retryAttempt?.status, "SUCCEEDED");
  assert.equal(retryAttempt?.failureReason, null, "a stale decline reason must not survive onto a succeeded attempt");
});

test("duplicate webhook delivery for an already-PAID order is a safe no-op", { skip: !hasCredentials }, async () => {
  const orderId = await makeSyntheticOrder(`MO-TEST-INTEGRATION-DUPWEBHOOK-${Date.now()}`);
  await makeAttempt(orderId, "test-idem-dup", "CREATED");

  await markOrderPaidAndNotify(supabaseAdmin, {
    orderId,
    squareOrderId: "sq-order-itest-2",
    squarePaymentId: "sq-payment-itest-2",
  });
  const { data: afterFirst } = await supabaseAdmin.from("MapleOrder").select("updatedAt").eq("id", orderId).single();

  // Simulates a second webhook delivery for the same payment (e.g. payment.created then
  // payment.updated, or a genuine retry) arriving after the order is already PAID.
  await markOrderPaidAndNotify(supabaseAdmin, {
    orderId,
    squareOrderId: "sq-order-itest-2",
    squarePaymentId: "sq-payment-itest-2",
  });
  const { data: afterSecond } = await supabaseAdmin
    .from("MapleOrder")
    .select("status, updatedAt")
    .eq("id", orderId)
    .single();

  assert.equal(afterSecond?.status, "PAID");
  // The second call must not have touched the row again -- its UPDATE's WHERE clause
  // (status != 'PAID') should match zero rows, leaving updatedAt exactly as the first call left it.
  assert.equal(afterSecond?.updatedAt, afterFirst?.updatedAt);
});

test("two concurrent callbacks for the same order never both win the transition", { skip: !hasCredentials }, async () => {
  const orderId = await makeSyntheticOrder(`MO-TEST-INTEGRATION-CONCURRENT-${Date.now()}`);
  await makeAttempt(orderId, "test-idem-concurrent", "CREATED");

  // Simulates the synchronous /pay response path and the webhook path both learning about the
  // same successful payment at nearly the same time -- fired as genuinely parallel requests, not
  // sequential awaits.
  const [a, b] = await Promise.all([
    supabaseAdmin.rpc("mark_order_paid_and_sync_attempt", {
      p_order_id: orderId,
      p_square_order_id: "sq-order-itest-3",
      p_square_payment_id: "sq-payment-itest-3",
      p_raw_response: { source: "sync_pay_response" },
    }),
    supabaseAdmin.rpc("mark_order_paid_and_sync_attempt", {
      p_order_id: orderId,
      p_square_order_id: "sq-order-itest-3",
      p_square_payment_id: "sq-payment-itest-3",
      p_raw_response: { source: "webhook" },
    }),
  ]);

  const winners = [a.data?.[0]?.newly_paid, b.data?.[0]?.newly_paid].filter(Boolean);
  assert.equal(winners.length, 1, "exactly one of the two concurrent callbacks must win the PAID transition");

  const { data: order } = await supabaseAdmin.from("MapleOrder").select("status").eq("id", orderId).single();
  const { data: attempt } = await supabaseAdmin.from("PaymentAttempt").select("status").eq("orderId", orderId).single();
  assert.equal(order?.status, "PAID");
  assert.equal(attempt?.status, "SUCCEEDED");
});

test("an order that never existed returns newly_paid=false rather than erroring", { skip: !hasCredentials }, async () => {
  const { data } = await supabaseAdmin.rpc("mark_order_paid_and_sync_attempt", {
    p_order_id: "00000000-0000-0000-0000-000000000000",
    p_square_order_id: "sq-order-nonexistent",
    p_square_payment_id: "sq-payment-nonexistent",
  });
  assert.equal(data?.[0]?.newly_paid, false);
});
