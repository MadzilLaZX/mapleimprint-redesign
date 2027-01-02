import { test } from "node:test";
import assert from "node:assert/strict";
import { isOrderReadyForN8nDispatch, sweepPendingN8nDispatches, type PendingN8nDispatch } from "./n8nDispatchSweep.ts";
import { InMemoryN8nDispatchOutbox } from "./n8nDispatchOutbox.ts";

const now = new Date("2027-01-03T00:00:00Z");

test("isOrderReadyForN8nDispatch: a line with no designProjectId (BLANK) never blocks readiness", () => {
  assert.equal(isOrderReadyForN8nDispatch([{ designProjectId: null, exportStatus: null }]), true);
});

test("isOrderReadyForN8nDispatch: a customized line still PROCESSING or not started (null) is NOT ready", () => {
  assert.equal(isOrderReadyForN8nDispatch([{ designProjectId: "proj-1", exportStatus: "PROCESSING" }]), false);
  assert.equal(isOrderReadyForN8nDispatch([{ designProjectId: "proj-1", exportStatus: null }]), false);
});

test("isOrderReadyForN8nDispatch: READY or FAILED both count as done -- a permanently-failed export must not block forever", () => {
  assert.equal(isOrderReadyForN8nDispatch([{ designProjectId: "proj-1", exportStatus: "READY" }]), true);
  assert.equal(isOrderReadyForN8nDispatch([{ designProjectId: "proj-1", exportStatus: "FAILED" }]), true);
});

test("isOrderReadyForN8nDispatch: a mixed order is ready only once EVERY customized line is done", () => {
  assert.equal(
    isOrderReadyForN8nDispatch([
      { designProjectId: "proj-1", exportStatus: "READY" },
      { designProjectId: "proj-2", exportStatus: "PROCESSING" },
      { designProjectId: null, exportStatus: null },
    ]),
    false,
  );
  assert.equal(
    isOrderReadyForN8nDispatch([
      { designProjectId: "proj-1", exportStatus: "READY" },
      { designProjectId: "proj-2", exportStatus: "FAILED" },
      { designProjectId: null, exportStatus: null },
    ]),
    true,
  );
});

function pending(orderId: string, send: () => Promise<boolean>, attempts = 0): PendingN8nDispatch {
  return { orderId, reference: `MO-${orderId}`, dispatchAttempts: attempts, payload: { orderId }, send };
}

test("sweepPendingN8nDispatches: dispatches every ready order and records the attempt before sending", async () => {
  const outbox = new InMemoryN8nDispatchOutbox();
  const attempted: { orderId: string; attempts: number }[] = [];
  const result = await sweepPendingN8nDispatches(
    outbox,
    now,
    { ready: [pending("order-1", async () => true), pending("order-2", async () => true)], waitingOnExport: 3, gaveUp: 1 },
    async (orderId, attempts) => {
      attempted.push({ orderId, attempts });
    },
  );
  assert.equal(result.dispatched, 2);
  assert.equal(result.stillPending, 0);
  assert.equal(result.waitingOnExport, 3);
  assert.equal(result.gaveUp, 1);
  assert.equal(result.scanned, 2 + 3 + 1);
  assert.deepEqual(attempted, [
    { orderId: "order-1", attempts: 1 },
    { orderId: "order-2", attempts: 1 },
  ]);
});

test("sweepPendingN8nDispatches: a failed send is reported as stillPending, not dispatched", async () => {
  const outbox = new InMemoryN8nDispatchOutbox();
  const result = await sweepPendingN8nDispatches(outbox, now, { ready: [pending("order-1", async () => false)], waitingOnExport: 0, gaveUp: 0 }, async () => {});
  assert.equal(result.dispatched, 0);
  assert.equal(result.stillPending, 1);
});

test("sweepPendingN8nDispatches: an order waiting on export is never passed marksAttempt -- it never burns retry budget for something that isn't its fault", async () => {
  const outbox = new InMemoryN8nDispatchOutbox();
  const attempted: string[] = [];
  await sweepPendingN8nDispatches(outbox, now, { ready: [], waitingOnExport: 5, gaveUp: 0 }, async (orderId) => {
    attempted.push(orderId);
  });
  assert.deepEqual(attempted, []);
});
