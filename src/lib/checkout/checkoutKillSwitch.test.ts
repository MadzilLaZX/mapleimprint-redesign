import { test } from "node:test";
import assert from "node:assert/strict";
import { isCheckoutDisabled } from "./checkoutKillSwitch.ts";

test("isCheckoutDisabled is false when CHECKOUT_DISABLED is unset", () => {
  delete process.env.CHECKOUT_DISABLED;
  assert.equal(isCheckoutDisabled(), false);
});

test("isCheckoutDisabled is false for any value other than the exact string \"true\" -- never fail open on a typo", () => {
  for (const value of ["TRUE", "1", "yes", "True "]) {
    process.env.CHECKOUT_DISABLED = value;
    assert.equal(isCheckoutDisabled(), false, `expected "${value}" to NOT disable checkout`);
  }
  delete process.env.CHECKOUT_DISABLED;
});

test("isCheckoutDisabled is true only when CHECKOUT_DISABLED is exactly \"true\"", () => {
  process.env.CHECKOUT_DISABLED = "true";
  assert.equal(isCheckoutDisabled(), true);
  delete process.env.CHECKOUT_DISABLED;
});
