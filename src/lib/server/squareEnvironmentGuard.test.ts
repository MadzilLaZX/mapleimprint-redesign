import { test } from "node:test";
import assert from "node:assert/strict";
import { refuseIfSquareEnvironmentMismatchesDeploymentContext } from "./squareEnvironmentGuard.ts";

test("throws when Production is left on Sandbox -- the 'real payments silently do nothing' case", () => {
  assert.throws(() => refuseIfSquareEnvironmentMismatchesDeploymentContext("production", "sandbox"));
  assert.throws(() => refuseIfSquareEnvironmentMismatchesDeploymentContext("production", undefined));
});

test("throws when non-Production traffic points at real Square -- the 'test traffic charges a real card' case", () => {
  assert.throws(() => refuseIfSquareEnvironmentMismatchesDeploymentContext("preview", "production"));
  assert.throws(() => refuseIfSquareEnvironmentMismatchesDeploymentContext("development", "production"));
});

test("does not throw when Production correctly matches production", () => {
  assert.doesNotThrow(() => refuseIfSquareEnvironmentMismatchesDeploymentContext("production", "production"));
});

test("does not throw when Preview correctly matches sandbox", () => {
  assert.doesNotThrow(() => refuseIfSquareEnvironmentMismatchesDeploymentContext("preview", "sandbox"));
});

test("does not throw for plain local dev (VERCEL_ENV unset) regardless of which Square environment is configured -- no deployment context to cross-check against", () => {
  assert.doesNotThrow(() => refuseIfSquareEnvironmentMismatchesDeploymentContext(undefined, "sandbox"));
  assert.doesNotThrow(() => refuseIfSquareEnvironmentMismatchesDeploymentContext(undefined, "production"));
  assert.doesNotThrow(() => refuseIfSquareEnvironmentMismatchesDeploymentContext(undefined, undefined));
});
