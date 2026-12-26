// Round 3C Phase 1: direct regression coverage for the exact question the owner raised --
// "was $52.99 the merchandise subtotal reported in the summary, or the actual amount submitted to
// Square?" Exercises the REAL /api/checkout/pay route handler (not a reimplementation of its
// arithmetic) with Square and Supabase swapped for fakes via node:test's module mocking, and
// asserts on the literal `amountMoney` passed to the fake Square client's payments.create() --
// proving the route charges subtotal+tax (the full totalCents), never the subtotal alone.
import { test, mock } from "node:test";
import assert from "node:assert/strict";

const capturedSquareCalls: { orderLineItems?: unknown[]; paymentAmountMoney?: { amount: bigint; currency: string } } = {};

function freshFakeAdmin() {
  let nextOrderId = 0;
  const orders = new Map<string, { squareOrderId?: string }>();
  return {
    rpc: async (fn: string, params?: Record<string, unknown>) => {
      if (fn === "check_rate_limit") return { data: [{ allowed: true, retry_after_seconds: 0 }], error: null };
      if (fn === "claim_square_order_creation") {
        return { data: [{ claimed: true, current_status: null, current_square_order_id: null, order_reference: null }], error: null };
      }
      if (fn === "mark_order_paid_and_sync_attempt") {
        return {
          data: [
            {
              newly_paid: true,
              order_reference: "MO-RECONTEST",
              contact_name: "Reconciliation Test",
              contact_email: "reconciliation-test@example.invalid",
              total_cents: null, // irrelevant to this test -- amountBreakdown is read separately below
              already_emailed: true, // skip the email-send branch entirely; not under test here
            },
          ],
          error: null,
        };
      }
      throw new Error(`freshFakeAdmin: unexpected rpc "${fn}" (params: ${JSON.stringify(params)})`);
    },
    from: (table: string) => {
      if (table === "PaymentAttempt") {
        return {
          select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
          insert: async () => ({ error: null }),
          update: () => ({ eq: async () => ({}) }),
        };
      }
      if (table === "MapleOrder") {
        return {
          insert: (_row: Record<string, unknown>) => ({
            select: () => ({
              single: async () => {
                const id = `order-${++nextOrderId}`;
                orders.set(id, {});
                return { data: { id }, error: null };
              },
            }),
          }),
          update: (patch: Record<string, unknown>) => ({
            eq: async (_col: string, id: string) => {
              const existing = orders.get(id);
              if (existing && typeof patch.squareOrderId === "string") existing.squareOrderId = patch.squareOrderId;
              return {};
            },
          }),
          select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
        };
      }
      if (table === "MapleOrderLine") {
        return {
          insert: async () => ({ error: null }),
          select: () => ({ eq: async () => ({ data: [] }) }),
        };
      }
      throw new Error(`freshFakeAdmin: unexpected table "${table}"`);
    },
  };
}

mock.module("@/lib/server/supabaseAdmin", {
  namedExports: { createAdminClient: () => freshFakeAdmin() },
});
mock.module("@/lib/server/squareClient", {
  namedExports: {
    squareLocationId: () => "LOC1",
    createSquareClient: () => ({
      orders: {
        create: async (args: { order: { lineItems: unknown[] } }) => {
          capturedSquareCalls.orderLineItems = args.order.lineItems;
          return { order: { id: "sq-order-1" } };
        },
      },
      payments: {
        create: async (args: { amountMoney: { amount: bigint; currency: string } }) => {
          capturedSquareCalls.paymentAmountMoney = args.amountMoney;
          return { payment: { id: "sq-payment-1", status: "COMPLETED" }, errors: [] };
        },
      },
    }),
  },
});

const { POST } = await import("./route.ts");

function payRequest(body: unknown): Request {
  return new Request("http://localhost/api/checkout/pay", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

const blankTshirtItem = {
  id: "cart-1",
  name: "Men's Pro-Lock Performance T-Shirt",
  categorySlug: "custom-apparel",
  categoryName: "Custom Apparel",
  quantity: 1,
  colourName: "Black",
  sizeBreakdown: [{ size: "XS", qty: 1 }],
  customizationType: "BLANK" as const,
  productSlug: "allpro-men-s-pro-lock-performance-t-shirt",
  subcategorySlug: "t-shirts",
};

test("/api/checkout/pay charges Square the full subtotal+tax total, never the merchandise subtotal alone (pickup, Ontario HST)", async () => {
  const res = await POST(
    payRequest({
      items: [blankTshirtItem],
      contact: { fullName: "Reconciliation Test", email: "reconciliation-test@example.invalid", phone: "6135550199" },
      sourceId: "cnon:card-nonce-ok",
      sourceType: "CARD",
      idempotencyKey: "idem-recon-1",
      fulfillmentMethod: "pickup",
    }),
  );
  const body = (await res.json()) as { ok?: boolean; orderReference?: string; error?: string };
  assert.equal(res.status, 200, JSON.stringify(body));
  assert.equal(body.ok, true);

  // The real product (allpro-men-s-pro-lock-performance-t-shirt, Black, XS) blank-prices at
  // $13.99 (1399 cents) -- confirmed live in Round 3B's Test Order A. Ontario HST (13%) on a
  // pickup order with $0 shipping: round(1399 * 0.13) = 182. Total: 1399 + 182 = 1581 cents.
  const expectedSubtotalCents = 1399;
  const expectedTaxCents = Math.round(expectedSubtotalCents * 0.13);
  const expectedTotalCents = expectedSubtotalCents + expectedTaxCents;

  assert.ok(capturedSquareCalls.paymentAmountMoney, "payments.create() must have been called");
  const charged = capturedSquareCalls.paymentAmountMoney!;
  assert.equal(charged.currency, "CAD");
  assert.equal(
    Number(charged.amount),
    expectedTotalCents,
    "Square must be charged subtotal+tax, not the merchandise subtotal alone",
  );
  assert.notEqual(
    Number(charged.amount),
    expectedSubtotalCents,
    "regression guard: the actual Square charge must never equal the pre-tax subtotal",
  );

  // Cross-check against the Square Order's own line items (what the directive's "double
  // taxation"/"tax omitted" concerns would show up in first) -- tax must appear as its own line
  // item whose amount, summed with the product line, equals the same total charged above.
  const lineItems = capturedSquareCalls.orderLineItems as { name: string; basePriceMoney: { amount: bigint } }[];
  const lineItemsSum = lineItems.reduce((sum, li) => sum + Number(li.basePriceMoney.amount), 0);
  assert.equal(lineItemsSum, expectedTotalCents);
  const taxLineItem = lineItems.find((li) => li.name === "Tax");
  assert.ok(taxLineItem, "tax must be its own Square Order line item, not silently folded in or omitted");
  assert.equal(Number(taxLineItem!.basePriceMoney.amount), expectedTaxCents);
});
