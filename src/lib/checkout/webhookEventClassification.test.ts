import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyWebhookEventInsert } from "./webhookEventClassification.ts";

test("no insert error -> fresh (first delivery of this event, proceed normally)", () => {
  assert.equal(classifyWebhookEventInsert(null, null), "fresh");
  assert.equal(classifyWebhookEventInsert(undefined, undefined), "fresh");
});

test("a non-unique-violation insert error -> insert_error (a real DB problem, return 502)", () => {
  assert.equal(classifyWebhookEventInsert("42501", null), "insert_error");
  assert.equal(classifyWebhookEventInsert("08006", undefined), "insert_error");
});

test("unique violation + processedSuccessfully=true -> duplicate (genuine redelivery of a completed event)", () => {
  assert.equal(classifyWebhookEventInsert("23505", true), "duplicate");
});

test("THE ROUND 7 BUG, now fixed: unique violation + processedSuccessfully=false -> retry, not duplicate", () => {
  assert.equal(classifyWebhookEventInsert("23505", false), "retry");
});

test("unique violation + processedSuccessfully missing/null (lookup failed or row vanished) -> retry, never silently treated as done", () => {
  assert.equal(classifyWebhookEventInsert("23505", null), "retry");
  assert.equal(classifyWebhookEventInsert("23505", undefined), "retry");
});
