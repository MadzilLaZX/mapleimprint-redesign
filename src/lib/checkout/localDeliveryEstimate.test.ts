import { test } from "node:test";
import assert from "node:assert/strict";
import { isEligibleForLocalEstimate, LOCAL_DELIVERY_ESTIMATE } from "./localDeliveryEstimate.ts";

// MAPLE IMPRINT | CHECKOUT UX, TAX AND SHIPPING IMPROVEMENTS -- Phase 4's Ottawa/Gatineau
// provisional estimate. LOCAL_DELIVERY_ESTIMATE is intentionally null today (no real rate data to
// validate a range against -- see that file's own header), so every eligibility check below must
// return false regardless of how "eligible" the rest of the cart looks, proving the feature stays
// off until a real range is configured, not just until its OTHER conditions are met.

const SMALL_LINE = [{ quantity: 2, isBundle: false }];

test("LOCAL_DELIVERY_ESTIMATE is null today -- no fabricated range exists", () => {
  assert.equal(LOCAL_DELIVERY_ESTIMATE, null);
});

test("never eligible while LOCAL_DELIVERY_ESTIMATE is unset, even for an otherwise-perfect Ottawa small order", () => {
  assert.equal(isEligibleForLocalEstimate("delivery", "Ottawa", "ON", SMALL_LINE, 2), false);
});

test("never eligible for pickup, regardless of city", () => {
  assert.equal(isEligibleForLocalEstimate("pickup", "Ottawa", "ON", SMALL_LINE, 2), false);
});

test("never eligible outside Ottawa/Gatineau", () => {
  assert.equal(isEligibleForLocalEstimate("delivery", "Toronto", "ON", SMALL_LINE, 2), false);
  assert.equal(isEligibleForLocalEstimate("delivery", "Montreal", "QC", SMALL_LINE, 2), false);
});

test("city match is case-insensitive", () => {
  assert.equal(isEligibleForLocalEstimate("delivery", "GATINEAU", "QC", SMALL_LINE, 2), false); // still false: estimate unset
});

test("bundle lines (cases of drinkware) are excluded outright", () => {
  const bundleLine = [{ quantity: 1, isBundle: true }];
  assert.equal(isEligibleForLocalEstimate("delivery", "Ottawa", "ON", bundleLine, 2), false);
});

test("bulk quantity above threshold is excluded", () => {
  const bulkLine = [{ quantity: 500, isBundle: false }];
  assert.equal(isEligibleForLocalEstimate("delivery", "Ottawa", "ON", bulkLine, 2), false);
});

test("heavy/unknown weight is excluded, never assumed small", () => {
  assert.equal(isEligibleForLocalEstimate("delivery", "Ottawa", "ON", SMALL_LINE, 50), false);
  assert.equal(isEligibleForLocalEstimate("delivery", "Ottawa", "ON", SMALL_LINE, null), false);
});
