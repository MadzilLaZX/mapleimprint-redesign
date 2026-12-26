// Regression coverage for Round 3B's central safety fix: markOrderPaidAndNotify's n8n webhook
// call (and its Google Sheets order-row log) used to fire the instant their respective env vars
// were merely *set*, with no cross-check against which deployment this actually is. Preview
// carries a real, working N8N_ORDER_CONFIRMATION_WEBHOOK_URL pointed at n8n's real production
// automation -- so without this fix, a genuine Square Sandbox payment completed on Preview would
// have triggered real external automation. These tests exercise markOrderPaidAndNotify itself
// (not just the guard function in isolation, covered by externalDispatchGuard.test.ts) with a
// fake Supabase client standing in for the real one, confirming the real fetch/append calls are
// never reached outside a genuine Production deployment, and that the full would-be payload is
// captured locally instead.
import { test } from "node:test";
import assert from "node:assert/strict";
import { markOrderPaidAndNotify } from "./fulfillOrder.ts";
import { getSimulatedDispatchLog, clearSimulatedDispatchLog } from "../server/externalDispatchGuard.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function fakeAdminForPaidOrder(overrides?: { designProjectId?: string | null }): any {
  const line = {
    id: "line-1",
    productName: "Blank T-Shirt",
    categorySlug: "apparel",
    colourName: "Black",
    quantity: 1,
    sizeBreakdown: [{ size: "M", quantity: 1 }],
    designProjectId: overrides?.designProjectId ?? null,
    designSnapshot: null,
  };
  return {
    rpc: async (fn: string) => {
      assert.equal(fn, "mark_order_paid_and_sync_attempt");
      return {
        data: [
          {
            newly_paid: true,
            order_reference: "MO-TESTGUARD1",
            contact_name: "Jane Doe",
            contact_email: "jane@example.invalid",
            total_cents: 1999,
            already_emailed: false,
          },
        ],
        error: null,
      };
    },
    from: (table: string) => {
      if (table === "MapleOrderLine") {
        return { select: () => ({ eq: async () => ({ data: [line] }) }) };
      }
      if (table === "MapleOrder") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { shippingAddress: null, subtotalCents: 1999, shippingCents: 0, taxCents: 0 } }),
            }),
          }),
          update: () => ({ eq: async () => ({}) }),
        };
      }
      throw new Error(`fakeAdminForPaidOrder: unexpected table "${table}"`);
    },
  };
}

function withEnv<T>(vars: Record<string, string | undefined>, fn: () => Promise<T>): Promise<T> {
  const originals: Record<string, string | undefined> = {};
  for (const key of Object.keys(vars)) {
    originals[key] = process.env[key];
    if (vars[key] === undefined) delete process.env[key];
    else process.env[key] = vars[key];
  }
  return fn().finally(() => {
    for (const key of Object.keys(originals)) {
      if (originals[key] === undefined) delete process.env[key];
      else process.env[key] = originals[key];
    }
  });
}

test("markOrderPaidAndNotify: outside a genuine Production deployment, the n8n webhook is never fetched, even with a real-looking URL configured", () =>
  withEnv(
    {
      VERCEL_ENV: "preview",
      NEXT_PUBLIC_SQUARE_ENVIRONMENT: "sandbox",
      N8N_ORDER_CONFIRMATION_WEBHOOK_URL: "https://n8n.example.invalid/real-production-webhook",
      GOOGLE_SHEET_ID: undefined,
    },
    async () => {
      clearSimulatedDispatchLog();
      let fetchCalls = 0;
      const originalFetch = globalThis.fetch;
      globalThis.fetch = (async () => {
        fetchCalls++;
        throw new Error("fetch must never be called outside a genuine Production deployment");
      }) as typeof fetch;
      try {
        await markOrderPaidAndNotify(fakeAdminForPaidOrder(), {
          orderId: "order-1",
          squareOrderId: "sq-order-1",
          squarePaymentId: "sq-payment-1",
        });
      } finally {
        globalThis.fetch = originalFetch;
      }
      assert.equal(fetchCalls, 0, "the n8n webhook must never be dispatched on Preview/Sandbox");

      const log = getSimulatedDispatchLog();
      const n8nEntry = log.find((e) => e.kind === "n8n-order-confirmation");
      assert.ok(n8nEntry, "the blocked n8n dispatch must be captured locally for inspection");
      assert.equal(n8nEntry?.reference, "MO-TESTGUARD1");
      const detail = n8nEntry?.detail as { reference: string; lines: unknown[] } | undefined;
      assert.equal(detail?.reference, "MO-TESTGUARD1");
      assert.equal(detail?.lines.length, 1, "the full payload, including line items, must be captured -- not just a flag");

      const sheetsEntry = log.find((e) => e.kind === "sheets-order-row");
      assert.ok(sheetsEntry, "the blocked Sheets order-row dispatch must also be captured locally");
      clearSimulatedDispatchLog();
    },
  ));

test("markOrderPaidAndNotify: a genuine Production deployment with a configured webhook DOES dispatch the real fetch", () =>
  withEnv(
    {
      VERCEL_ENV: "production",
      NEXT_PUBLIC_SQUARE_ENVIRONMENT: "production",
      N8N_ORDER_CONFIRMATION_WEBHOOK_URL: "https://n8n.example.invalid/real-production-webhook",
      GOOGLE_SHEET_ID: undefined,
    },
    async () => {
      clearSimulatedDispatchLog();
      let fetchCalls = 0;
      let fetchedUrl: string | undefined;
      const originalFetch = globalThis.fetch;
      globalThis.fetch = (async (url: string) => {
        fetchCalls++;
        fetchedUrl = url;
        return new Response("ok", { status: 200 });
      }) as typeof fetch;
      try {
        await markOrderPaidAndNotify(fakeAdminForPaidOrder(), {
          orderId: "order-2",
          squareOrderId: "sq-order-2",
          squarePaymentId: "sq-payment-2",
        });
      } finally {
        globalThis.fetch = originalFetch;
      }
      assert.equal(fetchCalls, 1, "a genuine Production deployment must still be able to dispatch the real webhook");
      assert.equal(fetchedUrl, "https://n8n.example.invalid/real-production-webhook");

      const log = getSimulatedDispatchLog();
      assert.equal(log.find((e) => e.kind === "n8n-order-confirmation"), undefined, "a real dispatch must not also be logged as simulated");
      clearSimulatedDispatchLog();
    },
  ));

test("markOrderPaidAndNotify: with no N8N_ORDER_CONFIRMATION_WEBHOOK_URL configured at all, nothing is fetched and the capture reason says so", () =>
  withEnv(
    {
      VERCEL_ENV: undefined,
      NEXT_PUBLIC_SQUARE_ENVIRONMENT: undefined,
      N8N_ORDER_CONFIRMATION_WEBHOOK_URL: undefined,
      GOOGLE_SHEET_ID: undefined,
    },
    async () => {
      clearSimulatedDispatchLog();
      let fetchCalls = 0;
      const originalFetch = globalThis.fetch;
      globalThis.fetch = (async () => {
        fetchCalls++;
        throw new Error("fetch must never be called when no webhook URL is configured");
      }) as typeof fetch;
      try {
        await markOrderPaidAndNotify(fakeAdminForPaidOrder(), {
          orderId: "order-3",
          squareOrderId: "sq-order-3",
          squarePaymentId: "sq-payment-3",
        });
      } finally {
        globalThis.fetch = originalFetch;
      }
      assert.equal(fetchCalls, 0);
      const entry = getSimulatedDispatchLog().find((e) => e.kind === "n8n-order-confirmation");
      assert.match(entry?.reason ?? "", /not configured/);
      clearSimulatedDispatchLog();
    },
  ));
