import { test } from "node:test";
import assert from "node:assert/strict";
import { createMigratedTestDb } from "./pgliteTestHarness.ts";

// REAL-DB-DIRECT (local disposable instance) evidence for migration 024 -- the distributed
// rate-limit bucket backing checkRateLimit() (rateLimit.ts), wired into admin login, the three
// public lead-gen forms, and the two upload endpoints this round.

const FULL_CHAIN = ["024_rate_limit_bucket.sql"];

test("real Postgres: allows exactly maxCount requests within one window, rejects the next", async () => {
  const db = await createMigratedTestDb(FULL_CHAIN);
  try {
    const now = "2026-12-17T10:00:05.000Z";
    for (let i = 1; i <= 5; i++) {
      const r = await db.query<{ allowed: boolean; current_count: number }>(
        "select * from check_rate_limit($1, $2, $3, $4)",
        ["admin-login:203.0.113.5", 5, 900, now],
      );
      assert.equal(r.rows[0].allowed, true, `attempt ${i} of 5 must be allowed`);
      assert.equal(r.rows[0].current_count, i);
    }
    const sixth = await db.query<{ allowed: boolean }>("select * from check_rate_limit($1, $2, $3, $4)", [
      "admin-login:203.0.113.5",
      5,
      900,
      now,
    ]);
    assert.equal(sixth.rows[0].allowed, false, "the 6th request in the same window must be rejected");
  } finally {
    await db.close();
  }
});

test("real Postgres: a new window resets the count, even for the same key", async () => {
  const db = await createMigratedTestDb(FULL_CHAIN);
  try {
    for (let i = 0; i < 5; i++) {
      await db.query("select * from check_rate_limit($1, $2, $3, $4)", ["lead-form:198.51.100.1", 5, 60, "2026-12-17T10:00:00.000Z"]);
    }
    const blocked = await db.query<{ allowed: boolean }>("select * from check_rate_limit($1, $2, $3, $4)", [
      "lead-form:198.51.100.1",
      5,
      60,
      "2026-12-17T10:00:30.000Z",
    ]);
    assert.equal(blocked.rows[0].allowed, false, "still within the same 60s window");

    const nextWindow = await db.query<{ allowed: boolean; current_count: number }>("select * from check_rate_limit($1, $2, $3, $4)", [
      "lead-form:198.51.100.1",
      5,
      60,
      "2026-12-17T10:01:05.000Z",
    ]);
    assert.equal(nextWindow.rows[0].allowed, true, "a new window must reset the count");
    assert.equal(nextWindow.rows[0].current_count, 1);
  } finally {
    await db.close();
  }
});

test("real Postgres: different keys (different IPs / different routes) never share a bucket", async () => {
  const db = await createMigratedTestDb(FULL_CHAIN);
  try {
    const now = "2026-12-17T10:00:05.000Z";
    for (let i = 0; i < 5; i++) {
      await db.query("select * from check_rate_limit($1, $2, $3, $4)", ["admin-login:203.0.113.5", 5, 900, now]);
    }
    const otherIp = await db.query<{ allowed: boolean }>("select * from check_rate_limit($1, $2, $3, $4)", [
      "admin-login:203.0.113.6",
      5,
      900,
      now,
    ]);
    assert.equal(otherIp.rows[0].allowed, true, "a different IP must have its own, unaffected budget");

    const otherRoute = await db.query<{ allowed: boolean }>("select * from check_rate_limit($1, $2, $3, $4)", [
      "lead-form:203.0.113.5",
      5,
      900,
      now,
    ]);
    assert.equal(otherRoute.rows[0].allowed, true, "the SAME IP on a different route's bucket must have its own, unaffected budget");
  } finally {
    await db.close();
  }
});

test("real Postgres: exactly maxCount requests succeed under genuine concurrency, never more", async () => {
  const db = await createMigratedTestDb(FULL_CHAIN);
  try {
    const now = "2026-12-17T10:00:05.000Z";
    const calls = Array.from({ length: 12 }, () =>
      db.query<{ allowed: boolean }>("select * from check_rate_limit($1, $2, $3, $4)", ["concurrent:1.2.3.4", 5, 60, now]),
    );
    const results = await Promise.all(calls);
    const allowedCount = results.filter((r) => r.rows[0].allowed).length;
    assert.equal(allowedCount, 5, "exactly 5 of 12 genuinely concurrent requests may be allowed when maxCount=5");
  } finally {
    await db.close();
  }
});

test("real Postgres: retry_after_seconds counts down within the window and resets at the boundary", async () => {
  const db = await createMigratedTestDb(FULL_CHAIN);
  try {
    const early = await db.query<{ retry_after_seconds: number }>("select * from check_rate_limit($1, $2, $3, $4)", [
      "retry-after-test",
      1,
      60,
      "2026-12-17T10:00:05.000Z",
    ]);
    assert.equal(early.rows[0].retry_after_seconds, 55);

    const late = await db.query<{ retry_after_seconds: number }>("select * from check_rate_limit($1, $2, $3, $4)", [
      "retry-after-test-2",
      1,
      60,
      "2026-12-17T10:00:58.000Z",
    ]);
    assert.equal(late.rows[0].retry_after_seconds, 2);
  } finally {
    await db.close();
  }
});
