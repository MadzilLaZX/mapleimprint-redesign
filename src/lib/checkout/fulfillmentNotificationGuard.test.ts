import { test } from "node:test";
import assert from "node:assert/strict";
import { withFulfillmentNotificationLock } from "./fulfillmentNotificationGuard.ts";

test("withFulfillmentNotificationLock: two concurrent calls for the SAME (orderId, toStatus) share one attempt -- the real work runs only once", async () => {
  let calls = 0;
  const attempt = async () => {
    calls++;
    await new Promise((resolve) => setTimeout(resolve, 10));
    return "result";
  };

  const [a, b] = await Promise.all([
    withFulfillmentNotificationLock("order-1", "SHIPPED", attempt),
    withFulfillmentNotificationLock("order-1", "SHIPPED", attempt),
  ]);

  assert.equal(calls, 1, "a double-click/retry for the identical transition must only run the real attempt once");
  assert.equal(a, "result");
  assert.equal(b, "result");
});

test("withFulfillmentNotificationLock: concurrent calls for the SAME order but DIFFERENT toStatus values run independently -- never merged", async () => {
  const seen: string[] = [];
  const attemptFor = (toStatus: string) => async () => {
    seen.push(toStatus);
    await new Promise((resolve) => setTimeout(resolve, 10));
    return toStatus;
  };

  const [a, b] = await Promise.all([
    withFulfillmentNotificationLock("order-2", "SHIPPED", attemptFor("SHIPPED")),
    withFulfillmentNotificationLock("order-2", "COMPLETED", attemptFor("COMPLETED")),
  ]);

  assert.deepEqual(seen.sort(), ["COMPLETED", "SHIPPED"], "both distinct transitions must actually run");
  assert.equal(a, "SHIPPED");
  assert.equal(b, "COMPLETED", "the second request must get ITS OWN result, never the first request's");
});

test("withFulfillmentNotificationLock: a failed attempt is not cached -- a later call for the same key runs again", async () => {
  let calls = 0;
  await assert.rejects(
    withFulfillmentNotificationLock("order-3", "SHIPPED", async () => {
      calls++;
      throw new Error("transient failure");
    }),
  );
  await withFulfillmentNotificationLock("order-3", "SHIPPED", async () => {
    calls++;
  });
  assert.equal(calls, 2, "a later, genuinely new request must not be blocked forever by an earlier failed attempt");
});

test("withFulfillmentNotificationLock: different orders with the same toStatus never collide", async () => {
  let calls = 0;
  const attempt = async () => {
    calls++;
    await new Promise((resolve) => setTimeout(resolve, 10));
  };
  await Promise.all([
    withFulfillmentNotificationLock("order-a", "SHIPPED", attempt),
    withFulfillmentNotificationLock("order-b", "SHIPPED", attempt),
  ]);
  assert.equal(calls, 2);
});
