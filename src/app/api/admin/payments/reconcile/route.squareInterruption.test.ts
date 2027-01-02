// Closes the one recovery scenario the owner's 2027-01-02 "actual recovery testing" directive
// named that could not be proven against real staging (src/lib/checkout/paymentReconciliation.integration.test.ts's
// own "Square API interruption and subsequent recovery" test, there proven only as a
// SKIP-pending-credentials test): a Square API interruption mid-pagination. That integration test
// exercises runPaymentReconciliationSweep() itself (does processing-so-far survive the throw);
// THIS test exercises the layer directly above it -- the route's own checkpoint-preservation logic
// -- which is where "safe recovery" actually lives: does a thrown sweep error get classified
// 'failed' AND, critically, does the durable checkpoint get left untouched so the next run's
// overlap window still covers what was missed? No live Square/Supabase credential is needed here:
// every dependency is faked via node:test's module mocking, same convention as
// src/app/api/checkout/pay/route.test.ts.
import { test, mock } from "node:test";
import assert from "node:assert/strict";

const calls: { completeArgs?: unknown[]; advanceCheckpointCalled: boolean } = { advanceCheckpointCalled: false };

mock.module("@/lib/server/supabaseAdmin", {
  namedExports: { createAdminClient: () => ({}) },
});
mock.module("@/lib/server/squareClient", {
  namedExports: {
    squareLocationId: () => "LOC1",
    createSquareClient: () => ({}),
  },
});
mock.module("@/lib/checkout/paymentReconciliation", {
  namedExports: {
    // Simulates a Square API interruption partway through pagination -- the sweep itself already
    // processed some items (not this test's concern, covered by the integration test instead) but
    // ultimately rejects, exactly like a real fetch failure mid-`for await` would.
    runPaymentReconciliationSweep: async () => {
      throw new Error("Simulated Square API interruption mid-pagination.");
    },
  },
});
mock.module("@/lib/checkout/refundReconciliation", {
  namedExports: {
    runRefundReconciliationSweep: async () => ({ scanned: 0, recorded: 0, stillUnresolved: 0 }),
  },
});
mock.module("@/lib/checkout/reconciliationRunLock", {
  namedExports: {
    claimReconciliationRun: async () => ({ claimed: true, runId: "run-1", blockedSince: null }),
    heartbeatReconciliationRun: async () => true,
    completeReconciliationRun: async (_admin: unknown, _runId: string, outcome: unknown) => {
      calls.completeArgs = [outcome];
      return true; // the completion write itself applies cleanly -- not a fencing/abandon scenario
    },
    getReconciliationCheckpoint: async () => null, // first-ever run, no prior checkpoint
    advanceReconciliationCheckpoint: async () => {
      calls.advanceCheckpointCalled = true;
    },
  },
});

const { GET } = await import("./route.ts");

test("payment reconciliation route: a Square API interruption marks the run failed and NEVER advances the checkpoint", async () => {
  const res = await GET(new Request("http://localhost/api/admin/payments/reconcile?kind=payments"));
  assert.equal(res.status, 502, "a genuinely failed sweep must surface as a server error, not a silent 200");

  const body = await res.json();
  assert.equal(body.payments.error, "payments sweep failed -- see server logs.");

  assert.ok(calls.completeArgs, "completeReconciliationRun must have been called");
  const [outcome] = calls.completeArgs as [{ status: string; errorMessage: string }];
  assert.equal(outcome.status, "failed");
  assert.match(outcome.errorMessage, /Simulated Square API interruption/);

  assert.equal(
    calls.advanceCheckpointCalled,
    false,
    "the checkpoint must NOT advance on a failed run -- otherwise the next scheduled run's overlap window would silently skip exactly what this interrupted run never actually finished scanning",
  );
});
