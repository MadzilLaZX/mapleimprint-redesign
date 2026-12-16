import { test } from "node:test";
import assert from "node:assert/strict";
import { getClientIp, checkRateLimit, RATE_LIMITS } from "./rateLimit.ts";

test("getClientIp reads the first entry of x-forwarded-for -- the original client, not an intermediate proxy", () => {
  const request = new Request("https://example.com", { headers: { "x-forwarded-for": "203.0.113.5, 70.41.3.18, 150.172.238.178" } });
  assert.equal(getClientIp(request), "203.0.113.5");
});

test("getClientIp falls back to x-real-ip when x-forwarded-for is absent", () => {
  const request = new Request("https://example.com", { headers: { "x-real-ip": "198.51.100.1" } });
  assert.equal(getClientIp(request), "198.51.100.1");
});

test("getClientIp returns a stable constant (never throws) when neither header is present", () => {
  const request = new Request("https://example.com");
  assert.equal(getClientIp(request), "unknown");
});

function fakeSupabase(rpcImpl: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>) {
  return { rpc: rpcImpl } as unknown as Parameters<typeof checkRateLimit>[0];
}

test("checkRateLimit passes the key/max/window through to the RPC unchanged", async () => {
  let captured: { fn: string; args: Record<string, unknown> } | undefined;
  const supabase = fakeSupabase(async (fn, args) => {
    captured = { fn, args };
    return { data: [{ allowed: true, retry_after_seconds: 42 }], error: null };
  });
  const result = await checkRateLimit(supabase, "admin-login:1.2.3.4", 5, 900);
  assert.equal(captured?.fn, "check_rate_limit");
  assert.deepEqual(captured?.args, { p_key: "admin-login:1.2.3.4", p_max_count: 5, p_window_seconds: 900 });
  assert.deepEqual(result, { allowed: true, retryAfterSeconds: 42 });
});

test("checkRateLimit FAILS OPEN when the RPC errors -- a rate-limiter outage must never block real traffic", async () => {
  const supabase = fakeSupabase(async () => ({ data: null, error: { message: "connection refused" } }));
  const result = await checkRateLimit(supabase, "any-key", 5, 900);
  assert.equal(result.allowed, true);
});

test("checkRateLimit FAILS OPEN when the RPC returns no row at all", async () => {
  const supabase = fakeSupabase(async () => ({ data: [], error: null }));
  const result = await checkRateLimit(supabase, "any-key", 5, 900);
  assert.equal(result.allowed, true);
});

test("checkRateLimit FAILS OPEN (never throws, never blocks admin login or uploads) when the migration hasn't been applied in this environment (undefined_function, 42883)", async () => {
  const supabase = fakeSupabase(async () => ({ data: null, error: { code: "42883", message: "function check_rate_limit does not exist" } }));
  const result = await checkRateLimit(supabase, "admin-login:1.2.3.4", RATE_LIMITS.ADMIN_LOGIN.maxCount, RATE_LIMITS.ADMIN_LOGIN.windowSeconds);
  assert.deepEqual(result, { allowed: true, retryAfterSeconds: 0 });
});

test("checkRateLimit FAILS OPEN when the RateLimitBucket table itself is missing (undefined_table, 42P01)", async () => {
  const supabase = fakeSupabase(async () => ({ data: null, error: { code: "42P01", message: 'relation "RateLimitBucket" does not exist' } }));
  const result = await checkRateLimit(supabase, "upload:1.2.3.4", RATE_LIMITS.UPLOAD.maxCount, RATE_LIMITS.UPLOAD.windowSeconds);
  assert.deepEqual(result, { allowed: true, retryAfterSeconds: 0 });
});

test("checkRateLimit reports allowed=false with the real retryAfterSeconds when the RPC says the limit was hit", async () => {
  const supabase = fakeSupabase(async () => ({ data: [{ allowed: false, retry_after_seconds: 613 }], error: null }));
  const result = await checkRateLimit(supabase, "any-key", 5, 900);
  assert.deepEqual(result, { allowed: false, retryAfterSeconds: 613 });
});

test("RATE_LIMITS: admin login is strictly tighter than the lead-gen forms", () => {
  assert.ok(RATE_LIMITS.ADMIN_LOGIN.maxCount < RATE_LIMITS.LEAD_FORM.maxCount || RATE_LIMITS.ADMIN_LOGIN.windowSeconds > RATE_LIMITS.LEAD_FORM.windowSeconds);
});
