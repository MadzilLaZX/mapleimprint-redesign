import { test } from "node:test";
import assert from "node:assert/strict";
import { claimFormSubmission, completeFormSubmission } from "./formIdempotency.ts";

// Fake Supabase client modeling a single-table unique-constraint store -- same testing approach
// this codebase already uses for Supabase-shaped fakes (chitChatsOrderQuoteAssociation.test.ts).
function fakeSupabase() {
  const rows = new Map<string, { idempotencyKey: string; formType: string; reference: string | null }>();
  return {
    rows,
    from(table: string) {
      if (table !== "FormSubmissionIdempotency") throw new Error(`unexpected table: ${table}`);
      return {
        insert: (row: { idempotencyKey: string; formType: string }) => {
          if (rows.has(row.idempotencyKey)) {
            return Promise.resolve({ error: { code: "23505", message: "duplicate key" } });
          }
          rows.set(row.idempotencyKey, { ...row, reference: null });
          return Promise.resolve({ error: null });
        },
        select: () => ({
          eq: (_col: string, key: string) => ({
            maybeSingle: () => Promise.resolve({ data: rows.get(key) ?? null }),
          }),
        }),
        update: (patch: { reference: string }) => ({
          eq: (_col: string, key: string) => {
            const row = rows.get(key);
            if (row) row.reference = patch.reference;
            return Promise.resolve({ error: null });
          },
        }),
      };
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
}

test("claimFormSubmission: a fresh idempotencyKey is claimed", async () => {
  const supabase = fakeSupabase();
  const result = await claimFormSubmission(supabase, "key-1", "contact");
  assert.deepEqual(result, { kind: "claimed" });
});

test("claimFormSubmission: a key already claimed and completed returns the saved reference, never re-does the work", async () => {
  const supabase = fakeSupabase();
  await claimFormSubmission(supabase, "key-2", "contact");
  await completeFormSubmission(supabase, "key-2", "MI-20261217-0007");

  const duplicate = await claimFormSubmission(supabase, "key-2", "contact");
  assert.deepEqual(duplicate, { kind: "duplicate_completed", reference: "MI-20261217-0007" });
});

test("claimFormSubmission: a key claimed but NOT yet completed (genuinely concurrent request) reports in-flight, not completed", async () => {
  const supabase = fakeSupabase();
  await claimFormSubmission(supabase, "key-3", "appointment");
  // No completeFormSubmission call -- simulates a second, concurrent request for the same key
  // arriving while the first is still doing its real work (Sheets append, emails).
  const concurrent = await claimFormSubmission(supabase, "key-3", "appointment");
  assert.deepEqual(concurrent, { kind: "duplicate_in_flight" });
});

test("claimFormSubmission: two DIFFERENT idempotency keys never collide, even for the same form type", async () => {
  const supabase = fakeSupabase();
  const a = await claimFormSubmission(supabase, "key-a", "contact");
  const b = await claimFormSubmission(supabase, "key-b", "contact");
  assert.deepEqual(a, { kind: "claimed" });
  assert.deepEqual(b, { kind: "claimed" });
});

test("claimFormSubmission: a genuine, unexpected DB error (not a unique violation) propagates rather than being swallowed", async () => {
  const supabase = {
    from: () => ({
      insert: () => Promise.resolve({ error: { code: "08006", message: "connection failure" } }),
    }),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
  await assert.rejects(() => claimFormSubmission(supabase, "key-x", "contact"));
});
