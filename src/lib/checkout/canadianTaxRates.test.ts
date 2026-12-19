import { test } from "node:test";
import assert from "node:assert/strict";
import { taxBreakdownWithPercent } from "./canadianTaxRates.ts";

// MAPLE IMPRINT | CHECKOUT UX, TAX AND SHIPPING IMPROVEMENTS -- Phase 1's explicit "display the
// applicable tax name and percentage clearly" requirement, as a pure, display-only enrichment of
// taxProvider.ts's existing breakdown shape (deliberately NOT a change to that module itself, so
// its own deepEqual-based test suite stays untouched).

test("Ontario HST: exact rate percent attached", () => {
  const result = taxBreakdownWithPercent([{ label: "HST", cents: 1300 }], "ON");
  assert.deepEqual(result, [{ label: "HST", cents: 1300, ratePercent: "13%" }]);
});

test("Quebec GST+QST: QST's real 9.975% is shown exactly, never rounded to 10% or 9.98%", () => {
  const result = taxBreakdownWithPercent(
    [
      { label: "GST", cents: 500 },
      { label: "QST", cents: 997 },
    ],
    "QC",
  );
  assert.deepEqual(result, [
    { label: "GST", cents: 500, ratePercent: "5%" },
    { label: "QST", cents: 997, ratePercent: "9.975%" },
  ]);
});

test("BC GST+PST: labels matched independently, each gets its own rate", () => {
  const result = taxBreakdownWithPercent(
    [
      { label: "GST", cents: 500 },
      { label: "BC PST", cents: 700 },
    ],
    "BC",
  );
  assert.deepEqual(result, [
    { label: "GST", cents: 500, ratePercent: "5%" },
    { label: "BC PST", cents: 700, ratePercent: "7%" },
  ]);
});

test("Alberta GST-only: no PST label to match, only GST gets a percent", () => {
  const result = taxBreakdownWithPercent([{ label: "GST", cents: 500 }], "AB");
  assert.deepEqual(result, [{ label: "GST", cents: 500, ratePercent: "5%" }]);
});

test("unrecognized province: percent omitted (null), never guessed", () => {
  const result = taxBreakdownWithPercent([{ label: "HST", cents: 1300 }], "XX");
  assert.deepEqual(result, [{ label: "HST", cents: 1300, ratePercent: null }]);
});

test("empty breakdown (e.g. international, zero-rated): returns empty, never throws", () => {
  assert.deepEqual(taxBreakdownWithPercent([], "ON"), []);
});

test("a label that doesn't match this province's own PST label (shouldn't happen in practice) is left without a percent, never mismatched to a different province's rate", () => {
  const result = taxBreakdownWithPercent([{ label: "QST", cents: 100 }], "BC");
  assert.deepEqual(result, [{ label: "QST", cents: 100, ratePercent: null }]);
});
