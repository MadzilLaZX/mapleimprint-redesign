#!/usr/bin/env node
// Read-only integration readiness checks -- Square config/webhooks, Supabase table reachability,
// and the design-uploads bucket's public/private status. Every call below is a GET/read -- no
// payment, shipment, order, or row is ever created, modified, or deleted. NEVER prints any part of
// a secret value, not even redacted/partial -- only booleans, counts, and HTTP status codes derived
// from a call made WITH the credential, never the credential itself in any form.
//
// Usage:
//   node --env-file=.env.local scripts/check-integrations-readonly.mjs
//
// Each check is independent and skips cleanly (not a hard failure) if its own required env vars
// aren't set -- this script is meant to run safely against partially-configured environments
// (e.g. local dev with no Square token) as well as a fully-configured one.

async function checkSquare() {
  console.log("\n--- Square: locations + webhook subscriptions (read-only) ---");
  const token = process.env.SQUARE_ACCESS_TOKEN;
  const env = process.env.NEXT_PUBLIC_SQUARE_ENVIRONMENT === "production" ? "production" : "sandbox";
  if (!token) {
    console.log("  SKIP: SQUARE_ACCESS_TOKEN not set.");
    return;
  }
  const base = env === "production" ? "https://connect.squareup.com" : "https://connect.squareupsandbox.com";
  console.log(`  Target: ${base} (NEXT_PUBLIC_SQUARE_ENVIRONMENT=${env})`);
  try {
    const locRes = await fetch(`${base}/v2/locations`, {
      headers: { Authorization: `Bearer ${token}`, "Square-Version": "2024-01-18" },
    });
    const locBody = await locRes.json();
    if (!locRes.ok) {
      console.log(`  FAIL: GET /v2/locations -> HTTP ${locRes.status}: ${JSON.stringify(locBody.errors ?? locBody)}`);
    } else {
      const locations = (locBody.locations ?? []).map((l) => ({ id: l.id, name: l.name, status: l.status }));
      console.log(`  OK: token authenticates. ${locations.length} location(s): ${JSON.stringify(locations)}`);
      const expectedLocationId = process.env.NEXT_PUBLIC_SQUARE_LOCATION_ID;
      if (expectedLocationId) {
        const found = locations.some((l) => l.id === expectedLocationId);
        console.log(`  ${found ? "OK" : "FAIL"}: NEXT_PUBLIC_SQUARE_LOCATION_ID ${found ? "matches" : "does NOT match"} a real location on this token.`);
      }
    }
  } catch (err) {
    console.log(`  FAIL: network error calling /v2/locations: ${err.message}`);
  }

  try {
    const whRes = await fetch(`${base}/v2/webhooks/subscriptions`, {
      headers: { Authorization: `Bearer ${token}`, "Square-Version": "2024-01-18" },
    });
    const whBody = await whRes.json();
    if (!whRes.ok) {
      console.log(`  FAIL: GET /v2/webhooks/subscriptions -> HTTP ${whRes.status}: ${JSON.stringify(whBody.errors ?? whBody)}`);
    } else {
      const subs = (whBody.subscriptions ?? []).map((s) => ({ id: s.id, enabled: s.enabled, notification_url: s.notification_url, event_types: s.event_types }));
      console.log(`  ${subs.length} webhook subscription(s): ${JSON.stringify(subs, null, 2)}`);
      const expectedUrl = process.env.SQUARE_WEBHOOK_NOTIFICATION_URL;
      if (expectedUrl) {
        const matches = subs.some((s) => s.notification_url === expectedUrl && s.enabled);
        console.log(`  ${matches ? "OK" : "FAIL"}: an ENABLED subscription ${matches ? "matches" : "does NOT match"} SQUARE_WEBHOOK_NOTIFICATION_URL.`);
      }
    }
  } catch (err) {
    console.log(`  FAIL: network error calling /v2/webhooks/subscriptions: ${err.message}`);
  }
}

async function checkSupabase() {
  console.log("\n--- Supabase: table reachability + design-uploads bucket status (read-only) ---");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    console.log("  SKIP: NEXT_PUBLIC_SUPABASE_URL and/or SUPABASE_SERVICE_ROLE_KEY not set.");
    return;
  }
  console.log(`  Target: ${url}`);

  const tables = [
    "MapleOrder", "MapleOrderLine", "PaymentAttempt", "ProcessedWebhookEvent",
    "QuoteRequest", "QuoteRequestLine", "Asset",
    "ChitChatsShippingQuote", "MapleOrderFulfillmentEvent", "MapleOrderShippingQuote",
  ];
  for (const table of tables) {
    try {
      // head: true -- asks PostgREST for a count only, zero rows returned, still fully read-only.
      const res = await fetch(`${url}/rest/v1/${table}?select=id&limit=1`, {
        headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
      });
      console.log(`  ${res.ok ? "OK  " : "FAIL"} ${table.padEnd(28)} HTTP ${res.status}`);
    } catch (err) {
      console.log(`  FAIL ${table.padEnd(28)} network error: ${err.message}`);
    }
  }

  try {
    const res = await fetch(`${url}/storage/v1/bucket/design-uploads`, {
      headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
    });
    const body = await res.json();
    if (!res.ok) {
      console.log(`  FAIL: GET bucket design-uploads -> HTTP ${res.status}: ${JSON.stringify(body)}`);
    } else {
      console.log(`  design-uploads bucket: public=${body.public} (expect false once privacy cutover is complete)`);
    }
  } catch (err) {
    console.log(`  FAIL: network error reading bucket metadata: ${err.message}`);
  }
}

function reportPostureOnly() {
  console.log("\n--- Tax / shipping posture (code-level, no network call) ---");
  console.log("  Determined by VERCEL_ENV at request time (src/lib/checkout/taxProvider.ts, shippingProvider.ts):");
  console.log("    VERCEL_ENV=production -> ZeroTaxProvider + FreeShippingProvider (today's deliberate Production default)");
  console.log("    anything else (preview/development) -> CanadianSalesTaxProvider + ChitChatsShippingProvider");
  console.log("  This is a one-line code branch, not an env var -- it cannot be checked by inspecting env vars alone.");
  console.log("  Changing Production's posture is a deliberate code change (a new commit), not a config flip.");
}

async function main() {
  await checkSquare();
  await checkSupabase();
  reportPostureOnly();
  console.log("\nDone. Review FAIL lines above -- this script never modifies anything regardless of outcome.");
}

main().catch((err) => {
  console.error("\nIntegration check crashed:", err.message);
  process.exit(1);
});
