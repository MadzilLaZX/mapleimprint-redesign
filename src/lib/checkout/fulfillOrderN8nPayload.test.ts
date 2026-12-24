import { test } from "node:test";
import assert from "node:assert/strict";
import { buildN8nOrderConfirmationPayload } from "./fulfillOrder.ts";

// Per the 2026-12-22 Phase 5 directive: test the n8n production-handoff payload shape with mocked
// data covering multiple products, multiple designs, and missing assets. "Duplicate events" is
// NOT re-tested here -- that's already covered structurally one layer up: markOrderPaidAndNotify
// only ever reaches this builder when mark_order_paid_and_sync_attempt() returns newly_paid=true,
// which the DB function guarantees happens at most once per order (see
// migrationBatch009to027.pglite.test.ts's "duplicate webhook delivery" coverage and
// fulfillOrder.integration.test.ts's gated live equivalent) -- a duplicate delivery never reaches
// this function a second time, so there is no duplicate-payload case for this builder to produce.

test("multiple products, multiple distinct designs: every line's own design data is kept separate, never merged", () => {
  const payload = buildN8nOrderConfirmationPayload({
    orderId: "order-1",
    reference: "MO-TEST-1",
    contactName: "Jamie Customer",
    contactEmail: "jamie@example.com",
    totalCents: 9000,
    lines: [
      {
        id: "line-1",
        productName: "Custom Hoodie",
        categorySlug: "hoodies",
        colourName: "Black",
        quantity: 2,
        sizeBreakdown: { M: 2 },
        designProjectId: "design-A",
        designSnapshot: { sides: [{ sideType: "front", objects: [{ type: "text", content: "Team A" }] }] },
      },
      {
        id: "line-2",
        productName: "Custom T-Shirt",
        categorySlug: "t-shirts",
        colourName: "White",
        quantity: 1,
        sizeBreakdown: { L: 1 },
        designProjectId: "design-B",
        designSnapshot: { sides: [{ sideType: "front", objects: [{ type: "image", assetUrl: "https://example.com/logo.png" }] }] },
      },
    ],
  });

  assert.equal(payload.lines.length, 2);
  assert.equal(payload.lines[0].designProjectId, "design-A");
  assert.equal(payload.lines[1].designProjectId, "design-B");
  // Each line's designSnapshot must be its OWN object, not a shared reference that a later mutation
  // (in n8n, or in a future code change here) could cause to leak between unrelated line items.
  assert.notEqual(payload.lines[0].designSnapshot, payload.lines[1].designSnapshot);
  assert.deepEqual(payload.lines[0].designSnapshot, { sides: [{ sideType: "front", objects: [{ type: "text", content: "Team A" }] }] });
});

test("a blank/non-customized line (missing asset) passes through with null design fields, never fabricated", () => {
  const payload = buildN8nOrderConfirmationPayload({
    orderId: "order-2",
    reference: "MO-TEST-2",
    contactName: "Jamie Customer",
    contactEmail: "jamie@example.com",
    totalCents: 2000,
    lines: [
      {
        id: "line-1",
        productName: "Blank Tote Bag",
        categorySlug: "bags",
        colourName: "Natural",
        quantity: 4,
        sizeBreakdown: null,
        designProjectId: null,
        designSnapshot: null,
      },
    ],
  });

  assert.equal(payload.lines[0].designProjectId, null);
  assert.equal(payload.lines[0].designSnapshot, null);
  assert.equal(payload.lines[0].productName, "Blank Tote Bag");
});

test("a mixed cart (customized + blank lines together) keeps each line's own data distinct", () => {
  const payload = buildN8nOrderConfirmationPayload({
    orderId: "order-3",
    reference: "MO-TEST-3",
    contactName: "Jamie Customer",
    contactEmail: "jamie@example.com",
    totalCents: 5000,
    lines: [
      { id: "line-1", productName: "Custom Cap", categorySlug: "caps", colourName: "Red", quantity: 1, sizeBreakdown: null, designProjectId: "design-C", designSnapshot: { sides: [] } },
      { id: "line-2", productName: "Blank Mug", categorySlug: "mugs", colourName: null, quantity: 3, sizeBreakdown: null, designProjectId: null, designSnapshot: null },
    ],
  });

  assert.equal(payload.lines.length, 2);
  assert.equal(payload.lines[0].designProjectId, "design-C");
  assert.equal(payload.lines[1].designProjectId, null);
  // Top-level order fields are not duplicated per line or otherwise altered by line content.
  assert.equal(payload.orderId, "order-3");
  assert.equal(payload.totalCents, 5000);
});

test("field names match exactly what the real fetch body sends -- orderLineId, not the raw line id", () => {
  const payload = buildN8nOrderConfirmationPayload({
    orderId: "order-4",
    reference: "MO-TEST-4",
    contactName: "Jamie Customer",
    contactEmail: "jamie@example.com",
    totalCents: 1000,
    lines: [{ id: "raw-line-id", productName: "Custom Hat", categorySlug: "hats", colourName: null, quantity: 1, sizeBreakdown: null, designProjectId: null, designSnapshot: null }],
  });

  assert.equal(payload.lines[0].orderLineId, "raw-line-id");
  assert.ok(!("id" in payload.lines[0]), "the n8n payload must use orderLineId, not a bare id, to avoid any ambiguity with order-level ids on the receiving end");
});
