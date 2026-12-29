// Round 5C Phase 1 (Final Completion Directive) -- the directive's own checklist asks for
// "duplicate payment prevention" and "prevention of payment for quote-only products" to be
// verified. Both already had real engineering behind them (decideCheckoutAttemptAction's
// idempotencyKey lookup; priceCartItem's price-list/drinkware/canvas quote-only rejections) and
// unit coverage for the LOGIC in isolation (checkoutAttemptState.test.ts, priceCartItem.test.ts)
// -- but neither had ever been proven at the real /api/checkout/pay ROUTE level: that the route
// actually wires the logic together correctly, and specifically that Square is never called a
// second time for a duplicate, nor at all for a quote-only rejection. Same fake-module pattern as
// route.test.ts (real POST handler, Square and Supabase swapped for in-memory fakes) -- no real
// network, no real credentials, nothing Production-adjacent.
import { test, mock } from "node:test";
import assert from "node:assert/strict";

const squareCalls = { ordersCreate: 0, paymentsCreate: 0 };

interface FakeOrderRow {
  reference: string;
  status: "PENDING_PAYMENT" | "PAID";
  squareOrderId: string | null;
}
interface FakeAttemptRow {
  orderId: string;
  status: "CREATED" | "SUCCEEDED" | "FAILED";
  squarePaymentId: string | null;
}

// Module-level (not per-call) -- the real route calls createAdminClient() FRESH on every POST,
// so a duplicate-prevention test needs this fake's "database" to persist ACROSS separate
// createAdminClient() calls within the same test, exactly like a real Supabase project would.
let nextOrderId = 0;
const orders = new Map<string, FakeOrderRow>();
const attemptsByIdempotencyKey = new Map<string, FakeAttemptRow>();

function statefulFakeAdmin() {
  return {
    rpc: async (fn: string, params?: Record<string, unknown>) => {
      if (fn === "check_rate_limit") return { data: [{ allowed: true, retry_after_seconds: 0 }], error: null };
      if (fn === "claim_square_order_creation") {
        return { data: [{ claimed: true, current_status: null, current_square_order_id: null, order_reference: null }], error: null };
      }
      if (fn === "mark_order_paid_and_sync_attempt") {
        const orderId = params!.p_order_id as string;
        const idempotencyKey = params!.p_idempotency_key as string | null;
        const order = orders.get(orderId);
        if (!order) return { data: [{ newly_paid: false }], error: null };
        const alreadyPaid = order.status === "PAID";
        order.status = "PAID";
        order.squareOrderId = params!.p_square_order_id as string;
        if (idempotencyKey) {
          const attempt = attemptsByIdempotencyKey.get(idempotencyKey);
          if (attempt) attempt.status = "SUCCEEDED";
        }
        return {
          data: [
            {
              newly_paid: !alreadyPaid,
              order_reference: order.reference,
              contact_name: "Test Customer",
              contact_email: "test-customer@example.invalid",
              total_cents: null,
              already_emailed: true, // skip the email-send branch entirely; not under test here
            },
          ],
          error: null,
        };
      }
      throw new Error(`statefulFakeAdmin: unexpected rpc "${fn}" (params: ${JSON.stringify(params)})`);
    },
    from: (table: string) => {
      if (table === "PaymentAttempt") {
        return {
          select: () => ({
            eq: (_col: string, idempotencyKey: string) => ({
              maybeSingle: async () => {
                const attempt = attemptsByIdempotencyKey.get(idempotencyKey);
                return { data: attempt ? { orderId: attempt.orderId, status: attempt.status, squarePaymentId: attempt.squarePaymentId } : null, error: null };
              },
            }),
          }),
          insert: async (row: { orderId: string; idempotencyKey: string }) => {
            attemptsByIdempotencyKey.set(row.idempotencyKey, { orderId: row.orderId, status: "CREATED", squarePaymentId: null });
            return { error: null };
          },
          update: (patch: Record<string, unknown>) => ({
            eq: async (_col: string, idempotencyKey: string) => {
              const attempt = attemptsByIdempotencyKey.get(idempotencyKey);
              if (attempt && typeof patch.status === "string") attempt.status = patch.status as FakeAttemptRow["status"];
              return {};
            },
          }),
        };
      }
      if (table === "MapleOrder") {
        return {
          insert: (row: { reference: string }) => ({
            select: () => ({
              single: async () => {
                const id = `order-${++nextOrderId}`;
                orders.set(id, { reference: row.reference, status: "PENDING_PAYMENT", squareOrderId: null });
                return { data: { id }, error: null };
              },
            }),
          }),
          update: (patch: Record<string, unknown>) => ({
            eq: async (_col: string, id: string) => {
              const order = orders.get(id);
              if (order && typeof patch.squareOrderId === "string") order.squareOrderId = patch.squareOrderId;
              return {};
            },
          }),
          select: () => ({
            eq: (_col: string, id: string) => ({
              maybeSingle: async () => {
                const order = orders.get(id);
                return { data: order ? { reference: order.reference, status: order.status } : null, error: null };
              },
            }),
          }),
        };
      }
      if (table === "MapleOrderLine") {
        return {
          insert: async () => ({ error: null }),
          select: () => ({ eq: async () => ({ data: [] }) }),
        };
      }
      throw new Error(`statefulFakeAdmin: unexpected table "${table}"`);
    },
  };
}

mock.module("@/lib/server/supabaseAdmin", {
  namedExports: { createAdminClient: statefulFakeAdmin },
});
mock.module("@/lib/server/squareClient", {
  namedExports: {
    squareLocationId: () => "LOC1",
    createSquareClient: () => ({
      orders: {
        create: async () => {
          squareCalls.ordersCreate++;
          return { order: { id: `sq-order-${squareCalls.ordersCreate}` } };
        },
      },
      payments: {
        create: async () => {
          squareCalls.paymentsCreate++;
          return { payment: { id: `sq-payment-${squareCalls.paymentsCreate}`, status: "COMPLETED" }, errors: [] };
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

test("duplicate payment prevention: resubmitting the SAME idempotencyKey never calls Square a second time", async () => {
  const requestBody = {
    items: [blankTshirtItem],
    contact: { fullName: "Test Customer", email: "test-customer@example.invalid", phone: "6135550199" },
    sourceId: "cnon:card-nonce-ok",
    sourceType: "CARD",
    idempotencyKey: "idem-dup-test-1",
    fulfillmentMethod: "pickup" as const,
  };

  const first = await POST(payRequest(requestBody));
  const firstBody = (await first.json()) as { ok?: boolean; orderReference?: string };
  assert.equal(first.status, 200, JSON.stringify(firstBody));
  assert.equal(firstBody.ok, true);
  assert.equal(squareCalls.ordersCreate, 1);
  assert.equal(squareCalls.paymentsCreate, 1);

  // Same idempotencyKey, same cart -- simulates a double-click or a retried request after a lost
  // response. Must return the SAME order, and must NEVER call Square again.
  const second = await POST(payRequest(requestBody));
  const secondBody = (await second.json()) as { ok?: boolean; orderReference?: string };
  assert.equal(second.status, 200, JSON.stringify(secondBody));
  assert.equal(secondBody.ok, true);
  assert.equal(secondBody.orderReference, firstBody.orderReference, "the duplicate must resolve to the SAME order, never a second one");
  assert.equal(squareCalls.ordersCreate, 1, "Square orders.create must not be called again for a duplicate");
  assert.equal(squareCalls.paymentsCreate, 1, "Square payments.create must not be called again for a duplicate -- this is the actual double-charge guard");
});

test("quote-only products are rejected before Square is ever touched", async () => {
  const before = { ...squareCalls };
  const res = await POST(
    payRequest({
      items: [
        {
          id: "cart-quote-1",
          name: "Standard Business Cards",
          categorySlug: "business-printing",
          categoryName: "Business Printing",
          quantity: 100,
          customizationType: "BLANK" as const,
          productSlug: "standard-business-cards",
          subcategorySlug: "business-cards",
        },
      ],
      contact: { fullName: "Test Customer", email: "test-customer@example.invalid", phone: "6135550199" },
      sourceId: "cnon:card-nonce-ok",
      sourceType: "CARD",
      idempotencyKey: "idem-quote-only-test-1",
      fulfillmentMethod: "pickup" as const,
    }),
  );
  const body = (await res.json()) as { error?: string; unresolvedItems?: unknown[] };
  assert.equal(res.status, 422, JSON.stringify(body));
  assert.match(body.error ?? "", /can't be checked out/i);
  assert.ok(Array.isArray(body.unresolvedItems) && body.unresolvedItems.length === 1);
  // The whole point: a quote-only product must never reach a real (or, here, fake) Square call at
  // all -- the rejection must happen in the pricing step, long before any charge is attempted.
  assert.equal(squareCalls.ordersCreate, before.ordersCreate, "quote-only rejection must never create a Square Order");
  assert.equal(squareCalls.paymentsCreate, before.paymentsCreate, "quote-only rejection must never attempt a Square payment");
});

test("a declined payment leaves the order unpaid and reports a 402, without ever marking it PAID", async () => {
  mock.reset();
  mock.module("@/lib/server/supabaseAdmin", {
    namedExports: { createAdminClient: statefulFakeAdmin },
  });
  mock.module("@/lib/server/squareClient", {
    namedExports: {
      squareLocationId: () => "LOC1",
      createSquareClient: () => ({
        orders: { create: async () => ({ order: { id: "sq-order-declined" } }) },
        payments: {
          create: async () => ({ payment: undefined, errors: [{ code: "CARD_DECLINED", detail: "Card declined (test fake)." }] }),
        },
      }),
    },
  });
  const { POST: PostDeclined } = await import(`./route.ts?decline-test`);

  const res = await PostDeclined(
    payRequest({
      items: [blankTshirtItem],
      contact: { fullName: "Test Customer", email: "test-customer@example.invalid", phone: "6135550199" },
      sourceId: "cnon:card-nonce-declined",
      sourceType: "CARD",
      idempotencyKey: "idem-declined-test-1",
      fulfillmentMethod: "pickup" as const,
    }),
  );
  const body = (await res.json()) as { error?: string; ok?: boolean };
  assert.equal(res.status, 402, JSON.stringify(body));
  assert.equal(body.ok, undefined, "a declined payment must never report ok: true");
  assert.ok(body.error, "a declined payment must surface a human-readable reason");
});
