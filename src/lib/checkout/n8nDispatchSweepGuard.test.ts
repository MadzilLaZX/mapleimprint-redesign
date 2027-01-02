// Regression coverage for Round 3B's central safety fix (canDispatchRealFulfillmentSideEffect),
// re-homed here 2027-01-03 ("N8N AND ASSET FULFILLMENT") now that the n8n order-confirmation
// webhook dispatch itself has moved out of markOrderPaidAndNotify into
// n8nDispatchSweep.ts's findPendingN8nDispatches() -- see fulfillOrderExternalDispatchGuard.
// test.ts's header for what moved and why. These tests exercise the real `send` closure
// findPendingN8nDispatches builds for a genuinely-ready order, confirming the real fetch is never
// reached outside a genuine Production deployment, and that the would-be payload is captured
// locally instead -- the exact property the old, now-removed inline-dispatch tests covered for
// the previous call site.
import { test } from "node:test";
import assert from "node:assert/strict";
import { findPendingN8nDispatches } from "./n8nDispatchSweep.ts";
import { getSimulatedDispatchLog, clearSimulatedDispatchLog } from "../server/externalDispatchGuard.ts";

const order = {
  id: "order-1",
  reference: "MO-TESTGUARD1",
  contactName: "Jane Doe",
  contactEmail: "jane@example.invalid",
  totalCents: 1999,
  subtotalCents: 1999,
  shippingCents: 0,
  taxCents: 0,
  shippingAddress: null,
  orderNotes: null,
  squareLocationId: null,
  n8nDispatchAttempts: 0,
};
// A BLANK line (no designProjectId) is always export-ready -- keeps this fake free of any
// DesignProject/Asset/Storage plumbing, since buildFileInventory never queries those tables when
// no line has a designProjectId or an assistanceBrief/designSnapshot asset reference.
const line = {
  id: "line-1",
  orderId: "order-1",
  productName: "Blank T-Shirt",
  categorySlug: "apparel",
  colourName: "Black",
  quantity: 1,
  sizeBreakdown: null,
  unitPriceCents: 1999,
  lineTotalCents: 1999,
  customizationType: "BLANK",
  designProjectId: null,
  designSnapshot: null,
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function fakeAdminForPendingOrder(): any {
  let mapleOrderCalls = 0;
  return {
    from(table: string) {
      if (table === "MapleOrder") {
        mapleOrderCalls++;
        const isFirstCall = mapleOrderCalls === 1; // first call = "unclaimed" query, second = "stale"
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const builder: any = {
          eq: () => builder,
          is: () => builder,
          lt: () => builder,
          order: () => builder,
          limit: async () => ({ data: isFirstCall ? [order] : [] }),
        };
        return { select: () => builder };
      }
      if (table === "MapleOrderLine") {
        return { select: () => ({ in: async () => ({ data: [line] }) }) };
      }
      throw new Error(`fakeAdminForPendingOrder: unexpected table "${table}"`);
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

test("findPendingN8nDispatches: outside a genuine Production deployment, send() never fetches, even with a real-looking URL configured", () =>
  withEnv(
    { VERCEL_ENV: "preview", NEXT_PUBLIC_SQUARE_ENVIRONMENT: "sandbox", N8N_ORDER_CONFIRMATION_WEBHOOK_URL: "https://n8n.example.invalid/real-production-webhook" },
    async () => {
      clearSimulatedDispatchLog();
      const { ready } = await findPendingN8nDispatches(fakeAdminForPendingOrder(), new Date(), 60_000);
      assert.equal(ready.length, 1);

      let fetchCalls = 0;
      const originalFetch = globalThis.fetch;
      globalThis.fetch = (async () => {
        fetchCalls++;
        throw new Error("fetch must never be called outside a genuine Production deployment");
      }) as typeof fetch;
      let sendResult: boolean;
      try {
        sendResult = await ready[0].send();
      } finally {
        globalThis.fetch = originalFetch;
      }
      assert.equal(fetchCalls, 0, "the n8n webhook must never be dispatched on Preview/Sandbox");
      assert.equal(sendResult, true, "a simulated (non-real) dispatch still reports success to the outbox -- it's the deliberate alternative to a real fetch, never a failure to retry");

      const entry = getSimulatedDispatchLog().find((e) => e.kind === "n8n-order-confirmation");
      assert.ok(entry, "the blocked dispatch must be captured locally for inspection");
      assert.equal(entry?.reference, "MO-TESTGUARD1");
      const detail = entry?.detail as { reference: string; lines: unknown[] } | undefined;
      assert.equal(detail?.reference, "MO-TESTGUARD1");
      assert.equal(detail?.lines.length, 1, "the full payload, including line items, must be captured -- not just a flag");
      clearSimulatedDispatchLog();
    },
  ));

test("findPendingN8nDispatches: a genuine Production deployment with a configured webhook DOES dispatch the real fetch", () =>
  withEnv(
    { VERCEL_ENV: "production", NEXT_PUBLIC_SQUARE_ENVIRONMENT: "production", N8N_ORDER_CONFIRMATION_WEBHOOK_URL: "https://n8n.example.invalid/real-production-webhook" },
    async () => {
      clearSimulatedDispatchLog();
      const { ready } = await findPendingN8nDispatches(fakeAdminForPendingOrder(), new Date(), 60_000);
      assert.equal(ready.length, 1);

      let fetchCalls = 0;
      let fetchedUrl: string | undefined;
      const originalFetch = globalThis.fetch;
      globalThis.fetch = (async (url: string) => {
        fetchCalls++;
        fetchedUrl = url;
        return new Response("ok", { status: 200 });
      }) as typeof fetch;
      let sendResult: boolean;
      try {
        sendResult = await ready[0].send();
      } finally {
        globalThis.fetch = originalFetch;
      }
      assert.equal(fetchCalls, 1, "a genuine Production deployment must still be able to dispatch the real webhook");
      assert.equal(fetchedUrl, "https://n8n.example.invalid/real-production-webhook");
      assert.equal(sendResult, true);
      assert.equal(getSimulatedDispatchLog().find((e) => e.kind === "n8n-order-confirmation"), undefined, "a real dispatch must not also be logged as simulated");
      clearSimulatedDispatchLog();
    },
  ));

test("findPendingN8nDispatches: with no N8N_ORDER_CONFIRMATION_WEBHOOK_URL configured at all, send() never fetches and the capture reason says so", () =>
  withEnv({ VERCEL_ENV: undefined, NEXT_PUBLIC_SQUARE_ENVIRONMENT: undefined, N8N_ORDER_CONFIRMATION_WEBHOOK_URL: undefined }, async () => {
    clearSimulatedDispatchLog();
    const { ready } = await findPendingN8nDispatches(fakeAdminForPendingOrder(), new Date(), 60_000);
    assert.equal(ready.length, 1);

    let fetchCalls = 0;
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () => {
      fetchCalls++;
      throw new Error("fetch must never be called when no webhook URL is configured");
    }) as typeof fetch;
    try {
      await ready[0].send();
    } finally {
      globalThis.fetch = originalFetch;
    }
    assert.equal(fetchCalls, 0);
    const entry = getSimulatedDispatchLog().find((e) => e.kind === "n8n-order-confirmation");
    assert.match(entry?.reason ?? "", /not configured/);
    clearSimulatedDispatchLog();
  }));

test("findPendingN8nDispatches: a real fetch that resolves non-2xx is reported as a failed send, not a success", () =>
  withEnv(
    { VERCEL_ENV: "production", NEXT_PUBLIC_SQUARE_ENVIRONMENT: "production", N8N_ORDER_CONFIRMATION_WEBHOOK_URL: "https://n8n.example.invalid/real-production-webhook" },
    async () => {
      const { ready } = await findPendingN8nDispatches(fakeAdminForPendingOrder(), new Date(), 60_000);
      const originalFetch = globalThis.fetch;
      globalThis.fetch = (async () => new Response("error", { status: 500 })) as typeof fetch;
      let sendResult: boolean;
      try {
        sendResult = await ready[0].send();
      } finally {
        globalThis.fetch = originalFetch;
      }
      assert.equal(sendResult, false, "a non-2xx response must never be treated as a confirmed delivery");
    },
  ));
