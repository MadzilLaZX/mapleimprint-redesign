import { test } from "node:test";
import assert from "node:assert/strict";
import { rowForOrder, type PaidOrderRow } from "./sheets.ts";

const baseOrder: PaidOrderRow = {
  reference: "MO-TEST1234",
  contactName: "Jamie Smith",
  contactEmail: "jamie@example.com",
  fulfillmentMethod: "delivery",
  lines: [
    { productName: "Custom T-Shirt", quantity: 2, isCustomized: true },
    { productName: "Blank Tote Bag", quantity: 1, isCustomized: false },
  ],
  subtotalCents: 5000,
  taxCents: 650,
  shippingCents: 0,
  totalCents: 5650,
};

test("rowForOrder: columns are in the documented order and money is formatted as dollars.cents", () => {
  const row = rowForOrder(baseOrder);
  assert.equal(row[1], "MO-TEST1234", "Order Reference column");
  assert.equal(row[2], "PAID", "Payment Status column");
  assert.equal(row[3], "Jamie Smith");
  assert.equal(row[4], "jamie@example.com");
  assert.equal(row[5], "delivery");
  assert.equal(row[7], "50.00", "Subtotal formatted as dollars.cents, not raw integer cents");
  assert.equal(row[8], "6.50");
  assert.equal(row[9], "0.00");
  assert.equal(row[10], "56.50");
});

test("rowForOrder: product summary lists each line with quantity and a customization flag, never the design itself", () => {
  const row = rowForOrder(baseOrder);
  const products = row[6];
  assert.match(products, /Custom T-Shirt x2 \(Customized\)/);
  assert.match(products, /Blank Tote Bag x1(?! \(Customized\))/);
  assert.equal(products.includes("designProjectId"), false);
});

test("rowForOrder: missing optional money fields render as empty strings, not '0.00' or 'undefined'", () => {
  const row = rowForOrder({ ...baseOrder, subtotalCents: undefined, taxCents: undefined, shippingCents: undefined });
  assert.equal(row[7], "");
  assert.equal(row[8], "");
  assert.equal(row[9], "");
  // totalCents is required and always present
  assert.equal(row[10], "56.50");
});

test("rowForOrder: pickup fulfillment is recorded distinctly from delivery", () => {
  const row = rowForOrder({ ...baseOrder, fulfillmentMethod: "pickup" });
  assert.equal(row[5], "pickup");
});
