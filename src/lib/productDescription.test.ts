import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitizeProductDescription } from "./productDescription.ts";

test("sanitizeProductDescription: repairs the confirmed adidas polo run-on sentence", () => {
  const broken = "due to the lightweight fabricEmbroidery decoration should be performed with the proper equipment";
  assert.ok(
    sanitizeProductDescription(broken).includes("lightweight fabric. Embroidery decoration should be performed"),
  );
});

test("sanitizeProductDescription: leaves unrelated copy untouched", () => {
  const untouched = "Ribbed-knit collar. Taped neck and shoulders. 100% U.S. cotton.";
  assert.equal(sanitizeProductDescription(untouched), untouched);
});
