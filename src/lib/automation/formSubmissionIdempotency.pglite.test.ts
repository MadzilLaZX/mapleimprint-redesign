import { test } from "node:test";
import assert from "node:assert/strict";
import { createMigratedTestDb } from "../server/pgliteTestHarness.ts";

// REAL-DB-DIRECT (local disposable instance) evidence for migration 025 -- the one migration
// added this engagement that, unlike 021/023/024/026, had no dedicated pglite test file of its
// own (only the fake-Supabase-client unit test in formIdempotency.test.ts). Added while reviewing
// whether this round's new migrations are "fully tested," per that explicit question -- the table
// itself (unique constraint, check constraint, concurrency behavior) was previously only exercised
// indirectly through the application-layer wrapper's own fake-client tests, never against real
// Postgres constraint enforcement.

const FULL_CHAIN = ["025_form_submission_idempotency.sql"];

test("real Postgres: idempotencyKey is a real unique constraint -- a duplicate insert is rejected, not silently accepted twice", async () => {
  const db = await createMigratedTestDb(FULL_CHAIN);
  try {
    await db.query(`insert into "FormSubmissionIdempotency" ("idempotencyKey", "formType") values ($1, $2)`, ["key-1", "contact"]);
    await assert.rejects(
      () => db.query(`insert into "FormSubmissionIdempotency" ("idempotencyKey", "formType") values ($1, $2)`, ["key-1", "appointment"]),
      /duplicate key|unique/i,
    );
  } finally {
    await db.close();
  }
});

test("real Postgres: formType is constrained to exactly 'contact' or 'appointment' -- an invalid value is rejected", async () => {
  const db = await createMigratedTestDb(FULL_CHAIN);
  try {
    await assert.rejects(() =>
      db.query(`insert into "FormSubmissionIdempotency" ("idempotencyKey", "formType") values ($1, $2)`, ["key-2", "quote"]),
    );
    for (const formType of ["contact", "appointment"]) {
      await db.query(`insert into "FormSubmissionIdempotency" ("idempotencyKey", "formType") values ($1, $2)`, [`key-${formType}`, formType]);
    }
  } finally {
    await db.close();
  }
});

test("real Postgres: reference starts null (in-flight) and can be set once the real work completes", async () => {
  const db = await createMigratedTestDb(FULL_CHAIN);
  try {
    await db.query(`insert into "FormSubmissionIdempotency" ("idempotencyKey", "formType") values ($1, $2)`, ["key-3", "contact"]);
    const { rows: beforeRows } = await db.query<{ reference: string | null }>(
      `select reference from "FormSubmissionIdempotency" where "idempotencyKey" = $1`,
      ["key-3"],
    );
    assert.equal(beforeRows[0].reference, null, "a freshly-claimed row must start with no reference -- it's in flight, not finished");

    await db.query(`update "FormSubmissionIdempotency" set reference = $1 where "idempotencyKey" = $2`, ["MI-20261217-0005", "key-3"]);
    const { rows: afterRows } = await db.query<{ reference: string | null }>(
      `select reference from "FormSubmissionIdempotency" where "idempotencyKey" = $1`,
      ["key-3"],
    );
    assert.equal(afterRows[0].reference, "MI-20261217-0005");
  } finally {
    await db.close();
  }
});

test("real Postgres: exactly one of several genuinely concurrent inserts for the SAME key succeeds -- the rest are rejected, never silently merged", async () => {
  const db = await createMigratedTestDb(FULL_CHAIN);
  try {
    const attempts = Array.from({ length: 8 }, () =>
      db
        .query(`insert into "FormSubmissionIdempotency" ("idempotencyKey", "formType") values ($1, $2)`, ["concurrent-key", "appointment"])
        .then(() => "ok" as const)
        .catch(() => "rejected" as const),
    );
    const results = await Promise.all(attempts);
    const okCount = results.filter((r) => r === "ok").length;
    assert.equal(okCount, 1, "exactly one of 8 genuinely concurrent claims for the same idempotencyKey may succeed");
  } finally {
    await db.close();
  }
});

test("real Postgres: two different idempotencyKeys never collide, even for the same formType", async () => {
  const db = await createMigratedTestDb(FULL_CHAIN);
  try {
    await db.query(`insert into "FormSubmissionIdempotency" ("idempotencyKey", "formType") values ($1, $2)`, ["key-a", "contact"]);
    await db.query(`insert into "FormSubmissionIdempotency" ("idempotencyKey", "formType") values ($1, $2)`, ["key-b", "contact"]);
    const { rows } = await db.query<{ n: number }>(`select count(*)::int as n from "FormSubmissionIdempotency"`);
    assert.equal(rows[0].n, 2);
  } finally {
    await db.close();
  }
});
