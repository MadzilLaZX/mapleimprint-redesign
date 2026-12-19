import { test } from "node:test";
import assert from "node:assert/strict";
import { isRecipientApprovedForEnvironment } from "./emailRecipientGuard.ts";

test("blocks any recipient on Preview when the allowlist is unset -- the 'new Resend creds, no approved testers yet' case", () => {
  assert.equal(isRecipientApprovedForEnvironment("preview", "customer@example.com", undefined), false);
  assert.equal(isRecipientApprovedForEnvironment("preview", "customer@example.com", ""), false);
});

test("blocks a recipient on Preview who isn't on the allowlist, even if other addresses are approved", () => {
  assert.equal(isRecipientApprovedForEnvironment("preview", "customer@example.com", "tester@mapleimprint.ca"), false);
});

test("allows a recipient on Preview who is on the allowlist -- case-insensitive, whitespace-tolerant", () => {
  assert.equal(isRecipientApprovedForEnvironment("preview", "Tester@MapleImprint.ca", "owner@mapleimprint.ca, tester@mapleimprint.ca"), true);
  assert.equal(isRecipientApprovedForEnvironment("preview", "  tester@mapleimprint.ca  ", "tester@mapleimprint.ca"), true);
});

test("always allows on Production regardless of the allowlist -- never gate real customer traffic", () => {
  assert.equal(isRecipientApprovedForEnvironment("production", "customer@example.com", undefined), true);
  assert.equal(isRecipientApprovedForEnvironment("production", "customer@example.com", ""), true);
});

test("is permissive for plain local dev (VERCEL_ENV unset) -- no deployment context to gate against", () => {
  assert.equal(isRecipientApprovedForEnvironment(undefined, "anyone@example.com", undefined), true);
});

test("blocks Vercel's own Development target the same as Preview -- not just undefined local dev", () => {
  assert.equal(isRecipientApprovedForEnvironment("development", "customer@example.com", undefined), false);
  assert.equal(isRecipientApprovedForEnvironment("development", "approved@mapleimprint.ca", "approved@mapleimprint.ca"), true);
});

test("blocks any unrecognized/ambiguous VERCEL_ENV value fail-closed -- never defaults to permissive on an unknown string", () => {
  assert.equal(isRecipientApprovedForEnvironment("staging", "customer@example.com", undefined), false);
  assert.equal(isRecipientApprovedForEnvironment("Production", "customer@example.com", undefined), false); // wrong case is NOT treated as production
  assert.equal(isRecipientApprovedForEnvironment("typo-preveiw", "customer@example.com", undefined), false);
});

test("malformed allowlist entries (blank segments, stray commas, whitespace-only) never widen approval beyond the real addresses listed", () => {
  assert.equal(isRecipientApprovedForEnvironment("preview", "customer@example.com", "tester@mapleimprint.ca,,  ,"), false);
  assert.equal(isRecipientApprovedForEnvironment("preview", "", "tester@mapleimprint.ca,,  ,"), false);
  assert.equal(isRecipientApprovedForEnvironment("preview", "anyone@example.com", "   "), false);
  assert.equal(isRecipientApprovedForEnvironment("preview", "tester@mapleimprint.ca", "tester@mapleimprint.ca,,  ,"), true);
});
