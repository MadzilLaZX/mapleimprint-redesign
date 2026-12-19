import { test } from "node:test";
import assert from "node:assert/strict";
import { isCheckoutDisabled } from "./checkoutKillSwitch.ts";

test("isCheckoutDisabled is false when CHECKOUT_DISABLED is unset", () => {
  delete process.env.CHECKOUT_DISABLED;
  assert.equal(isCheckoutDisabled(), false);
});

test("isCheckoutDisabled is true for case/whitespace variants of \"true\" -- an operator typo under incident pressure must still disable checkout", () => {
  for (const value of ["true", "TRUE", "True", " true ", "tRuE"]) {
    process.env.CHECKOUT_DISABLED = value;
    assert.equal(isCheckoutDisabled(), true, `expected "${value}" to disable checkout`);
  }
  delete process.env.CHECKOUT_DISABLED;
});

test("isCheckoutDisabled is false for a genuinely different value, never a loose truthy check", () => {
  for (const value of ["1", "yes", "false", "", "TRUEX"]) {
    process.env.CHECKOUT_DISABLED = value;
    assert.equal(isCheckoutDisabled(), false, `expected "${value}" to NOT disable checkout`);
  }
  delete process.env.CHECKOUT_DISABLED;
});
