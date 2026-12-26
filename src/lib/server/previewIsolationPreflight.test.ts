import { test } from "node:test";
import assert from "node:assert/strict";
import { runPreviewIsolationPreflight } from "./previewIsolationPreflight.ts";

function expectAllPassed(checks: ReturnType<typeof runPreviewIsolationPreflight>["checks"]) {
  const failed = checks.filter((c) => !c.passed);
  assert.deepEqual(failed, [], `expected every check to pass, but these failed: ${JSON.stringify(failed)}`);
}

test("a genuinely isolated Preview+Sandbox deployment passes every check", () => {
  const report = runPreviewIsolationPreflight({
    vercelEnv: "preview",
    squareEnv: "sandbox",
    squareApplicationId: "sandbox-sq0idb-dRxP7w32h3rLOtbxVgSTQA",
    supabaseUrl: "https://yqtkfogdcozqrvqblicn.supabase.co",
  });
  assert.equal(report.allPassed, true);
  expectAllPassed(report.checks);
});

test("fails the Supabase-isolation check when the configured Supabase URL matches the known Production project", () => {
  const report = runPreviewIsolationPreflight({
    vercelEnv: "preview",
    squareEnv: "sandbox",
    squareApplicationId: "sandbox-sq0idb-dRxP7w32h3rLOtbxVgSTQA",
    supabaseUrl: "https://ovqkwedpwmuusnijbxro.supabase.co",
  });
  assert.equal(report.allPassed, false);
  const check = report.checks.find((c) => c.id === "supabase-isolated-from-production");
  assert.equal(check?.passed, false);
});

test("fails the Square-application-id check when a live-shaped id is configured instead of a sandbox one", () => {
  const report = runPreviewIsolationPreflight({
    vercelEnv: "preview",
    squareEnv: "sandbox",
    squareApplicationId: "sq0idp-realLiveApplicationId",
    supabaseUrl: "https://yqtkfogdcozqrvqblicn.supabase.co",
  });
  assert.equal(report.allPassed, false);
  const check = report.checks.find((c) => c.id === "square-application-id-sandbox-shaped");
  assert.equal(check?.passed, false);
});

test("fails the Square-environment check when NEXT_PUBLIC_SQUARE_ENVIRONMENT is production", () => {
  const report = runPreviewIsolationPreflight({
    vercelEnv: "preview",
    squareEnv: "production",
    squareApplicationId: "sandbox-sq0idb-dRxP7w32h3rLOtbxVgSTQA",
    supabaseUrl: "https://yqtkfogdcozqrvqblicn.supabase.co",
  });
  assert.equal(report.allPassed, false);
  assert.equal(report.checks.find((c) => c.id === "square-env-sandbox")?.passed, false);
  // A Preview deployment with Square set to production would ALSO pass canDispatchRealFulfillmentSideEffect's
  // vercelEnv check but fail its own production requirement -- still correctly blocked overall.
  assert.equal(report.checks.find((c) => c.id === "fulfillment-dispatch-guard-active")?.passed, true);
});

test("fails every deployment-shape check for plain local dev (everything unset)", () => {
  const report = runPreviewIsolationPreflight({});
  assert.equal(report.allPassed, false);
  assert.equal(report.checks.find((c) => c.id === "deployment-is-preview")?.passed, false);
  assert.equal(report.checks.find((c) => c.id === "square-env-sandbox")?.passed, false);
});

test("defaults to reading live env vars when called with no arguments", () => {
  const ORIGINAL_VERCEL_ENV = process.env.VERCEL_ENV;
  try {
    delete process.env.VERCEL_ENV;
    const report = runPreviewIsolationPreflight();
    assert.equal(report.vercelEnv, undefined);
  } finally {
    if (ORIGINAL_VERCEL_ENV === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = ORIGINAL_VERCEL_ENV;
  }
});
