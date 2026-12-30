import { test } from "node:test";
import assert from "node:assert/strict";
import { computeQuote, type QuoteRequestBody } from "./computeQuote.ts";
import { ShippingRateUnavailableError } from "@/lib/checkout/canadaPostShippingProvider";
import type { ShippingQuoteProvider } from "@/lib/checkout/shippingProvider";
import type { TaxProvider } from "@/lib/checkout/taxProvider";
import { CanadianSalesTaxProvider } from "@/lib/checkout/taxProvider";
import { getProduct } from "@/lib/products.ts";
import { calculateCustomizePrice } from "@/lib/studio/pricing.ts";

// MAPLE IMPRINT | FULL CUSTOMER JOURNEY RECOVERY -- Priority 6. No SUPABASE_SERVICE_ROLE_KEY value
// exists in this sandbox's .env.local (confirmed intentional/documented fail-closed behavior, see
// docs/environment-configuration.md -- "if staging's key isn't available locally, leave it
// unset"), and Docker/Podman aren't available either (confirmed, again, this round -- see
// docs/local-test-environment-setup.md section 1's own repeated confirmation), so a real local
// Supabase instance isn't achievable here. This exercises the quote endpoint's REAL logic directly
// via computeQuote() (the same function the HTTP route calls) with injected fakes for
// supabaseAdmin/shippingProvider/taxProvider -- the same dependency-injection pattern already
// established by priceCartItem.ts's inventoryProvider parameter -- covering every scenario this
// round's directive named: progressive quotes, incomplete/complete addresses, pickup, shipping
// unavailable, confirmed (mocked) shipping, tax calculation, and cart-level error handling.

function fakeSupabase(projectsById: Record<string, unknown> = {}) {
  return {
    from(table: string) {
      if (table !== "DesignProject") throw new Error(`fakeSupabase: unexpected table "${table}"`);
      return {
        select: () => ({
          eq: (_col: string, id: string) => ({
            maybeSingle: async () => ({ data: projectsById[id] ?? null, error: null }),
          }),
        }),
      };
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
}

function okShippingProvider(cents: number, label = "Chit Chats Standard"): ShippingQuoteProvider {
  return { getOptions: async () => [{ id: "cc-standard", label, cents }] };
}

function failingShippingProvider(message: string): ShippingQuoteProvider {
  return {
    getOptions: async () => {
      throw new ShippingRateUnavailableError(message);
    },
  };
}

function unexpectedlyFailingShippingProvider(): ShippingQuoteProvider {
  return {
    getOptions: async () => {
      throw new Error("ECONNRESET");
    },
  };
}

const realTaxProvider: TaxProvider = new CanadianSalesTaxProvider();

const BLANK_ITEM: QuoteRequestBody["items"][number] = {
  id: "x",
  name: "AllPro tee",
  categorySlug: "custom-apparel",
  categoryName: "Custom Apparel",
  quantity: 2,
  customizationType: "BLANK",
  productSlug: "allpro-men-s-pro-lock-performance-t-shirt",
  subcategorySlug: "t-shirts",
  colourName: "Black",
  sizeBreakdown: [{ size: "M", qty: 2 }],
};

function deps(overrides: { shippingProvider?: ShippingQuoteProvider; taxProvider?: TaxProvider } = {}) {
  return {
    supabaseAdmin: fakeSupabase(),
    shippingProvider: overrides.shippingProvider ?? okShippingProvider(1850),
    taxProvider: overrides.taxProvider ?? realTaxProvider,
  };
}

// --- Cart-level error handling ---

test("ERROR HANDLING: an empty cart is rejected with a clear 400, never silently priced", async () => {
  const result = await computeQuote({ items: [] }, deps());
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.status, 400);
});

test("ERROR HANDLING: an unresolvable item (nonexistent product) is rejected with 422 and the real reason", async () => {
  const result = await computeQuote(
    { items: [{ ...BLANK_ITEM, productSlug: "does-not-exist" }] },
    deps(),
  );
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.status, 422);
    assert.ok(Array.isArray((result.body as { unresolvedItems?: unknown[] }).unresolvedItems));
  }
});

// --- Progressive quotes: subtotal always available, tax/shipping resolve independently ---

test("PROGRESSIVE QUOTE: no address at all -- subtotal known, shipping and tax both genuinely unknown (never a guessed zero)", async () => {
  const result = await computeQuote({ items: [BLANK_ITEM], fulfillmentMethod: "delivery" }, deps());
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.ok(result.body.subtotalCents > 0);
  assert.equal(result.body.shippingResolved, false);
  assert.equal(result.body.shippingCents, null);
  assert.equal(result.body.taxCents, null);
  assert.equal(result.body.totalCents, null);
  assert.equal(result.body.estimatedTotalBeforeShippingCents, null);
});

test("INCOMPLETE ADDRESS: province known but no street/city yet -- tax becomes provisionally available, shipping stays unresolved with no error", async () => {
  const result = await computeQuote(
    { items: [BLANK_ITEM], fulfillmentMethod: "delivery", shippingAddress: { province: "ON", country: "CA", postalCode: "" } },
    deps(),
  );
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.body.shippingResolved, false);
  assert.equal(result.body.shippingUnavailable, false, "incomplete address is not a failure, just not attempted yet");
  assert.ok(result.body.taxCents !== null, "tax should be provisionally computable once the province is known");
  assert.equal(result.body.taxProvisional, true);
  assert.equal(result.body.totalCents, null, "never a final total before shipping resolves");
  assert.equal(result.body.estimatedTotalBeforeShippingCents, result.body.subtotalCents + result.body.taxCents!);
});

test("COMPLETE ADDRESS + CONFIRMED MOCKED SHIPPING: a full address with a successful carrier rate resolves shipping, tax, and the real final total", async () => {
  const result = await computeQuote(
    {
      items: [BLANK_ITEM],
      fulfillmentMethod: "delivery",
      shippingAddress: { province: "ON", country: "CA", postalCode: "K1V 8B9", name: "Jamie", addressLine1: "123 Main St", city: "Ottawa" },
    },
    deps({ shippingProvider: okShippingProvider(1850) }),
  );
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.body.shippingResolved, true);
  assert.equal(result.body.shippingCents, 1850);
  assert.equal(result.body.taxProvisional, false);
  assert.equal(result.body.totalCents, result.body.subtotalCents + 1850 + result.body.taxCents!);
});

test("SHIPPING UNAVAILABLE: a full address whose carrier rate attempt fails still returns subtotal/tax, never blocks the whole quote", async () => {
  const result = await computeQuote(
    {
      items: [BLANK_ITEM],
      fulfillmentMethod: "delivery",
      shippingAddress: { province: "ON", country: "CA", postalCode: "K1V 8B9", name: "Jamie", addressLine1: "123 Main St", city: "Ottawa" },
    },
    deps({ shippingProvider: failingShippingProvider("We don't have package dimensions for this order yet") }),
  );
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.body.shippingResolved, false);
  assert.equal(result.body.shippingUnavailable, true);
  assert.match(result.body.shippingError ?? "", /package dimensions/);
  assert.ok(result.body.taxCents !== null, "tax must still be shown even though shipping failed");
  assert.equal(result.body.totalCents, null);
});

test("SHIPPING UNAVAILABLE (unexpected failure): a non-ShippingRateUnavailableError is still caught and reported generically, never thrown", async () => {
  const result = await computeQuote(
    {
      items: [BLANK_ITEM],
      fulfillmentMethod: "delivery",
      shippingAddress: { province: "ON", country: "CA", postalCode: "K1V 8B9", name: "Jamie", addressLine1: "123 Main St", city: "Ottawa" },
    },
    deps({ shippingProvider: unexpectedlyFailingShippingProvider() }),
  );
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.body.shippingUnavailable, true);
  assert.match(result.body.shippingError ?? "", /couldn't get a shipping rate/i);
});

// --- Pickup ---

test("PICKUP: resolves immediately with no address at all -- free, Ontario HST applied via point-of-sale override", async () => {
  const result = await computeQuote({ items: [BLANK_ITEM], fulfillmentMethod: "pickup" }, deps());
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.body.shippingResolved, true);
  assert.equal(result.body.shippingCents, 0);
  assert.equal(result.body.taxProvisional, false);
  assert.ok(result.body.totalCents !== null);
  assert.deepEqual(result.body.taxBreakdown, [{ label: "HST", cents: Math.round(result.body.subtotalCents * 0.13), ratePercent: "13%" }]);
});

// --- Tax calculation specifics ---

test("TAX CALCULATION: Quebec withholds QST by default (GST only), matching the live taxProvider's documented policy", async () => {
  const result = await computeQuote(
    { items: [BLANK_ITEM], fulfillmentMethod: "delivery", shippingAddress: { province: "QC", country: "CA", postalCode: "H2Y 1C6" } },
    deps(),
  );
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(result.body.taxBreakdown, [{ label: "GST", cents: Math.round(result.body.subtotalCents * 0.05), ratePercent: "5%" }]);
});

test("TAX CALCULATION: an unresolvable destination country leaves tax at null (no jurisdiction to compute against) rather than guessing zero", async () => {
  const result = await computeQuote(
    { items: [BLANK_ITEM], fulfillmentMethod: "delivery", shippingAddress: { province: "", country: "", postalCode: "" } },
    deps(),
  );
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.body.taxCents, null);
});

// --- CUSTOM items (needs the fake Supabase DesignProject lookup, not just BLANK) ---

// SECURITY (priceCartItem.ts, fix/studio-pricing-integrity): a real apparel product's CUSTOM price
// is now recomputed authoritatively from the catalogue rather than trusted off pricingSnapshot, so
// this fixture's unitBasePrice=10/chartFirstLocationCost=4/chartAdditionalLocationCost=2 numbers
// are deliberately fake-looking (never what the real product/quantity/tier actually resolves to) --
// the expected total below is derived independently from calculateCustomizePrice(), not copied
// from priceCartItem.ts, so this test still fails if that recompute ever regresses.
test("CUSTOM items: a frozen design snapshot prices correctly through the same progressive quote path", async () => {
  const frozen = {
    frozenAt: new Date().toISOString(),
    frozenRevision: 1,
    designSnapshot: {
      id: "design-1",
      productSlug: "allpro-men-s-pro-lock-performance-t-shirt",
      categorySlug: "custom-apparel",
      subcategorySlug: "t-shirts",
      productName: "Men's Pro-Lock Performance T-Shirt",
      brandName: "AllPro",
      colourName: "Black",
      sizeBreakdown: [{ size: "M", qty: 10 }],
      totalQuantity: 10,
      productTemplateVersion: "test",
      pricingSnapshot: { unitBasePrice: 10, designFee: 0, chartFirstLocationCost: 4, chartAdditionalLocationCost: 2, quantity: 10, total: 140, printRuleVersion: "test" },
      mockupImages: {},
      status: "reviewed",
      revision: 1,
      sides: [{ id: "side-1", sideType: "front", printAreaWidth: 12, printAreaHeight: 16, objects: [{ id: "obj-1" }] }],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  };
  const result = await computeQuote(
    {
      items: [
        {
          id: "y",
          name: "Custom tee",
          categorySlug: "custom-apparel",
          categoryName: "Custom Apparel",
          quantity: 10,
          customizationType: "CUSTOM",
          designProjectId: "design-1",
          designFrozenRevision: 1,
        },
      ],
      fulfillmentMethod: "pickup",
    },
    { supabaseAdmin: fakeSupabase({ "design-1": frozen }), shippingProvider: okShippingProvider(0), taxProvider: realTaxProvider },
  );
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.body.lines.length, 1);
  const expected = calculateCustomizePrice(
    getProduct("custom-apparel", "t-shirts", "allpro-men-s-pro-lock-performance-t-shirt")!,
    10,
    1,
  );
  assert.ok(expected, "expected the real allpro tee to be chart-priced");
  assert.equal(result.body.lines[0].lineTotalCents, Math.round(expected!.total * 100));
  // The fixture's fake $140.00 ((10 + 4) * 10) must NOT be what the quote shows.
  assert.notEqual(result.body.lines[0].lineTotalCents, 14000);
});

// Round 6 Phase 1: a missing SUPABASE_SERVICE_ROLE_KEY/NEXT_PUBLIC_SUPABASE_URL used to crash this
// whole function with an unhandled exception (createAdminClient() threw, with nothing catching
// it) -- every test above injects a fake supabaseAdmin via `deps`, which bypasses that code path
// entirely, so none of them would ever have caught this. This test deliberately does NOT inject
// one, so the real (uncached, lazy) createAdminClient() call actually runs -- exercising the exact
// same condition this sandbox already has today (no real Supabase credentials configured; see this
// file's own header comment) rather than a contrived one.
test("computeQuote: a missing Supabase credential fails safely (503, structured, no credential details leaked) instead of crashing", async () => {
  const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const originalKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  try {
    const body: QuoteRequestBody = {
      items: [
        { id: "a", name: "Blank mug", categorySlug: "drinkware", categoryName: "Drinkware", quantity: 1, startingPrice: 12.99 },
      ],
      fulfillmentMethod: "pickup",
    };
    // Deliberately no `deps` at all -- forces the real createAdminClient() path.
    const result = await computeQuote(body);
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.status, 503);
    assert.equal(result.body.code, "SERVICE_UNAVAILABLE");
    assert.ok(typeof result.body.error === "string" && result.body.error.length > 0);
    // The customer-facing message must never name the missing env var or any other configuration
    // detail -- that belongs in the server-side console.error only, never the HTTP response body.
    const message = String(result.body.error);
    assert.ok(!message.includes("SUPABASE"), `error message leaked a config detail: ${message}`);
    assert.ok(!message.includes("env"), `error message leaked a config detail: ${message}`);
  } finally {
    if (originalUrl !== undefined) process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
    if (originalKey !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = originalKey;
  }
});
