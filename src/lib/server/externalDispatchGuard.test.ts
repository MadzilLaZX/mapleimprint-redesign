import { test } from "node:test";
import assert from "node:assert/strict";
import {
  canDispatchRealFulfillmentSideEffect,
  captureSimulatedDispatch,
  getSimulatedDispatchLog,
  clearSimulatedDispatchLog,
} from "./externalDispatchGuard.ts";

test("canDispatchRealFulfillmentSideEffect is true only when VERCEL_ENV and the Square environment both genuinely claim production", () => {
  assert.equal(canDispatchRealFulfillmentSideEffect("production", "production"), true);
});

test("canDispatchRealFulfillmentSideEffect is false for Preview + Sandbox -- the exact shape of today's real Preview deployment", () => {
  assert.equal(canDispatchRealFulfillmentSideEffect("preview", "sandbox"), false);
});

test("canDispatchRealFulfillmentSideEffect is false when VERCEL_ENV is undefined (plain local dev), even if Square is somehow set to production", () => {
  assert.equal(canDispatchRealFulfillmentSideEffect(undefined, "production"), false);
});

test("canDispatchRealFulfillmentSideEffect is false when VERCEL_ENV claims production but Square does not -- a misconfigured deployment must never dispatch real side effects either", () => {
  assert.equal(canDispatchRealFulfillmentSideEffect("production", "sandbox"), false);
  assert.equal(canDispatchRealFulfillmentSideEffect("production", undefined), false);
});

test("canDispatchRealFulfillmentSideEffect defaults to reading live env vars when called with no arguments", () => {
  const ORIGINAL_VERCEL_ENV = process.env.VERCEL_ENV;
  const ORIGINAL_SQUARE_ENV = process.env.NEXT_PUBLIC_SQUARE_ENVIRONMENT;
  try {
    delete process.env.VERCEL_ENV;
    delete process.env.NEXT_PUBLIC_SQUARE_ENVIRONMENT;
    assert.equal(canDispatchRealFulfillmentSideEffect(), false);
  } finally {
    if (ORIGINAL_VERCEL_ENV === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = ORIGINAL_VERCEL_ENV;
    if (ORIGINAL_SQUARE_ENV === undefined) delete process.env.NEXT_PUBLIC_SQUARE_ENVIRONMENT;
    else process.env.NEXT_PUBLIC_SQUARE_ENVIRONMENT = ORIGINAL_SQUARE_ENV;
  }
});

test("canDispatchRealFulfillmentSideEffect refuses a genuine Production deployment when the order's own stored squareLocationId disagrees with the current deployment's configured location -- a Sandbox-origin (or otherwise foreign) order row must never trigger a real side effect even from a genuinely Production deployment", () => {
  assert.equal(
    canDispatchRealFulfillmentSideEffect("production", "production", {
      orderSquareLocationId: "sandbox-location-abc",
      currentSquareLocationId: "production-location-xyz",
    }),
    false,
  );
});

test("canDispatchRealFulfillmentSideEffect allows a genuine Production deployment when the order's own stored squareLocationId matches the current deployment's configured location", () => {
  assert.equal(
    canDispatchRealFulfillmentSideEffect("production", "production", {
      orderSquareLocationId: "production-location-xyz",
      currentSquareLocationId: "production-location-xyz",
    }),
    true,
  );
});

test("canDispatchRealFulfillmentSideEffect skips the order-location check entirely when no orderSquareLocationId is given -- callers with no specific order in hand (admin diagnostics, the Chit Chats purchase flag) keep the plain deployment-level answer", () => {
  assert.equal(canDispatchRealFulfillmentSideEffect("production", "production"), true);
  assert.equal(canDispatchRealFulfillmentSideEffect("production", "production", {}), true);
});

test("canDispatchRealFulfillmentSideEffect still refuses a non-Production deployment regardless of the order's location id", () => {
  assert.equal(
    canDispatchRealFulfillmentSideEffect("preview", "sandbox", {
      orderSquareLocationId: "sandbox-location-abc",
      currentSquareLocationId: "sandbox-location-abc",
    }),
    false,
  );
});

test("captureSimulatedDispatch records a timestamped entry retrievable via getSimulatedDispatchLog, and clearSimulatedDispatchLog empties it", () => {
  clearSimulatedDispatchLog();
  assert.deepEqual(getSimulatedDispatchLog(), []);

  captureSimulatedDispatch({ kind: "n8n-order-confirmation", reference: "MO-TEST1", reason: "not Production", detail: { foo: "bar" } });
  const log = getSimulatedDispatchLog();
  assert.equal(log.length, 1);
  assert.equal(log[0].kind, "n8n-order-confirmation");
  assert.equal(log[0].reference, "MO-TEST1");
  assert.deepEqual(log[0].detail, { foo: "bar" });
  assert.equal(typeof log[0].at, "string");

  clearSimulatedDispatchLog();
  assert.deepEqual(getSimulatedDispatchLog(), []);
});

test("captureSimulatedDispatch caps the log so a long-lived instance can't grow it unboundedly", () => {
  clearSimulatedDispatchLog();
  for (let i = 0; i < 250; i++) {
    captureSimulatedDispatch({ kind: "sheets-order-row", reference: `MO-${i}`, reason: "test" });
  }
  const log = getSimulatedDispatchLog();
  assert.ok(log.length <= 200, `expected the log to be capped at 200, got ${log.length}`);
  assert.equal(log[log.length - 1].reference, "MO-249", "the most recent entry must be kept, not dropped");
  clearSimulatedDispatchLog();
});
