// Regression coverage for Round 3B's central safety fix: markOrderPaidAndNotify's Google Sheets
// order-row log used to fire the instant GOOGLE_SHEET_ID was merely *set*, with no cross-check
// against which deployment this actually is. These tests exercise markOrderPaidAndNotify itself
// (not just the guard function in isolation, covered by externalDispatchGuard.test.ts) with a
// fake Supabase client standing in for the real one, confirming the real append call is never
// reached outside a genuine Production deployment, and that the full would-be payload is captured
// locally instead.
//
// 2027-01-03 ("N8N AND ASSET FULFILLMENT"): this file used to cover the SAME guard applied to the
// n8n order-confirmation webhook too -- that dispatch has since moved out of
// markOrderPaidAndNotify entirely, into n8nDispatchSweep.ts's findPendingN8nDispatches() (see
// fulfillOrder.ts's removal comment for why). The equivalent guard coverage for n8n now lives in
// n8nDispatchSweepGuard.test.ts, against that new call site.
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

test("markOrderPaidAndNotify: outside a genuine Production deployment, the Sheets order-row log is never dispatched for real, and the full payload is captured locally", () =>
  withEnv({ VERCEL_ENV: "preview", NEXT_PUBLIC_SQUARE_ENVIRONMENT: "sandbox", GOOGLE_SHEET_ID: undefined }, async () => {
    clearSimulatedDispatchLog();
    await markOrderPaidAndNotify(fakeAdminForPaidOrder(), {
      orderId: "order-1",
      squareOrderId: "sq-order-1",
      squarePaymentId: "sq-payment-1",
    });

    const log = getSimulatedDispatchLog();
    const sheetsEntry = log.find((e) => e.kind === "sheets-order-row");
    assert.ok(sheetsEntry, "the blocked Sheets order-row dispatch must be captured locally for inspection");
    assert.equal(sheetsEntry?.reference, "MO-TESTGUARD1");
    clearSimulatedDispatchLog();
  }));

test("markOrderPaidAndNotify: a genuine Production deployment's Sheets order-row log is NOT simulated (the real dispatch path is taken)", () =>
  withEnv({ VERCEL_ENV: "production", NEXT_PUBLIC_SQUARE_ENVIRONMENT: "production", GOOGLE_SHEET_ID: undefined }, async () => {
    clearSimulatedDispatchLog();
    await markOrderPaidAndNotify(fakeAdminForPaidOrder(), {
      orderId: "order-2",
      squareOrderId: "sq-order-2",
      squarePaymentId: "sq-payment-2",
    });

    const log = getSimulatedDispatchLog();
    assert.equal(log.find((e) => e.kind === "sheets-order-row"), undefined, "a genuine Production deployment must take the real dispatch path, not the simulated one");
    clearSimulatedDispatchLog();
  }));
