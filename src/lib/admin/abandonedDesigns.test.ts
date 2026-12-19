import { test } from "node:test";
import assert from "node:assert/strict";
import { findAbandonedDesignCandidates } from "./abandonedDesigns.ts";

const now = new Date("2026-12-17T00:00:00.000Z");

function fakeSupabase(opts: {
  projects: { id: string; status: "draft" | "reviewed"; productName: string; createdAt: string; updatedAt: string }[];
  orderLineProjectIds?: string[];
}) {
  return {
    from(table: string) {
      if (table === "DesignProject") {
        return {
          select: () => ({
            in: (_col: string, statuses: string[]) => ({
              lt: (_updatedAtCol: string, cutoff: string) => ({
                then: (resolve: (v: unknown) => void) =>
                  resolve({
                    data: opts.projects.filter((p) => statuses.includes(p.status) && p.updatedAt < cutoff),
                    error: null,
                  }),
              }),
            }),
          }),
        };
      }
      if (table === "MapleOrderLine") {
        return {
          select: () => ({
            in: () => Promise.resolve({ data: (opts.orderLineProjectIds ?? []).map((id) => ({ designProjectId: id })), error: null }),
          }),
        };
      }
      throw new Error(`unexpected table: ${table}`);
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
}

test("findAbandonedDesignCandidates: excludes projects newer than the threshold", async () => {
  const supabase = fakeSupabase({
    projects: [
      { id: "p-old", status: "draft", productName: "T-Shirt", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" },
      { id: "p-recent", status: "draft", productName: "T-Shirt", createdAt: "2026-12-10T00:00:00.000Z", updatedAt: "2026-12-10T00:00:00.000Z" },
    ],
  });
  const report = await findAbandonedDesignCandidates(supabase, 30, now);
  assert.equal(report.candidateCount, 1);
  assert.equal(report.candidates[0].id, "p-old");
});

test("findAbandonedDesignCandidates: excludes any project referenced by a real MapleOrderLine, even if status is stale", async () => {
  const supabase = fakeSupabase({
    projects: [{ id: "p-ordered-but-stale-status", status: "draft", productName: "Hoodie", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" }],
    orderLineProjectIds: ["p-ordered-but-stale-status"],
  });
  const report = await findAbandonedDesignCandidates(supabase, 30, now);
  assert.equal(report.candidateCount, 0, "a project a real order line references must never be reported as abandoned");
});

test("findAbandonedDesignCandidates: computes ageDays correctly", async () => {
  const supabase = fakeSupabase({
    projects: [{ id: "p-1", status: "reviewed", productName: "Mug", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-11-17T00:00:00.000Z" }],
  });
  const report = await findAbandonedDesignCandidates(supabase, 10, now);
  assert.equal(report.candidates[0].ageDays, 30);
});

test("findAbandonedDesignCandidates: returns an empty report, not an error, when nothing qualifies", async () => {
  const supabase = fakeSupabase({ projects: [] });
  const report = await findAbandonedDesignCandidates(supabase, 30, now);
  assert.deepEqual(report, { thresholdDays: 30, candidateCount: 0, candidates: [] });
});
