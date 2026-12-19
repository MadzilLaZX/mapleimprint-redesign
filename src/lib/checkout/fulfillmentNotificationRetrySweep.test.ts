import { test } from "node:test";
import assert from "node:assert/strict";
import {
  sweepPendingFulfillmentNotifications,
  findPendingFulfillmentNotifications,
  MAX_NOTIFICATION_RETRY_ATTEMPTS,
  type PendingFulfillmentNotification,
} from "./fulfillmentNotificationRetrySweep.ts";
import { InMemoryFulfillmentNotificationOutbox } from "./fulfillmentNotificationOutbox.ts";

const now = new Date("2026-12-08T00:00:00Z");

// recipientEmail defaults to an address that always passes the guard in these tests (VERCEL_ENV
// is unset in this local test process, and isRecipientApprovedForEnvironment is permissive when
// unset) -- existing tests exercise genuine send success/failure/crash paths, not the policy-block
// path, which has its own dedicated tests below using an explicit VERCEL_ENV.
function makeEvent(
  eventId: string,
  notificationAttempts: number,
  send: () => Promise<boolean>,
  recipientEmail = "customer@example.com",
): PendingFulfillmentNotification {
  return { eventId, notificationAttempts, recipientEmail, send };
}

test("sweep: a pending event is retried and, on success, recorded as sent", async () => {
  const outbox = new InMemoryFulfillmentNotificationOutbox();
  const attempts: Array<{ eventId: string; attempts: number }> = [];
  const markAttempt = async (eventId: string, n: number) => {
    attempts.push({ eventId, attempts: n });
  };

  const result = await sweepPendingFulfillmentNotifications(
    outbox,
    now,
    [makeEvent("event-1", 0, async () => true)],
    markAttempt,
    0,
  );

  assert.deepEqual(result, { scanned: 1, sent: 1, stillPending: 0, gaveUp: 0, blockedByPolicy: 0 });
  assert.deepEqual(attempts, [{ eventId: "event-1", attempts: 1 }]);
  assert.equal(outbox.peek("event-1")?.notifiedAt?.getTime(), now.getTime());
});

test("sweep: a send that fails again is left pending, not given up on, as long as attempts remain under the bound", async () => {
  const outbox = new InMemoryFulfillmentNotificationOutbox();
  const result = await sweepPendingFulfillmentNotifications(
    outbox,
    now,
    [makeEvent("event-1", 2, async () => false)],
    async () => {},
    0,
  );
  assert.deepEqual(result, { scanned: 1, sent: 0, stillPending: 1, gaveUp: 0, blockedByPolicy: 0 });
});

test("sweep: bounded retries -- an event that has already exhausted MAX_NOTIFICATION_RETRY_ATTEMPTS is skipped (gaveUp), never dispatched again", async () => {
  const outbox = new InMemoryFulfillmentNotificationOutbox();
  let sendCalls = 0;
  const result = await sweepPendingFulfillmentNotifications(
    outbox,
    now,
    [makeEvent("event-1", MAX_NOTIFICATION_RETRY_ATTEMPTS, async () => { sendCalls++; return true; })],
    async () => {},
    0,
  );
  assert.deepEqual(result, { scanned: 1, sent: 0, stillPending: 0, gaveUp: 1, blockedByPolicy: 0 });
  assert.equal(sendCalls, 0, "an event that exhausted its retry budget must never be dispatched again");
});

test("sweep: attempt count is marked BEFORE dispatch, so a crash mid-send still counts against the bound", async () => {
  const outbox = new InMemoryFulfillmentNotificationOutbox();
  const markedBeforeSend: boolean[] = [];
  let marked = false;
  const markAttempt = async () => {
    marked = true;
  };
  const crashingSend = async () => {
    markedBeforeSend.push(marked);
    throw new Error("process crashed mid-send");
  };

  await sweepPendingFulfillmentNotifications(outbox, now, [makeEvent("event-1", 0, crashingSend)], markAttempt, 0);
  assert.deepEqual(markedBeforeSend, [true], "the attempt counter must be incremented before the send is attempted, not after");
});

test("sweep: multiple events are each processed independently, in order, and a duplicate send never happens for an already-sent event", async () => {
  const outbox = new InMemoryFulfillmentNotificationOutbox();
  const sendCallsByEvent = new Map<string, number>();
  const makeTrackedEvent = (id: string) =>
    makeEvent(id, 0, async () => {
      sendCallsByEvent.set(id, (sendCallsByEvent.get(id) ?? 0) + 1);
      return true;
    });

  const result = await sweepPendingFulfillmentNotifications(
    outbox,
    now,
    [makeTrackedEvent("event-a"), makeTrackedEvent("event-b"), makeTrackedEvent("event-c")],
    async () => {},
    0,
  );

  assert.deepEqual(result, { scanned: 3, sent: 3, stillPending: 0, gaveUp: 0, blockedByPolicy: 0 });
  assert.equal(sendCallsByEvent.get("event-a"), 1);
  assert.equal(sendCallsByEvent.get("event-b"), 1);
  assert.equal(sendCallsByEvent.get("event-c"), 1);
});

test("sweep: an event already marked sent (e.g. by a concurrent dispatch elsewhere) is a safe no-op, never double-sent", async () => {
  const outbox = new InMemoryFulfillmentNotificationOutbox();
  // Simulate the event already having been delivered by some other path (e.g. the original
  // real-time dispatch at transition time, racing a later sweep run).
  const claim = await outbox.claim("event-1", now);
  await outbox.markSent("event-1", (claim as { claimToken: string }).claimToken, now);

  let sendCalls = 0;
  const result = await sweepPendingFulfillmentNotifications(
    outbox,
    now,
    [makeEvent("event-1", 0, async () => { sendCalls++; return true; })],
    async () => {},
    0,
  );
  assert.equal(sendCalls, 0, "an already-sent event must never be dispatched again by the sweep");
  assert.equal(result.sent, 0);
  assert.equal(result.stillPending, 1, "already_sent is reported as stillPending=1 here since the sweep's own send was never attempted -- the event is not actually pending, this just reflects it wasn't THIS call's send");
});

// Fixed this round: a policy-blocked recipient (emailRecipientGuard.ts would reject it -- no
// approved Preview test recipient configured) must never consume retry budget, since it isn't a
// delivery failure, it's a configuration gap that resolves the moment an approved recipient
// exists. These tests set VERCEL_ENV directly rather than relying on ambient state, and restore
// it afterward -- this file runs in the same process as every other test in the suite.
function withEnv(vars: Record<string, string | undefined>, fn: () => Promise<void>) {
  const original: Record<string, string | undefined> = {};
  for (const key of Object.keys(vars)) original[key] = process.env[key];
  return (async () => {
    try {
      for (const [key, value] of Object.entries(vars)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
      await fn();
    } finally {
      for (const [key, value] of Object.entries(original)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  })();
}

test("sweep: a Preview-blocked recipient is reported separately and never consumes retry budget", () =>
  withEnv({ VERCEL_ENV: "preview", RESEND_TEST_RECIPIENT_ALLOWLIST: undefined }, async () => {
    const outbox = new InMemoryFulfillmentNotificationOutbox();
    let sendCalls = 0;
    let markAttemptCalls = 0;
    const result = await sweepPendingFulfillmentNotifications(
      outbox,
      now,
      [makeEvent("event-1", 2, async () => { sendCalls++; return true; }, "real-customer@example.com")],
      async () => { markAttemptCalls++; },
      0,
    );
    assert.deepEqual(result, { scanned: 1, sent: 0, stillPending: 0, gaveUp: 0, blockedByPolicy: 1 });
    assert.equal(sendCalls, 0, "a policy-blocked event must never reach the real send closure");
    assert.equal(markAttemptCalls, 0, "a policy-blocked event must never increment the retry-attempt counter");
  }));

test("sweep: a Preview-blocked event stays at its prior attempt count, so it keeps its full retry budget once a recipient is approved", () =>
  withEnv({ VERCEL_ENV: "preview", RESEND_TEST_RECIPIENT_ALLOWLIST: undefined }, async () => {
    const outbox = new InMemoryFulfillmentNotificationOutbox();
    // Already at MAX_NOTIFICATION_RETRY_ATTEMPTS - 1 from genuine prior failures -- one more
    // policy-blocked "attempt" must NOT push it over the edge into gaveUp.
    const result = await sweepPendingFulfillmentNotifications(
      outbox,
      now,
      [makeEvent("event-1", MAX_NOTIFICATION_RETRY_ATTEMPTS - 1, async () => true, "real-customer@example.com")],
      async () => { throw new Error("must not be called -- this is a policy block, not a genuine attempt"); },
      0,
    );
    assert.equal(result.blockedByPolicy, 1);
    assert.equal(result.gaveUp, 0, "an event one short of the real limit must not be silently given up on due to a policy block");
  }));

test("sweep: an approved Preview recipient is genuinely attempted, not blocked", () =>
  withEnv({ VERCEL_ENV: "preview", RESEND_TEST_RECIPIENT_ALLOWLIST: "tester@mapleimprint.ca" }, async () => {
    const outbox = new InMemoryFulfillmentNotificationOutbox();
    let sendCalls = 0;
    const result = await sweepPendingFulfillmentNotifications(
      outbox,
      now,
      [makeEvent("event-1", 0, async () => { sendCalls++; return true; }, "tester@mapleimprint.ca")],
      async () => {},
      0,
    );
    assert.deepEqual(result, { scanned: 1, sent: 1, stillPending: 0, gaveUp: 0, blockedByPolicy: 0 });
    assert.equal(sendCalls, 1);
  }));

test("sweep: Production is never policy-blocked, regardless of the allowlist", () =>
  withEnv({ VERCEL_ENV: "production", RESEND_TEST_RECIPIENT_ALLOWLIST: undefined }, async () => {
    const outbox = new InMemoryFulfillmentNotificationOutbox();
    const result = await sweepPendingFulfillmentNotifications(
      outbox,
      now,
      [makeEvent("event-1", 0, async () => true, "real-customer@example.com")],
      async () => {},
      0,
    );
    assert.equal(result.blockedByPolicy, 0, "Production must never be gated by this check -- zero behavior change there");
    assert.equal(result.sent, 1);
  }));

test("sweep: an event already at MAX_NOTIFICATION_RETRY_ATTEMPTS is reported as gaveUp, not blockedByPolicy, even if it would also be policy-blocked", () =>
  withEnv({ VERCEL_ENV: "preview", RESEND_TEST_RECIPIENT_ALLOWLIST: undefined }, async () => {
    const outbox = new InMemoryFulfillmentNotificationOutbox();
    const result = await sweepPendingFulfillmentNotifications(
      outbox,
      now,
      [makeEvent("event-1", MAX_NOTIFICATION_RETRY_ATTEMPTS, async () => true, "real-customer@example.com")],
      async () => {},
      0,
    );
    assert.deepEqual(result, { scanned: 1, sent: 0, stillPending: 0, gaveUp: 1, blockedByPolicy: 0 }, "the real-failure exhaustion check takes priority once genuinely exhausted -- there's no remaining budget for policy to matter either way");
  }));

// findPendingFulfillmentNotifications's own join-and-closure-building logic, against a fake
// Supabase-shaped client (same posture as fakeAdminForOrderQuote elsewhere in this codebase) --
// the real SQL conditions it issues are separately verified against genuine PostgreSQL in
// fulfillmentNotificationRetrySweep.pglite.test.ts.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function fakeAdminForSweep(eventRows: Record<string, unknown>[], orderRows: Record<string, unknown>[]): any {
  let eventQueryCalls = 0;
  return {
    from(table: string) {
      if (table === "MapleOrderFulfillmentEvent") {
        // The real function issues two separate queries (unclaimed, then stale); a row can only
        // ever genuinely match one of them, so this fake returns the rows on the first call only.
        eventQueryCalls++;
        const data = eventQueryCalls === 1 ? eventRows : [];
        const chain = {
          select: () => chain,
          is: () => chain,
          lt: () => chain,
          in: () => chain,
          order: () => chain,
          limit: async () => ({ data }),
        };
        return chain;
      }
      if (table === "MapleOrder") {
        return { select: () => ({ in: async () => ({ data: orderRows }) }) };
      }
      throw new Error(`unexpected table ${table}`);
    },
  };
}

test("findPendingFulfillmentNotifications: joins event rows to their real order's contact info and builds a working send closure", async () => {
  const admin = fakeAdminForSweep(
    [{ id: "event-1", orderId: "order-1", toStatus: "SHIPPED", shippingCarrier: "UPS", trackingNumber: "TRACK1", notificationAttempts: 2 }],
    [{ id: "order-1", reference: "MO-FAKE-1", contactName: "Jamie", contactEmail: "jamie@example.com" }],
  );
  const pending = await findPendingFulfillmentNotifications(admin, new Date(), 60_000);
  assert.equal(pending.length, 1);
  assert.equal(pending[0].eventId, "event-1");
  assert.equal(pending[0].notificationAttempts, 2);
  assert.equal(pending[0].recipientEmail, "jamie@example.com", "recipientEmail must come from the real order's contactEmail, for the sweep's pre-dispatch policy check");
  // sendEmail with no RESEND_API_KEY configured in this test process returns false, not throws --
  // proves the closure is wired correctly without needing a real provider key.
  const sent = await pending[0].send();
  assert.equal(sent, false);
});

test("findPendingFulfillmentNotifications: an event whose order no longer exists is skipped, not guessed at", async () => {
  const admin = fakeAdminForSweep(
    [{ id: "event-1", orderId: "order-missing", toStatus: "SHIPPED", shippingCarrier: null, trackingNumber: null, notificationAttempts: 0 }],
    [],
  );
  const pending = await findPendingFulfillmentNotifications(admin, new Date(), 60_000);
  assert.equal(pending.length, 0);
});

test("findPendingFulfillmentNotifications: two different pending events for the SAME order only look up that order once", async () => {
  // A realistic case: one order has two separate unnotified events (e.g. SHIPPED then later
  // COMPLETED, both still pending) -- the order lookup must be deduplicated by orderId, not
  // issued once per event row.
  let orderLookupIds: string[] = [];
  let eventQueryCalls = 0;
  const admin = {
    from(table: string) {
      if (table === "MapleOrderFulfillmentEvent") {
        // The real function issues two separate queries (unclaimed, then stale) -- in reality a
        // row can only ever match ONE of the two (notificationClaimedAt is either null or a real
        // timestamp, never both), so this fake returns the real rows on the first call only,
        // mirroring that mutual exclusivity rather than artificially duplicating them.
        eventQueryCalls++;
        const data =
          eventQueryCalls === 1
            ? [
                { id: "event-1", orderId: "order-1", toStatus: "SHIPPED", shippingCarrier: null, trackingNumber: null, notificationAttempts: 0 },
                { id: "event-2", orderId: "order-1", toStatus: "COMPLETED", shippingCarrier: null, trackingNumber: null, notificationAttempts: 0 },
              ]
            : [];
        const chain = {
          select: () => chain,
          is: () => chain,
          lt: () => chain,
          in: () => chain,
          order: () => chain,
          limit: async () => ({ data }),
        };
        return chain;
      }
      if (table === "MapleOrder") {
        return {
          select: () => ({
            in: async (_col: string, ids: string[]) => {
              orderLookupIds = ids;
              return { data: [{ id: "order-1", reference: "MO-FAKE-1", contactName: "Jamie", contactEmail: "jamie@example.com" }] };
            },
          }),
        };
      }
      throw new Error(`unexpected table ${table}`);
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
  const pending = await findPendingFulfillmentNotifications(admin, new Date(), 60_000);
  assert.deepEqual(orderLookupIds, ["order-1"], "the same orderId shared by two different events must only be looked up once");
  assert.equal(pending.length, 2, "both distinct events must still be returned, each with its own send closure");
});
