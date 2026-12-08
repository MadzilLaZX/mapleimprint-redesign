import { test } from "node:test";
import assert from "node:assert/strict";
import { isValidCronAuthHeader } from "./cronAuth.ts";

test("valid token passes", () => {
  assert.equal(isValidCronAuthHeader("Bearer abc123", "abc123"), true);
});

test("wrong token is rejected", () => {
  assert.equal(isValidCronAuthHeader("Bearer wrong", "abc123"), false);
});

test("empty string secret always returns false", () => {
  assert.equal(isValidCronAuthHeader("Bearer ", ""), false);
});

test("undefined secret always returns false", () => {
  assert.equal(isValidCronAuthHeader("Bearer abc123", undefined), false);
});

test("null auth header is rejected", () => {
  assert.equal(isValidCronAuthHeader(null, "abc123"), false);
});

test("missing 'Bearer ' prefix is rejected", () => {
  assert.equal(isValidCronAuthHeader("abc123", "abc123"), false);
});
