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

// Round 3B Phase 3's payload audit against the directive's required-field list: order/payment
// status, the tax/shipping/subtotal breakdown, fulfillment method, and each line's own price are
// all now included (using existing MapleOrderLine columns and the same amountBreakdown/fulfillment
// already computed for the customer/owner emails). Round 3C added `orderNotes` (see the test
// below) -- see buildN8nOrderConfirmationPayload's header comment for the one field (supplier SKU)
// that remains genuinely absent because the underlying data doesn't exist anywhere upstream, not
// because this builder omits it.
test("includes explicit order/payment status, the amount breakdown, fulfillment method, and each line's own price", () => {
  const payload = buildN8nOrderConfirmationPayload({
    orderId: "order-5",
    reference: "MO-TEST-5",
    contactName: "Jamie Customer",
    contactEmail: "jamie@example.com",
    totalCents: 5999,
    amountBreakdown: { subtotalCents: 5000, shippingCents: 500, taxCents: 499 },
    fulfillment: { method: "pickup", pickupLabel: "Main Store", pickupAddressLine: "123 Main St, Ottawa, ON K1A 0A1", pickupHoursLines: ["Mon-Fri: 9am-5pm"] },
    lines: [
      {
        id: "line-1",
        productName: "Custom Hoodie",
        categorySlug: "hoodies",
        colourName: "Aquatic",
        quantity: 1,
        sizeBreakdown: { L: 1 },
        unitPriceCents: 5999,
        lineTotalCents: 5999,
        customizationType: "CUSTOM",
        designProjectId: "design-A",
        designSnapshot: { sides: [] },
      },
    ],
  });

  assert.equal(payload.status, "PAID");
  assert.equal(payload.paymentStatus, "PAID");
  assert.deepEqual(payload.amountBreakdown, { subtotalCents: 5000, shippingCents: 500, taxCents: 499 });
  assert.equal(payload.fulfillment?.method, "pickup");
  assert.equal(payload.fulfillment?.pickupLabel, "Main Store");
  assert.equal(payload.lines[0].unitPriceCents, 5999);
  assert.equal(payload.lines[0].lineTotalCents, 5999);
  assert.equal(payload.lines[0].customizationType, "CUSTOM");
  // Round 5C Phase 3: colourName/sizeBreakdown ARE passed through by the real implementation
  // (fulfillOrder.ts's buildN8nOrderConfirmationPayload, lines 346/348) -- every test above sends
  // them as input but none asserted they survive into the output, so staff could have silently
  // lost size/colour information without any test ever catching it.
  assert.equal(payload.lines[0].colourName, "Aquatic");
  assert.deepEqual(payload.lines[0].sizeBreakdown, { L: 1 });
});

// Round 5C Phase 3: the pickup test above never exercised the OTHER real fulfillment.method
// ("delivery") at all -- genuinely untested until now, not just under-asserted.
test("fulfillment method 'delivery' (shipping, the non-pickup path) passes through just as faithfully as 'pickup'", () => {
  const payload = buildN8nOrderConfirmationPayload({
    orderId: "order-6",
    reference: "MO-TEST-6",
    contactName: "Jamie Customer",
    contactEmail: "jamie@example.com",
    totalCents: 7999,
    amountBreakdown: { subtotalCents: 6500, shippingCents: 1200, taxCents: 299 },
    fulfillment: { method: "delivery" },
    lines: [
      {
        id: "line-1",
        productName: "Custom Hoodie",
        categorySlug: "hoodies",
        colourName: "Black",
        quantity: 2,
        sizeBreakdown: { M: 2 },
        unitPriceCents: 3999,
        lineTotalCents: 7998,
        customizationType: "CUSTOM",
        designProjectId: "design-D",
        designSnapshot: { sides: [] },
      },
    ],
  });

  assert.equal(payload.fulfillment?.method, "delivery");
  assert.equal(payload.fulfillment?.pickupLabel, undefined, "delivery orders must never carry a stale pickup label");
  assert.deepEqual(payload.amountBreakdown, { subtotalCents: 6500, shippingCents: 1200, taxCents: 299 });
});

test("orderNotes passes through verbatim when present, and defaults to null (never undefined) when omitted", () => {
  const withNotes = buildN8nOrderConfirmationPayload({
    orderId: "order-notes-1",
    reference: "MO-TEST-NOTES-1",
    contactName: "Jamie Customer",
    contactEmail: "jamie@example.com",
    totalCents: 1000,
    orderNotes: "Please leave at the back door.",
    lines: [],
  });
  assert.equal(withNotes.orderNotes, "Please leave at the back door.");

  const withoutNotes = buildN8nOrderConfirmationPayload({
    orderId: "order-notes-2",
    reference: "MO-TEST-NOTES-2",
    contactName: "Jamie Customer",
    contactEmail: "jamie@example.com",
    totalCents: 1000,
    lines: [],
  });
  assert.equal(withoutNotes.orderNotes, null);
});

test("amountBreakdown/fulfillment/line price fields default to null, never undefined or a thrown error, when omitted", () => {
  const payload = buildN8nOrderConfirmationPayload({
    orderId: "order-6",
    reference: "MO-TEST-6",
    contactName: "Jamie Customer",
    contactEmail: "jamie@example.com",
    totalCents: 1000,
    lines: [{ id: "line-1", productName: "Blank Mug", categorySlug: "mugs", colourName: null, quantity: 1, sizeBreakdown: null, designProjectId: null, designSnapshot: null }],
  });

  assert.equal(payload.amountBreakdown, null);
  assert.equal(payload.fulfillment, null);
  assert.equal(payload.lines[0].unitPriceCents, null);
  assert.equal(payload.lines[0].lineTotalCents, null);
  assert.equal(payload.lines[0].customizationType, null);
});

// 2027-01-03 ("N8N AND ASSET FULFILLMENT"): the real fix for the gap where this payload never
// referenced the 300dpi production file or mockup preview at all, and fired before they could
// possibly exist (see n8nDispatchSweep.ts, which builds this payload only once
// isOrderReadyForN8nDispatch() is true, with these fields resolved to signed URLs via the same
// buildFileInventory() staff already use).
test("exportStatus/productionFiles/previewFiles default to null/empty, never omitted or thrown, when the caller doesn't supply them", () => {
  const payload = buildN8nOrderConfirmationPayload({
    orderId: "order-7",
    reference: "MO-TEST-7",
    contactName: "Jamie Customer",
    contactEmail: "jamie@example.com",
    totalCents: 1000,
    lines: [{ id: "line-1", productName: "Custom Hat", categorySlug: "hats", colourName: null, quantity: 1, sizeBreakdown: null, designProjectId: "design-A", designSnapshot: { sides: [] } }],
  });
  assert.equal(payload.lines[0].exportStatus, null);
  assert.deepEqual(payload.lines[0].productionFiles, []);
  assert.deepEqual(payload.lines[0].previewFiles, []);
});

test("exportStatus/productionFiles/previewFiles pass through exactly as given once export has actually completed", () => {
  const payload = buildN8nOrderConfirmationPayload({
    orderId: "order-8",
    reference: "MO-TEST-8",
    contactName: "Jamie Customer",
    contactEmail: "jamie@example.com",
    totalCents: 1000,
    lines: [
      {
        id: "line-1",
        productName: "Custom Hat",
        categorySlug: "hats",
        colourName: null,
        quantity: 1,
        sizeBreakdown: null,
        designProjectId: "design-A",
        designSnapshot: { sides: [] },
        exportStatus: "READY",
        productionFiles: [{ sideType: "front", pngUrl: "https://signed.example/front.png?token=x", svgUrl: null }],
        previewFiles: [{ sideType: "front", url: "https://signed.example/front-preview.png?token=y" }],
      },
    ],
  });
  assert.equal(payload.lines[0].exportStatus, "READY");
  assert.deepEqual(payload.lines[0].productionFiles, [{ sideType: "front", pngUrl: "https://signed.example/front.png?token=x", svgUrl: null }]);
  assert.deepEqual(payload.lines[0].previewFiles, [{ sideType: "front", url: "https://signed.example/front-preview.png?token=y" }]);
});
