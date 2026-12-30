// Round 6 Phase 1: both createAdminClient() (admin/Supabase) and createSquareClient()/
// squareLocationId() (Square) used to be called completely unguarded in this route -- a missing
// required credential crashed the whole request with an unhandled exception instead of a clean,
// structured response. Every OTHER test file for this route (route.test.ts,
// route.idempotencyAndQuoteOnly.test.ts) permanently mocks both modules via mock.module() for its
// entire process lifetime (node:test only allows one mock.module() call per specifier per
// process), which means neither of those files can exercise the REAL, unmocked construction path
// at all. This file deliberately does NOT mock either module, so the real functions run -- and
// fail exactly like they would in a real deployment missing that credential (this sandbox has no
// real Supabase/Square credentials configured at all, confirmed throughout this repo's existing
// tests/docs).
import { test } from "node:test";
import assert from "node:assert/strict";

const { POST } = await import("./route.ts");

function validPickupRequest(idempotencyKey: string) {
  return new Request("http://localhost/api/checkout/pay", {
    method: "POST",
    body: JSON.stringify({
      items: [
        { id: "a", name: "Blank mug", categorySlug: "drinkware", categoryName: "Drinkware", quantity: 1, startingPrice: 12.99 },
      ],
      contact: { fullName: "Test Customer", email: "test-customer@example.invalid", phone: "6135550199" },
      sourceId: "cnon:card-nonce-ok",
      sourceType: "CARD",
      idempotencyKey,
      fulfillmentMethod: "pickup",
    }),
  });
}

test("/api/checkout/pay: a missing Supabase credential fails safely (503, structured, no payment attempted) instead of crashing", async () => {
  const originalCheckoutDisabled = process.env.CHECKOUT_DISABLED;
  const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const originalKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.CHECKOUT_DISABLED;
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  try {
    const res = await POST(validPickupRequest("idem-service-unavailable-test-1"));
    assert.equal(res.status, 503);
    const data = await res.json();
    assert.equal(data.code, "SERVICE_UNAVAILABLE");
    assert.ok(typeof data.error === "string" && data.error.length > 0);
    const message = String(data.error);
    assert.ok(!message.includes("SUPABASE"), `error message leaked a config detail: ${message}`);
    assert.ok(!message.includes("env"), `error message leaked a config detail: ${message}`);
  } finally {
    if (originalCheckoutDisabled !== undefined) process.env.CHECKOUT_DISABLED = originalCheckoutDisabled;
    if (originalUrl !== undefined) process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
    if (originalKey !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = originalKey;
  }
});
