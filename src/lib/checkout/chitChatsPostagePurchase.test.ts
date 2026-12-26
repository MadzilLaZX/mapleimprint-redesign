import { test } from "node:test";
import assert from "node:assert/strict";
import {
  purchasePostageForQuote,
  purchasePostageForOrder,
  fetchChitChatsShipment,
  ChitChatsPostageAuthError,
  ChitChatsPostageAmbiguousOutcomeError,
  ChitChatsPostagePurchaseDisabledError,
  ChitChatsPostagePurchaseCoordinationRequiredError,
  type ChitChatsPostagePurchaser,
  type ChitChatsShipmentSnapshot,
} from "./chitChatsPostagePurchase.ts";
import {
  InMemoryChitChatsQuoteStore,
  buildQuoteFingerprint,
  generateOwnerToken,
  type ChitChatsPersistedQuoteKey,
} from "./chitChatsQuoteStore.ts";
import type { ShippingOption } from "./shippingProvider";
import { InMemoryChitChatsPostagePurchaseClaimStore, ChitChatsPostagePurchaseClaimSchemaError } from "./chitChatsPostagePurchaseClaim.ts";

const keyInput: ChitChatsPersistedQuoteKey = {
  address: { province: "ON", country: "CA", postalCode: "K1V 8B9", name: "Jamie", addressLine1: "123 Main St", city: "Ottawa" },
  subtotalCents: 1000,
  pkg: { weightLb: 1, dimensionsIn: null },
};
const fingerprint = buildQuoteFingerprint(keyInput);
const now = new Date("2026-11-13T00:00:00Z");
const expiresAt = new Date("2026-11-13T00:10:00Z");
const leaseExpiresAt = new Date("2026-11-13T00:00:30Z");

function fakeShipment(overrides: Partial<ChitChatsShipmentSnapshot> = {}): ChitChatsShipmentSnapshot {
  return {
    id: "ship_abc123",
    status: "ready",
    trackingUrl: null,
    carrierTrackingCode: null,
    postageLabelPngUrl: null,
    postageLabelPdfUrl: null,
    postageLabelZplUrl: null,
    purchaseAmount: "12.34",
    ...overrides,
  };
}

/** Test-only setup helper -- claims then fills a quote, mirroring what
 *  ChitChatsQuoteCoordinator.getOrCreateQuote() does for real, so these tests exercise
 *  purchasePostageForQuote() against a realistically-shaped 'ready' row. */
async function claimAndFill(store: InMemoryChitChatsQuoteStore, rates: ShippingOption[], shipmentId: string | null) {
  const ownerToken = generateOwnerToken();
  const outcome = await store.claimOrInspect(keyInput, fingerprint, now, ownerToken, expiresAt, leaseExpiresAt);
  if (outcome.kind !== "owner") throw new Error("test setup assumption violated: expected to win the claim");
  await store.fill(fingerprint, outcome.ownerToken, rates, shipmentId);
}

test("purchasePostageForQuote: throws if the quote doesn't exist (expired, never completed, or wrong fingerprint)", async () => {
  const store = new InMemoryChitChatsQuoteStore();
  await assert.rejects(() => purchasePostageForQuote(store, fingerprint, "chit_chats_select", now), /expired or was never completed/);
});

test("purchasePostageForQuote: throws if the quote has no associated Chit Chats shipment id", async () => {
  const store = new InMemoryChitChatsQuoteStore();
  await claimAndFill(store, [{ id: "cc", label: "Chit Chats", cents: 1850 }], null); // no shipment id
  await assert.rejects(() => purchasePostageForQuote(store, fingerprint, "chit_chats_select", now), /nothing to purchase postage for/);
});

test("purchasePostageForQuote: a successful purchase calls the purchaser with the real shipment id and marks the quote purchased", async () => {
  const store = new InMemoryChitChatsQuoteStore();
  await claimAndFill(store, [{ id: "cc", label: "Chit Chats", cents: 1850 }], "ship_abc123");

  let receivedId: string | null = null;
  let receivedPostageType: string | null = null;
  const fakePurchaser: ChitChatsPostagePurchaser = async (id, postageType) => {
    receivedId = id;
    receivedPostageType = postageType;
    return fakeShipment({ id });
  };

  const result = await purchasePostageForQuote(store, fingerprint, "chit_chats_select", now, fakePurchaser);
  assert.equal(receivedId, "ship_abc123");
  assert.equal(receivedPostageType, "chit_chats_select");
  assert.equal(result.id, "ship_abc123");

  const quote = await store.findReady(fingerprint, now);
  assert.ok(quote?.purchasedAt, "the quote must be marked purchased after a successful buy");
});

test("purchasePostageForQuote: calling it twice throws the second time -- never purchases postage twice", async () => {
  const store = new InMemoryChitChatsQuoteStore();
  await claimAndFill(store, [{ id: "cc", label: "Chit Chats", cents: 1850 }], "ship_abc123");

  let purchaseCalls = 0;
  const countingPurchaser: ChitChatsPostagePurchaser = async (id) => {
    purchaseCalls++;
    return fakeShipment({ id });
  };

  await purchasePostageForQuote(store, fingerprint, "chit_chats_select", now, countingPurchaser);
  await assert.rejects(
    () => purchasePostageForQuote(store, fingerprint, "chit_chats_select", now, countingPurchaser),
    /already been purchased/,
  );

  assert.equal(purchaseCalls, 1, "a quote already marked purchased must never trigger a second real purchase call");
});

test("purchasePostageForQuote: the default purchaser is disabled by default -- throws without reaching the network", async () => {
  const store = new InMemoryChitChatsQuoteStore();
  await claimAndFill(store, [{ id: "cc", label: "Chit Chats", cents: 1850 }], "ship_abc123");
  await assert.rejects(() => purchasePostageForQuote(store, fingerprint, "chit_chats_select", now), ChitChatsPostagePurchaseDisabledError);
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function fakeAdminForOrderQuote(row: Record<string, unknown> | null): any {
  return {
    from(table: string) {
      if (table !== "MapleOrderShippingQuote") throw new Error(`unexpected table ${table}`);
      return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row }) }) }) };
    },
  };
}

test("purchasePostageForOrder: throws if no stored quote exists for this order", async () => {
  await assert.rejects(() => purchasePostageForOrder(fakeAdminForOrderQuote(null), "order-1", "chit_chats_select"), /No stored shipping quote/);
});

test("purchasePostageForOrder: throws if the stored quote has no Chit Chats shipment id", async () => {
  await assert.rejects(
    () => purchasePostageForOrder(fakeAdminForOrderQuote({ chitChatsShipmentId: null }), "order-1", "chit_chats_select"),
    /nothing to purchase postage for/,
  );
});

test("purchasePostageForOrder: a pending shipment is purchased via the real adapter and returns 'purchased'", async () => {
  let receivedId: string | null = null;
  const fakePurchaser: ChitChatsPostagePurchaser = async (id) => {
    receivedId = id;
    return fakeShipment({ id, status: "ready" });
  };
  const statusFetcher = async (id: string) => fakeShipment({ id, status: "pending", purchaseAmount: null });

  const result = await purchasePostageForOrder(
    fakeAdminForOrderQuote({ chitChatsShipmentId: "ship_xyz" }),
    "order-1",
    "chit_chats_select",
    fakePurchaser,
    statusFetcher,
  );
  assert.equal(receivedId, "ship_xyz");
  assert.equal(result.kind, "purchased");
});

test("purchasePostageForOrder: a shipment already 'ready' is reported as already_purchased -- never calls the purchaser again", async () => {
  let purchaseCalls = 0;
  const fakePurchaser: ChitChatsPostagePurchaser = async (id) => {
    purchaseCalls++;
    return fakeShipment({ id });
  };
  const statusFetcher = async (id: string) => fakeShipment({ id, status: "ready", purchaseAmount: "12.34" });

  const result = await purchasePostageForOrder(
    fakeAdminForOrderQuote({ chitChatsShipmentId: "ship_xyz" }),
    "order-1",
    "chit_chats_select",
    fakePurchaser,
    statusFetcher,
  );
  assert.equal(result.kind, "already_purchased");
  assert.equal(purchaseCalls, 0, "an already-purchased shipment must never trigger a second real purchase call");
});

test("purchasePostageForOrder: a shipment mid-purchase ('postage_requested') is reported as reconciliation_required -- never calls the purchaser", async () => {
  let purchaseCalls = 0;
  const fakePurchaser: ChitChatsPostagePurchaser = async (id) => {
    purchaseCalls++;
    return fakeShipment({ id });
  };
  const statusFetcher = async (id: string) => fakeShipment({ id, status: "postage_requested", purchaseAmount: null });

  const result = await purchasePostageForOrder(
    fakeAdminForOrderQuote({ chitChatsShipmentId: "ship_xyz" }),
    "order-1",
    "chit_chats_select",
    fakePurchaser,
    statusFetcher,
  );
  assert.equal(result.kind, "reconciliation_required");
  assert.equal(purchaseCalls, 0, "a shipment whose purchase is already in flight must never be bought a second time");
});

test("purchasePostageForOrder: the default purchaser is disabled by default", async () => {
  const statusFetcher = async (id: string) => fakeShipment({ id, status: "pending", purchaseAmount: null });
  await assert.rejects(
    () => purchasePostageForOrder(fakeAdminForOrderQuote({ chitChatsShipmentId: "ship_xyz" }), "order-1", "chit_chats_select", undefined, statusFetcher),
    ChitChatsPostagePurchaseDisabledError,
  );
});

test("purchasePostageForOrder: concurrent calls for the SAME shipment id share one in-flight attempt -- the purchaser runs only once", async () => {
  let purchaseCalls = 0;
  let statusCalls = 0;
  const fakePurchaser: ChitChatsPostagePurchaser = async (id) => {
    purchaseCalls++;
    await new Promise((resolve) => setTimeout(resolve, 10));
    return fakeShipment({ id, status: "ready" });
  };
  const statusFetcher = async (id: string) => {
    statusCalls++;
    return fakeShipment({ id, status: "pending", purchaseAmount: null });
  };

  const admin = fakeAdminForOrderQuote({ chitChatsShipmentId: "ship_concurrent" });
  const [a, b] = await Promise.all([
    purchasePostageForOrder(admin, "order-1", "chit_chats_select", fakePurchaser, statusFetcher),
    purchasePostageForOrder(admin, "order-1", "chit_chats_select", fakePurchaser, statusFetcher),
  ]);

  assert.equal(purchaseCalls, 1, "two near-simultaneous requests for the same shipment must only purchase once");
  assert.equal(statusCalls, 1, "the second request should share the first's in-flight attempt, not re-check status independently");
  assert.equal(a.kind, "purchased");
  assert.deepEqual(a, b, "both callers should observe the exact same outcome");
});

test("fetchChitChatsShipment: without credentials, throws without attempting a network call", async () => {
  const ORIGINAL_CLIENT_ID = process.env.CHIT_CHATS_CLIENT_ID;
  const ORIGINAL_TOKEN = process.env.CHIT_CHATS_API_ACCESS_TOKEN;
  const ORIGINAL_FETCH = globalThis.fetch;
  delete process.env.CHIT_CHATS_CLIENT_ID;
  delete process.env.CHIT_CHATS_API_ACCESS_TOKEN;
  let called = false;
  globalThis.fetch = (async () => {
    called = true;
    throw new Error("must never be called");
  }) as typeof fetch;
  try {
    await assert.rejects(() => fetchChitChatsShipment("ship_abc"), /credentials are not configured/);
    assert.equal(called, false);
  } finally {
    if (ORIGINAL_CLIENT_ID === undefined) delete process.env.CHIT_CHATS_CLIENT_ID;
    else process.env.CHIT_CHATS_CLIENT_ID = ORIGINAL_CLIENT_ID;
    if (ORIGINAL_TOKEN === undefined) delete process.env.CHIT_CHATS_API_ACCESS_TOKEN;
    else process.env.CHIT_CHATS_API_ACCESS_TOKEN = ORIGINAL_TOKEN;
    globalThis.fetch = ORIGINAL_FETCH;
  }
});

function withFakeCredentials<T>(fn: () => Promise<T>): Promise<T> {
  const ORIGINAL_CLIENT_ID = process.env.CHIT_CHATS_CLIENT_ID;
  const ORIGINAL_TOKEN = process.env.CHIT_CHATS_API_ACCESS_TOKEN;
  const ORIGINAL_ENABLED = process.env.CHIT_CHATS_POSTAGE_PURCHASE_ENABLED;
  const ORIGINAL_FETCH = globalThis.fetch;
  process.env.CHIT_CHATS_CLIENT_ID = "test-client-id";
  process.env.CHIT_CHATS_API_ACCESS_TOKEN = "test-access-token";
  return fn().finally(() => {
    if (ORIGINAL_CLIENT_ID === undefined) delete process.env.CHIT_CHATS_CLIENT_ID;
    else process.env.CHIT_CHATS_CLIENT_ID = ORIGINAL_CLIENT_ID;
    if (ORIGINAL_TOKEN === undefined) delete process.env.CHIT_CHATS_API_ACCESS_TOKEN;
    else process.env.CHIT_CHATS_API_ACCESS_TOKEN = ORIGINAL_TOKEN;
    if (ORIGINAL_ENABLED === undefined) delete process.env.CHIT_CHATS_POSTAGE_PURCHASE_ENABLED;
    else process.env.CHIT_CHATS_POSTAGE_PURCHASE_ENABLED = ORIGINAL_ENABLED;
    globalThis.fetch = ORIGINAL_FETCH;
  });
}

test("fetchChitChatsShipment: a real 200 response is parsed into a snapshot", () =>
  withFakeCredentials(async () => {
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          shipment: {
            id: "ship_abc",
            status: "ready",
            tracking_url: "https://chitchats.com/tracking/ship_abc",
            carrier_tracking_code: "1Z999",
            postage_label_png_url: "https://example.com/label.png",
            postage_label_pdf_url: null,
            postage_label_zpl_url: null,
            purchase_amount: "12.34",
          },
        }),
        { status: 200 },
      )) as typeof fetch;
    const snapshot = await fetchChitChatsShipment("ship_abc");
    assert.equal(snapshot.status, "ready");
    assert.equal(snapshot.trackingUrl, "https://chitchats.com/tracking/ship_abc");
    assert.equal(snapshot.purchaseAmount, "12.34");
  }));

test("fetchChitChatsShipment: 401 throws ChitChatsPostageAuthError", () =>
  withFakeCredentials(async () => {
    globalThis.fetch = (async () => new Response(JSON.stringify({ error: { message: "Unauthorized" } }), { status: 401 })) as typeof fetch;
    await assert.rejects(() => fetchChitChatsShipment("ship_abc"), ChitChatsPostageAuthError);
  }));

test("fetchChitChatsShipment: 404 throws a clear not-found error", () =>
  withFakeCredentials(async () => {
    globalThis.fetch = (async () => new Response(JSON.stringify({ error: { message: "Not Found" } }), { status: 404 })) as typeof fetch;
    await assert.rejects(() => fetchChitChatsShipment("ship_abc"), /no record of this shipment/);
  }));

test("fetchChitChatsShipment: network failure throws a clear, non-ambiguous error (this is a read, not a purchase)", () =>
  withFakeCredentials(async () => {
    globalThis.fetch = (async () => {
      throw new Error("network down");
    }) as typeof fetch;
    await assert.rejects(() => fetchChitChatsShipment("ship_abc"), /couldn't reach chit chats/i);
  }));

// The real buy adapter is not exported directly (purchasePostageForOrder/purchasePostageForQuote's
// default parameter is private to this module) -- its gate, auth, validation, timeout, and
// ambiguous-response behavior is exercised through purchasePostageForOrder with the REAL default
// purchaser by enabling the gate and mocking global.fetch, which is the only way to reach it from
// outside this module, exactly mirroring how it would really be invoked.
// Since the fail-closed invariant below requires durable claim coordination to be enabled AND
// successfully acquired before ANY real purchase attempt, every test of the real adapter's own
// behavior through purchasePostageForOrder (as opposed to testing orchestration directly) must
// now also enable POSTAGE_PURCHASE_DURABLE_CLAIM_ENABLED and supply a working claim store -- this
// is not incidental test plumbing, it's the realistic shape of the only way these code paths will
// ever actually be reachable once real purchasing is activated.
function withRealAdapterReachable<T>(fn: () => Promise<T>): Promise<T> {
  const ORIGINAL_VERCEL_ENV = process.env.VERCEL_ENV;
  const ORIGINAL_SQUARE_ENV = process.env.NEXT_PUBLIC_SQUARE_ENVIRONMENT;
  return withFakeCredentials(() =>
    withPostagePurchaseClaimGate(() => {
      process.env.CHIT_CHATS_POSTAGE_PURCHASE_ENABLED = "true";
      // isChitChatsPostagePurchaseEnabled now also requires a genuine Production deployment
      // (canDispatchRealFulfillmentSideEffect) -- these tests are exercising the real adapter's
      // OWN behavior once reachable, not the environment gate itself (see
      // chitChatsPostagePurchaseGate.test.ts for that), so they simulate the one deployment shape
      // where the flag being on is actually meaningful.
      process.env.VERCEL_ENV = "production";
      process.env.NEXT_PUBLIC_SQUARE_ENVIRONMENT = "production";
      return fn().finally(() => {
        if (ORIGINAL_VERCEL_ENV === undefined) delete process.env.VERCEL_ENV;
        else process.env.VERCEL_ENV = ORIGINAL_VERCEL_ENV;
        if (ORIGINAL_SQUARE_ENV === undefined) delete process.env.NEXT_PUBLIC_SQUARE_ENVIRONMENT;
        else process.env.NEXT_PUBLIC_SQUARE_ENVIRONMENT = ORIGINAL_SQUARE_ENV;
      });
    }),
  );
}

test("real adapter (gate enabled): a successful 200 buy response is parsed and the quote is NOT re-fetched afterward", () =>
  withRealAdapterReachable(async () => {
    let capturedMethod: string | undefined;
    let capturedBody: string | undefined;
    globalThis.fetch = (async (_url: string, init?: RequestInit) => {
      if (init?.method === "PATCH") {
        capturedMethod = init.method;
        capturedBody = init.body as string;
        return new Response(JSON.stringify({ shipment: { id: "ship_real", status: "ready", purchase_amount: "9.99" } }), { status: 200 });
      }
      return new Response(JSON.stringify({ shipment: { id: "ship_real", status: "pending", purchase_amount: null } }), { status: 200 });
    }) as typeof fetch;

    const result = await purchasePostageForOrder(
      fakeAdminForOrderQuote({ chitChatsShipmentId: "ship_real" }),
      "order-realadapter-1",
      "chit_chats_canada_tracked",
      undefined,
      undefined,
      new InMemoryChitChatsPostagePurchaseClaimStore(),
    );
    assert.equal(result.kind, "purchased");
    assert.equal(result.shipment.purchaseAmount, "9.99");
    assert.equal(capturedMethod, "PATCH");
    assert.equal(JSON.parse(capturedBody!).postage_type, "chit_chats_canada_tracked");
  }));

test("real adapter (gate enabled): 401 on the buy call throws ChitChatsPostageAuthError, postage not purchased", () =>
  withRealAdapterReachable(async () => {
    globalThis.fetch = (async (_url: string, init?: RequestInit) => {
      if (init?.method === "PATCH") return new Response(JSON.stringify({ error: { message: "Unauthorized" } }), { status: 401 });
      return new Response(JSON.stringify({ shipment: { id: "ship_real", status: "pending", purchase_amount: null } }), { status: 200 });
    }) as typeof fetch;
    await assert.rejects(
      () =>
        purchasePostageForOrder(
          fakeAdminForOrderQuote({ chitChatsShipmentId: "ship_real" }),
          "order-realadapter-2",
          "chit_chats_canada_tracked",
          undefined,
          undefined,
          new InMemoryChitChatsPostagePurchaseClaimStore(),
        ),
      ChitChatsPostageAuthError,
    );
  }));

test("real adapter (gate enabled): 400 on the buy call throws ChitChatsPostageValidationError with the real detail message", () =>
  withRealAdapterReachable(async () => {
    globalThis.fetch = (async (_url: string, init?: RequestInit) => {
      if (init?.method === "PATCH")
        return new Response(JSON.stringify({ error: { message: "postage_type is not valid for this shipment" } }), { status: 400 });
      return new Response(JSON.stringify({ shipment: { id: "ship_real", status: "pending", purchase_amount: null } }), { status: 200 });
    }) as typeof fetch;
    await assert.rejects(
      () =>
        purchasePostageForOrder(
          fakeAdminForOrderQuote({ chitChatsShipmentId: "ship_real" }),
          "order-realadapter-3",
          "bad_postage_type",
          undefined,
          undefined,
          new InMemoryChitChatsPostagePurchaseClaimStore(),
        ),
      /postage_type is not valid for this shipment/,
    );
  }));

test("real adapter (gate enabled): a timeout/network failure on the buy call is ambiguous, not a confirmed failure", () =>
  withRealAdapterReachable(async () => {
    globalThis.fetch = (async (_url: string, init?: RequestInit) => {
      if (init?.method === "PATCH") throw new Error("timed out");
      return new Response(JSON.stringify({ shipment: { id: "ship_real", status: "pending", purchase_amount: null } }), { status: 200 });
    }) as typeof fetch;
    await assert.rejects(
      () =>
        purchasePostageForOrder(
          fakeAdminForOrderQuote({ chitChatsShipmentId: "ship_real" }),
          "order-realadapter-4",
          "chit_chats_canada_tracked",
          undefined,
          undefined,
          new InMemoryChitChatsPostagePurchaseClaimStore(),
        ),
      ChitChatsPostageAmbiguousOutcomeError,
    );
  }));

test("real adapter (gate enabled): an unparseable 2xx response on the buy call is ambiguous, not a confirmed success", () =>
  withRealAdapterReachable(async () => {
    globalThis.fetch = (async (_url: string, init?: RequestInit) => {
      if (init?.method === "PATCH") return new Response("not json", { status: 200 });
      return new Response(JSON.stringify({ shipment: { id: "ship_real", status: "pending", purchase_amount: null } }), { status: 200 });
    }) as typeof fetch;
    await assert.rejects(
      () =>
        purchasePostageForOrder(
          fakeAdminForOrderQuote({ chitChatsShipmentId: "ship_real" }),
          "order-realadapter-5",
          "chit_chats_canada_tracked",
          undefined,
          undefined,
          new InMemoryChitChatsPostagePurchaseClaimStore(),
        ),
      ChitChatsPostageAmbiguousOutcomeError,
    );
  }));

test("real adapter (gate disabled by default, even with real credentials present): never reaches the network", () =>
  withFakeCredentials(async () => {
    let called = false;
    globalThis.fetch = (async (_url: string, init?: RequestInit) => {
      if (init?.method === "PATCH") called = true;
      return new Response(JSON.stringify({ shipment: { id: "ship_real", status: "pending", purchase_amount: null } }), { status: 200 });
    }) as typeof fetch;
    await assert.rejects(
      () => purchasePostageForOrder(fakeAdminForOrderQuote({ chitChatsShipmentId: "ship_real" }), "order-1", "chit_chats_canada_tracked"),
      ChitChatsPostagePurchaseDisabledError,
    );
    assert.equal(called, false, "the real buy endpoint must never be reached while the gate is off");
  }));

// Durable-claim wiring (POSTAGE_PURCHASE_DURABLE_CLAIM_ENABLED) -- exercised via an injected fake
// ChitChatsPostagePurchaseClaimStore (same posture as the in-memory fakes used throughout this
// codebase), not the real Supabase-backed store (that remains covered by
// chitChatsPostagePurchaseClaim.test.ts and the .pglite.test.ts real-database suite).
function withPostagePurchaseClaimGate<T>(fn: () => Promise<T>): Promise<T> {
  const ORIGINAL = process.env.POSTAGE_PURCHASE_DURABLE_CLAIM_ENABLED;
  process.env.POSTAGE_PURCHASE_DURABLE_CLAIM_ENABLED = "true";
  return fn().finally(() => {
    if (ORIGINAL === undefined) delete process.env.POSTAGE_PURCHASE_DURABLE_CLAIM_ENABLED;
    else process.env.POSTAGE_PURCHASE_DURABLE_CLAIM_ENABLED = ORIGINAL;
  });
}

test("durable claim (gate enabled): two concurrent purchase attempts for the same order -- only one reaches the real purchaser, the other is told to wait", () =>
  withPostagePurchaseClaimGate(async () => {
    const claimStore = new InMemoryChitChatsPostagePurchaseClaimStore();
    let purchaseCalls = 0;
    const purchaser: ChitChatsPostagePurchaser = async (id) => {
      purchaseCalls++;
      await new Promise((resolve) => setTimeout(resolve, 10));
      return { id, status: "ready", trackingUrl: null, carrierTrackingCode: null, postageLabelPngUrl: null, postageLabelPdfUrl: null, postageLabelZplUrl: null, purchaseAmount: "9.99" };
    };
    const statusFetcher = async (id: string) => ({ id, status: "pending", trackingUrl: null, carrierTrackingCode: null, postageLabelPngUrl: null, postageLabelPdfUrl: null, postageLabelZplUrl: null, purchaseAmount: null });

    const admin = fakeAdminForOrderQuote({ chitChatsShipmentId: "ship_claimed" });
    const [a, b] = await Promise.allSettled([
      purchasePostageForOrder(admin, "order-claim-1", "chit_chats_select", purchaser, statusFetcher, claimStore),
      purchasePostageForOrder(admin, "order-claim-1", "chit_chats_select", purchaser, statusFetcher, claimStore),
    ]);
    assert.equal(purchaseCalls, 1, "only the claim-winning request may ever call the real purchaser");
    const fulfilled = [a, b].filter((r) => r.status === "fulfilled");
    const rejected = [a, b].filter((r) => r.status === "rejected");
    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);
    assert.match((rejected[0] as PromiseRejectedResult).reason.message, /already purchasing postage/);
  }));

test("durable claim (gate enabled): a successful purchase marks the claim store PURCHASED", () =>
  withPostagePurchaseClaimGate(async () => {
    const claimStore = new InMemoryChitChatsPostagePurchaseClaimStore();
    const purchaser: ChitChatsPostagePurchaser = async (id) => ({ id, status: "ready", trackingUrl: null, carrierTrackingCode: null, postageLabelPngUrl: null, postageLabelPdfUrl: null, postageLabelZplUrl: null, purchaseAmount: "9.99" });
    const statusFetcher = async (id: string) => ({ id, status: "pending", trackingUrl: null, carrierTrackingCode: null, postageLabelPngUrl: null, postageLabelPdfUrl: null, postageLabelZplUrl: null, purchaseAmount: null });

    const result = await purchasePostageForOrder(fakeAdminForOrderQuote({ chitChatsShipmentId: "ship_a" }), "order-claim-2", "chit_chats_select", purchaser, statusFetcher, claimStore);
    assert.equal(result.kind, "purchased");
    assert.equal(claimStore.peek("order-claim-2")?.state, "PURCHASED");
  }));

test("durable claim (gate enabled): an ambiguous outcome marks the claim store RECONCILIATION_REQUIRED, never released for immediate retry", () =>
  withPostagePurchaseClaimGate(async () => {
    const claimStore = new InMemoryChitChatsPostagePurchaseClaimStore();
    const throwingPurchaser: ChitChatsPostagePurchaser = async (id) => {
      throw new ChitChatsPostageAmbiguousOutcomeError(id, "timed out");
    };
    const statusFetcher = async (id: string) => ({ id, status: "pending", trackingUrl: null, carrierTrackingCode: null, postageLabelPngUrl: null, postageLabelPdfUrl: null, postageLabelZplUrl: null, purchaseAmount: null });

    await assert.rejects(
      () => purchasePostageForOrder(fakeAdminForOrderQuote({ chitChatsShipmentId: "ship_a" }), "order-claim-3", "chit_chats_select", throwingPurchaser, statusFetcher, claimStore),
      ChitChatsPostageAmbiguousOutcomeError,
    );
    assert.equal(claimStore.peek("order-claim-3")?.state, "RECONCILIATION_REQUIRED");

    const retry = await purchasePostageForOrder(fakeAdminForOrderQuote({ chitChatsShipmentId: "ship_a" }), "order-claim-3", "chit_chats_select", throwingPurchaser, statusFetcher, claimStore);
    assert.equal(retry.kind, "reconciliation_required", "must never be automatically retried -- blocked until an explicit resolution");
  }));

test("durable claim (gate enabled): if the claim store hits a schema error (migration 019 not applied), falls back to the non-durable path instead of crashing or misreporting", () =>
  withPostagePurchaseClaimGate(async () => {
    const brokenClaimStore = {
      claim: async () => {
        throw new ChitChatsPostagePurchaseClaimSchemaError('column "postagePurchaseState" does not exist');
      },
      markPurchased: async () => true,
      markReconciliationRequired: async () => true,
      release: async () => true,
      resolveReconciliation: async () => true,
    };
    const purchaser: ChitChatsPostagePurchaser = async (id) => ({ id, status: "ready", trackingUrl: null, carrierTrackingCode: null, postageLabelPngUrl: null, postageLabelPdfUrl: null, postageLabelZplUrl: null, purchaseAmount: "9.99" });
    const statusFetcher = async (id: string) => ({ id, status: "pending", trackingUrl: null, carrierTrackingCode: null, postageLabelPngUrl: null, postageLabelPdfUrl: null, postageLabelZplUrl: null, purchaseAmount: null });

    const result = await purchasePostageForOrder(
      fakeAdminForOrderQuote({ chitChatsShipmentId: "ship_fallback" }),
      "order-claim-4",
      "chit_chats_select",
      purchaser,
      statusFetcher,
      brokenClaimStore,
    );
    assert.equal(result.kind, "purchased", "a broken claim store must never block or crash a purchase -- it falls back to the proven-safe path");
  }));

test("durable claim gate OFF (default): purchasePostageForOrder never consults the claim store at all", async () => {
  let claimCalled = false;
  const claimStore = {
    claim: async () => {
      claimCalled = true;
      return { kind: "claimed" as const, claimToken: "t" };
    },
    markPurchased: async () => true,
    markReconciliationRequired: async () => true,
    release: async () => true,
    resolveReconciliation: async () => true,
  };
  const purchaser: ChitChatsPostagePurchaser = async (id) => ({ id, status: "ready", trackingUrl: null, carrierTrackingCode: null, postageLabelPngUrl: null, postageLabelPdfUrl: null, postageLabelZplUrl: null, purchaseAmount: "9.99" });
  const statusFetcher = async (id: string) => ({ id, status: "pending", trackingUrl: null, carrierTrackingCode: null, postageLabelPngUrl: null, postageLabelPdfUrl: null, postageLabelZplUrl: null, purchaseAmount: null });
  delete process.env.POSTAGE_PURCHASE_DURABLE_CLAIM_ENABLED;

  await purchasePostageForOrder(fakeAdminForOrderQuote({ chitChatsShipmentId: "ship_x" }), "order-claim-5", "chit_chats_select", purchaser, statusFetcher, claimStore);
  assert.equal(claimCalled, false, "the claim store must be completely unreachable while the gate is off, by default, everywhere");
});

// Fail-closed invariant: "If CHIT_CHATS_POSTAGE_PURCHASE_ENABLED=true, durable claim coordination
// must be enabled, operational, and successfully acquired before any real Chit Chats buy request
// can occur." These tests exercise that invariant directly -- CHIT_CHATS_POSTAGE_PURCHASE_ENABLED
// is set to "true" in several of them, but every purchaser used is a counting fake, NEVER the
// real adapter with real credentials, and no test in this block ever reaches global.fetch. The
// one test that uses the REAL default purchaser keeps it OFF specifically to prove the two
// independent layers of defense stack correctly.

function withRealPurchaseGate<T>(fn: () => Promise<T>): Promise<T> {
  const ORIGINAL = process.env.CHIT_CHATS_POSTAGE_PURCHASE_ENABLED;
  const ORIGINAL_VERCEL_ENV = process.env.VERCEL_ENV;
  const ORIGINAL_SQUARE_ENV = process.env.NEXT_PUBLIC_SQUARE_ENVIRONMENT;
  process.env.CHIT_CHATS_POSTAGE_PURCHASE_ENABLED = "true";
  // isChitChatsPostagePurchaseEnabled() also requires a genuine Production deployment now
  // (canDispatchRealFulfillmentSideEffect) -- these FAIL-CLOSED tests are specifically about the
  // claim-coordination invariant, which only matters once the flag is genuinely "enabled," so the
  // Production pairing has to be real here or every test in this block would silently degrade into
  // re-testing the already-covered "flag disabled" path instead of claim-coordination fail-closed
  // behavior.
  process.env.VERCEL_ENV = "production";
  process.env.NEXT_PUBLIC_SQUARE_ENVIRONMENT = "production";
  return fn().finally(() => {
    if (ORIGINAL === undefined) delete process.env.CHIT_CHATS_POSTAGE_PURCHASE_ENABLED;
    else process.env.CHIT_CHATS_POSTAGE_PURCHASE_ENABLED = ORIGINAL;
    if (ORIGINAL_VERCEL_ENV === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = ORIGINAL_VERCEL_ENV;
    if (ORIGINAL_SQUARE_ENV === undefined) delete process.env.NEXT_PUBLIC_SQUARE_ENVIRONMENT;
    else process.env.NEXT_PUBLIC_SQUARE_ENVIRONMENT = ORIGINAL_SQUARE_ENV;
  });
}

test("FAIL-CLOSED: real purchasing enabled + durable claim gate DISABLED -- refuses to purchase, never calls the purchaser", () =>
  withRealPurchaseGate(async () => {
    delete process.env.POSTAGE_PURCHASE_DURABLE_CLAIM_ENABLED;
    let purchaseCalls = 0;
    const purchaser: ChitChatsPostagePurchaser = async (id) => {
      purchaseCalls++;
      return { id, status: "ready", trackingUrl: null, carrierTrackingCode: null, postageLabelPngUrl: null, postageLabelPdfUrl: null, postageLabelZplUrl: null, purchaseAmount: "9.99" };
    };
    const statusFetcher = async (id: string) => ({ id, status: "pending", trackingUrl: null, carrierTrackingCode: null, postageLabelPngUrl: null, postageLabelPdfUrl: null, postageLabelZplUrl: null, purchaseAmount: null });

    await assert.rejects(
      () => purchasePostageForOrder(fakeAdminForOrderQuote({ chitChatsShipmentId: "ship_a" }), "order-failclosed-1", "chit_chats_select", purchaser, statusFetcher),
      ChitChatsPostagePurchaseCoordinationRequiredError,
    );
    assert.equal(purchaseCalls, 0, "a billable purchase must NEVER be attempted without durable claim coordination enabled");
  }));

test("FAIL-CLOSED: real purchasing enabled + durable claim gate ON + claim store hits a schema error (migration 019 missing) -- refuses to purchase, never falls back", () =>
  withRealPurchaseGate(() =>
    withPostagePurchaseClaimGate(async () => {
      const brokenClaimStore = {
        claim: async () => {
          throw new ChitChatsPostagePurchaseClaimSchemaError('column "postagePurchaseState" does not exist');
        },
        markPurchased: async () => true,
        markReconciliationRequired: async () => true,
        release: async () => true,
        resolveReconciliation: async () => true,
      };
      let purchaseCalls = 0;
      const purchaser: ChitChatsPostagePurchaser = async (id) => {
        purchaseCalls++;
        return { id, status: "ready", trackingUrl: null, carrierTrackingCode: null, postageLabelPngUrl: null, postageLabelPdfUrl: null, postageLabelZplUrl: null, purchaseAmount: "9.99" };
      };
      const statusFetcher = async (id: string) => ({ id, status: "pending", trackingUrl: null, carrierTrackingCode: null, postageLabelPngUrl: null, postageLabelPdfUrl: null, postageLabelZplUrl: null, purchaseAmount: null });

      await assert.rejects(
        () =>
          purchasePostageForOrder(
            fakeAdminForOrderQuote({ chitChatsShipmentId: "ship_a" }),
            "order-failclosed-2",
            "chit_chats_select",
            purchaser,
            statusFetcher,
            brokenClaimStore,
          ),
        ChitChatsPostagePurchaseCoordinationRequiredError,
      );
      assert.equal(purchaseCalls, 0, "a broken claim store must block a billable purchase outright when real purchasing is enabled -- never degrade to the non-durable path");
    }),
  ));

test("FAIL-CLOSED: real purchasing enabled + durable claim gate ON + another request already holds the claim -- refuses to purchase", () =>
  withRealPurchaseGate(() =>
    withPostagePurchaseClaimGate(async () => {
      const claimStore = new InMemoryChitChatsPostagePurchaseClaimStore();
      await claimStore.claim("order-failclosed-3", new Date()); // simulate another in-flight request already holding the claim
      let purchaseCalls = 0;
      const purchaser: ChitChatsPostagePurchaser = async (id) => {
        purchaseCalls++;
        return { id, status: "ready", trackingUrl: null, carrierTrackingCode: null, postageLabelPngUrl: null, postageLabelPdfUrl: null, postageLabelZplUrl: null, purchaseAmount: "9.99" };
      };
      const statusFetcher = async (id: string) => ({ id, status: "pending", trackingUrl: null, carrierTrackingCode: null, postageLabelPngUrl: null, postageLabelPdfUrl: null, postageLabelZplUrl: null, purchaseAmount: null });

      await assert.rejects(
        () => purchasePostageForOrder(fakeAdminForOrderQuote({ chitChatsShipmentId: "ship_a" }), "order-failclosed-3", "chit_chats_select", purchaser, statusFetcher, claimStore),
        /already purchasing postage/,
      );
      assert.equal(purchaseCalls, 0, "concurrent requests must never bypass the claim, even with real purchasing enabled");
    }),
  ));

test("FAIL-CLOSED: real purchasing enabled + durable claim gate ON + claim successfully acquired -- the purchase proceeds exactly once", () =>
  withRealPurchaseGate(() =>
    withPostagePurchaseClaimGate(async () => {
      const claimStore = new InMemoryChitChatsPostagePurchaseClaimStore();
      let purchaseCalls = 0;
      const purchaser: ChitChatsPostagePurchaser = async (id) => {
        purchaseCalls++;
        return { id, status: "ready", trackingUrl: null, carrierTrackingCode: null, postageLabelPngUrl: null, postageLabelPdfUrl: null, postageLabelZplUrl: null, purchaseAmount: "9.99" };
      };
      const statusFetcher = async (id: string) => ({ id, status: "pending", trackingUrl: null, carrierTrackingCode: null, postageLabelPngUrl: null, postageLabelPdfUrl: null, postageLabelZplUrl: null, purchaseAmount: null });

      const result = await purchasePostageForOrder(
        fakeAdminForOrderQuote({ chitChatsShipmentId: "ship_a" }),
        "order-failclosed-4",
        "chit_chats_select",
        purchaser,
        statusFetcher,
        claimStore,
      );
      assert.equal(result.kind, "purchased");
      assert.equal(purchaseCalls, 1, "a successfully acquired durable claim must allow exactly one real purchase attempt");
      assert.equal(claimStore.peek("order-failclosed-4")?.state, "PURCHASED");
    }),
  ));

test("FAIL-CLOSED: an ambiguous outcome still requires explicit reconciliation even with real purchasing enabled -- never auto-retried", () =>
  withRealPurchaseGate(() =>
    withPostagePurchaseClaimGate(async () => {
      const claimStore = new InMemoryChitChatsPostagePurchaseClaimStore();
      let purchaseCalls = 0;
      const throwingPurchaser: ChitChatsPostagePurchaser = async (id) => {
        purchaseCalls++;
        throw new ChitChatsPostageAmbiguousOutcomeError(id, "timed out");
      };
      const statusFetcher = async (id: string) => ({ id, status: "pending", trackingUrl: null, carrierTrackingCode: null, postageLabelPngUrl: null, postageLabelPdfUrl: null, postageLabelZplUrl: null, purchaseAmount: null });

      await assert.rejects(
        () => purchasePostageForOrder(fakeAdminForOrderQuote({ chitChatsShipmentId: "ship_a" }), "order-failclosed-5", "chit_chats_select", throwingPurchaser, statusFetcher, claimStore),
        ChitChatsPostageAmbiguousOutcomeError,
      );
      assert.equal(claimStore.peek("order-failclosed-5")?.state, "RECONCILIATION_REQUIRED");

      const retry = await purchasePostageForOrder(
        fakeAdminForOrderQuote({ chitChatsShipmentId: "ship_a" }),
        "order-failclosed-5",
        "chit_chats_select",
        throwingPurchaser,
        statusFetcher,
        claimStore,
      );
      assert.equal(retry.kind, "reconciliation_required");
      assert.equal(purchaseCalls, 1, "an ambiguous outcome must never be automatically retried against the real endpoint, even once");
    }),
  ));

test("FAIL-CLOSED: real purchasing DISABLED + durable claim gate ON + schema error -- degrades to the non-durable path safely, since the real adapter's own gate still blocks the network call", () =>
  withPostagePurchaseClaimGate(async () => {
    delete process.env.CHIT_CHATS_POSTAGE_PURCHASE_ENABLED;
    const brokenClaimStore = {
      claim: async () => {
        throw new ChitChatsPostagePurchaseClaimSchemaError('column "postagePurchaseState" does not exist');
      },
      markPurchased: async () => true,
      markReconciliationRequired: async () => true,
      release: async () => true,
      resolveReconciliation: async () => true,
    };
    // Fake statusFetcher only (so the preflight succeeds without real credentials) -- the
    // purchaser is left as the REAL default (purchasePostageViaChitChats), not a fake, to prove
    // the stacked defense: even though this falls back to the non-durable path, the real
    // adapter's own independent gate check still makes a real network call impossible.
    const statusFetcher = async (id: string) => ({ id, status: "pending", trackingUrl: null, carrierTrackingCode: null, postageLabelPngUrl: null, postageLabelPdfUrl: null, postageLabelZplUrl: null, purchaseAmount: null });
    await assert.rejects(
      () => purchasePostageForOrder(fakeAdminForOrderQuote({ chitChatsShipmentId: "ship_a" }), "order-failclosed-6", "chit_chats_select", undefined, statusFetcher, brokenClaimStore),
      ChitChatsPostagePurchaseDisabledError,
    );
  }));
