import { test } from "node:test";
import assert from "node:assert/strict";
import { isChitChatsPostagePurchaseEnabled } from "./chitChatsPostagePurchaseGate.ts";

test("isChitChatsPostagePurchaseEnabled is false (disabled) when CHIT_CHATS_POSTAGE_PURCHASE_ENABLED is unset -- the required default", () => {
  delete process.env.CHIT_CHATS_POSTAGE_PURCHASE_ENABLED;
  assert.equal(isChitChatsPostagePurchaseEnabled(), false);
});

test("isChitChatsPostagePurchaseEnabled is true only for case/whitespace variants of \"true\"", () => {
  for (const value of ["true", "TRUE", "True", " true ", "tRuE"]) {
    process.env.CHIT_CHATS_POSTAGE_PURCHASE_ENABLED = value;
    assert.equal(isChitChatsPostagePurchaseEnabled(), true, `expected "${value}" to enable real purchasing`);
  }
  delete process.env.CHIT_CHATS_POSTAGE_PURCHASE_ENABLED;
});

test("isChitChatsPostagePurchaseEnabled is false for a genuinely different value -- never a loose truthy check that could accidentally enable real purchasing", () => {
  for (const value of ["1", "yes", "false", "", "TRUEX", "enabled"]) {
    process.env.CHIT_CHATS_POSTAGE_PURCHASE_ENABLED = value;
    assert.equal(isChitChatsPostagePurchaseEnabled(), false, `expected "${value}" to NOT enable real purchasing`);
  }
  delete process.env.CHIT_CHATS_POSTAGE_PURCHASE_ENABLED;
});
