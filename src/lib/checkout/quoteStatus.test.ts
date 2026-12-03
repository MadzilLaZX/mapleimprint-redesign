import { test } from "node:test";
import assert from "node:assert/strict";
import { isQuoteStatus, isStaleSubmittedQuote, QUOTE_STATUSES } from "./quoteStatus.ts";

test("isQuoteStatus accepts every real status and rejects anything else", () => {
  for (const status of QUOTE_STATUSES) assert.equal(isQuoteStatus(status), true);
  assert.equal(isQuoteStatus("APPROVED"), false);
  assert.equal(isQuoteStatus(""), false);
  assert.equal(isQuoteStatus(null), false);
  assert.equal(isQuoteStatus(undefined), false);
  assert.equal(isQuoteStatus(42), false);
});

test("isStaleSubmittedQuote is false for any status other than SUBMITTED, regardless of age", () => {
  const ancient = new Date("2000-01-01").toISOString();
  const now = new Date("2026-01-01");
  for (const status of ["REVIEWING", "QUOTED", "WON", "LOST", "CANCELLED"]) {
    assert.equal(isStaleSubmittedQuote(status, ancient, now), false);
  }
});

test("isStaleSubmittedQuote is false for a SUBMITTED quote younger than 48h", () => {
  const now = new Date("2026-01-03T12:00:00Z");
  const createdAt = new Date("2026-01-02T00:00:00Z").toISOString(); // 36h before `now`
  assert.equal(isStaleSubmittedQuote("SUBMITTED", createdAt, now), false);
});

test("isStaleSubmittedQuote is true for a SUBMITTED quote at or past 48h, inclusive", () => {
  const now = new Date("2026-01-03T00:00:00Z");
  const exactlyFortyEightHoursBefore = new Date("2026-01-01T00:00:00Z").toISOString();
  assert.equal(isStaleSubmittedQuote("SUBMITTED", exactlyFortyEightHoursBefore, now), true);

  const olderStill = new Date("2025-12-01T00:00:00Z").toISOString();
  assert.equal(isStaleSubmittedQuote("SUBMITTED", olderStill, now), true);
});
