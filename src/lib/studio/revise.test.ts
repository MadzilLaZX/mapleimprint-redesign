import { test } from "node:test";
import assert from "node:assert/strict";
import { reviseDesignProject } from "./revise.ts";

// reviseDesignProject() is the Round 5 Phase 1/5 fix for "customers must be able to change a
// customized cart quantity without rebuilding their entire design." A minimal fake Supabase
// client is built per test (same pattern as freeze.test.ts) rather than hitting a real database.

interface FakeResponses {
  designProjectSelect?: { data: Record<string, unknown> | null; error: unknown };
  designSideSelect?: { data: unknown[] | null; error: unknown };
  orderLineSelect?: { data: Record<string, unknown> | null; error: unknown };
  projectInsertError?: unknown;
  sideInsertError?: unknown;
  objectInsertError?: unknown;
}

function fakeSupabase(responses: FakeResponses) {
  const inserted: { table: string; row: Record<string, unknown> }[] = [];
  let newProjectCounter = 0;
  let newSideCounter = 0;

  const supabase = {
    from(table: string) {
      if (table === "DesignProject") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => responses.designProjectSelect ?? { data: null, error: null },
            }),
          }),
          insert: (row: Record<string, unknown>) => ({
            select: () => ({
              single: async () => {
                if (responses.projectInsertError) return { data: null, error: responses.projectInsertError };
                inserted.push({ table: "DesignProject", row });
                newProjectCounter++;
                return { data: { id: `new-proj-${newProjectCounter}` }, error: null };
              },
            }),
          }),
        };
      }
      if (table === "DesignSide") {
        return {
          select: () => ({
            eq: async () => responses.designSideSelect ?? { data: [], error: null },
          }),
          insert: (row: Record<string, unknown>) => ({
            select: () => ({
              single: async () => {
                if (responses.sideInsertError) return { data: null, error: responses.sideInsertError };
                inserted.push({ table: "DesignSide", row });
                newSideCounter++;
                return { data: { id: `new-side-${newSideCounter}` }, error: null };
              },
            }),
          }),
        };
      }
      if (table === "DesignObject") {
        return {
          insert: async (rows: Record<string, unknown>[]) => {
            if (responses.objectInsertError) return { error: responses.objectInsertError };
            for (const row of rows) inserted.push({ table: "DesignObject", row });
            return { error: null };
          },
        };
      }
      if (table === "MapleOrderLine") {
        return {
          select: () => ({
            eq: () => ({
              limit: () => ({
                maybeSingle: async () => responses.orderLineSelect ?? { data: null, error: null },
              }),
            }),
          }),
        };
      }
      throw new Error(`fakeSupabase: unexpected table "${table}"`);
    },
  };

  return {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    client: supabase as any,
    getInserted: () => inserted,
  };
}

const frozenApparelProjectRow = {
  id: "proj-1",
  productSlug: "allpro-men-s-pro-lock-performance-t-shirt",
  categorySlug: "custom-apparel",
  subcategorySlug: "t-shirts",
  productName: "ALLPRO Men's Pro-Lock Performance T-Shirt",
  brandName: "ALLPRO",
  colourName: "Black",
  sizeBreakdown: [{ size: "M", qty: 2 }],
  totalQuantity: 2,
  productTemplateVersion: "v1",
  pricingSnapshot: { unitBasePrice: 11.33, designFee: 0, chartFirstLocationCost: 20, chartAdditionalLocationCost: 5, quantity: 2, total: 62.66, printRuleVersion: "v1" },
  mockupImages: { front: "https://example.com/front.jpg" },
  status: "ordered",
  revision: 2,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
  frozenAt: "2026-01-01T00:05:00Z",
  frozenRevision: 2,
  designSnapshot: null,
};

const sideWithOneObject = [
  {
    id: "side-1",
    sideType: "front",
    printAreaWidth: 10,
    printAreaHeight: 10,
    designProjectId: "proj-1",
    DesignObject: [{ id: "obj-1", designSideId: "side-1", zIndex: 0, type: "image", assetUrl: "https://example.com/art.png" }],
  },
];

test("a frozen, not-yet-ordered design revises to a new project with the new quantity repriced", async () => {
  const { client, getInserted } = fakeSupabase({
    designProjectSelect: { data: frozenApparelProjectRow, error: null },
    designSideSelect: { data: sideWithOneObject, error: null },
    orderLineSelect: { data: null, error: null },
  });

  const result = await reviseDesignProject(client, "session-token-1", "proj-1", {
    totalQuantity: 3,
    sizeBreakdown: [{ size: "M", qty: 3 }],
  });

  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.id, "new-proj-1");

  const inserted = getInserted();
  const newProject = inserted.find((i) => i.table === "DesignProject")!;
  assert.equal(newProject.row.ownerSession, "session-token-1");
  assert.equal(newProject.row.totalQuantity, 3);
  assert.deepEqual(newProject.row.sizeBreakdown, [{ size: "M", qty: 3 }]);
  // Repriced at the qty-3 tier (3-10 units: $18 first-location cost, real catalogue blank price
  // $13.99), never the old frozen snapshot's qty-2 numbers ($11.33/$20 from the test row above)
  // reused verbatim -- confirms this calls the REAL, current calculateCustomizePrice(), not a
  // stale copy of the old snapshot.
  const snapshot = newProject.row.pricingSnapshot as { total: number; chartFirstLocationCost: number; unitBasePrice: number };
  assert.equal(snapshot.chartFirstLocationCost, 18);
  assert.equal(snapshot.unitBasePrice, 13.99);
  assert.equal(snapshot.total, (13.99 + 18) * 3);

  const newSide = inserted.find((i) => i.table === "DesignSide")!;
  assert.equal(newSide.row.designProjectId, "new-proj-1");
  assert.equal(newSide.row.sideType, "front");

  const newObject = inserted.find((i) => i.table === "DesignObject")!;
  assert.equal(newObject.row.designSideId, "new-side-1");
  assert.equal(newObject.row.assetUrl, "https://example.com/art.png");
  assert.equal(newObject.row.id, undefined, "the copied object must get a fresh id, never reuse the old one");
});

test("a genuine multi-size revision (one size's quantity changed, another carried over) reprices on the new TOTAL and preserves the full breakdown", async () => {
  // Round 5 follow-up: CartView's per-size revise control sends the FULL sizeBreakdown array back
  // (every size, not just the one the customer changed) -- this exercises that shape directly
  // against the real function, not just through the e2e mock.
  const multiSizeFrozenRow = { ...frozenApparelProjectRow, sizeBreakdown: [{ size: "S", qty: 2 }, { size: "M", qty: 2 }], totalQuantity: 4 };
  const { client, getInserted } = fakeSupabase({
    designProjectSelect: { data: multiSizeFrozenRow, error: null },
    designSideSelect: { data: sideWithOneObject, error: null },
    orderLineSelect: { data: null, error: null },
  });

  const result = await reviseDesignProject(client, "session-token-1", "proj-1", {
    totalQuantity: 5,
    sizeBreakdown: [{ size: "S", qty: 2 }, { size: "M", qty: 3 }],
  });

  assert.equal(result.ok, true);
  if (!result.ok) return;

  const newProject = getInserted().find((i) => i.table === "DesignProject")!;
  assert.equal(newProject.row.totalQuantity, 5);
  assert.deepEqual(newProject.row.sizeBreakdown, [{ size: "S", qty: 2 }, { size: "M", qty: 3 }], "S must carry over unchanged alongside M's real change");
  // Same 3-10 unit tier as the single-size test above -- repriced on the new TOTAL (5), not per size.
  const snapshot = newProject.row.pricingSnapshot as { total: number; chartFirstLocationCost: number; unitBasePrice: number };
  assert.equal(snapshot.chartFirstLocationCost, 18);
  assert.equal(snapshot.unitBasePrice, 13.99);
  // toFixed(2) here, not strict equality -- (13.99 + 18) * 5 itself hits a genuine binary
  // floating-point representation artifact (159.95000000000002), same as the real calculation.
  assert.equal(snapshot.total.toFixed(2), ((13.99 + 18) * 5).toFixed(2));
});

test("REFUSES to revise a design that's already part of a real, submitted order", async () => {
  const { client, getInserted } = fakeSupabase({
    designProjectSelect: { data: frozenApparelProjectRow, error: null },
    designSideSelect: { data: sideWithOneObject, error: null },
    orderLineSelect: { data: { id: "line-1" }, error: null },
  });

  const result = await reviseDesignProject(client, "session-token-1", "proj-1", {
    totalQuantity: 3,
    sizeBreakdown: [{ size: "M", qty: 3 }],
  });

  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.status, 409);
  assert.match(result.error, /already part of a submitted order/);
  assert.equal(getInserted().length, 0, "must never write anything once a real order is found");
});

test("refuses a design that was never actually frozen/approved yet", async () => {
  const { client } = fakeSupabase({
    designProjectSelect: { data: { ...frozenApparelProjectRow, status: "draft" }, error: null },
  });
  const result = await reviseDesignProject(client, "session-token-1", "proj-1", {
    totalQuantity: 3,
    sizeBreakdown: [{ size: "M", qty: 3 }],
  });
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.status, 422);
});

test("rejects a quantity that doesn't match the sum of the size breakdown", async () => {
  const { client } = fakeSupabase({ designProjectSelect: { data: frozenApparelProjectRow, error: null } });
  const result = await reviseDesignProject(client, "session-token-1", "proj-1", {
    totalQuantity: 5,
    sizeBreakdown: [{ size: "M", qty: 3 }],
  });
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.status, 400);
});

test("rejects a non-positive or non-integer quantity", async () => {
  const { client } = fakeSupabase({});
  for (const bad of [0, -1, 1.5]) {
    const result = await reviseDesignProject(client, "session-token-1", "proj-1", {
      totalQuantity: bad,
      sizeBreakdown: [{ size: "M", qty: bad }],
    });
    assert.equal(result.ok, false);
  }
});

test("a project that doesn't exist returns 404", async () => {
  const { client } = fakeSupabase({ designProjectSelect: { data: null, error: null } });
  const result = await reviseDesignProject(client, "session-token-1", "does-not-exist", {
    totalQuantity: 3,
    sizeBreakdown: [{ size: "M", qty: 3 }],
  });
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.status, 404);
});

test("a product with no automated repricing path (e.g. removed from the catalogue) is refused, never charged a guessed price", async () => {
  const { client } = fakeSupabase({
    designProjectSelect: { data: { ...frozenApparelProjectRow, productSlug: "no-longer-exists" }, error: null },
    designSideSelect: { data: sideWithOneObject, error: null },
    orderLineSelect: { data: null, error: null },
  });
  const result = await reviseDesignProject(client, "session-token-1", "proj-1", {
    totalQuantity: 3,
    sizeBreakdown: [{ size: "M", qty: 3 }],
  });
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.status, 422);
});
