import { isProductionSupabaseUrl } from "./knownProductionSupabaseProject";
import { canDispatchRealFulfillmentSideEffect } from "./externalDispatchGuard";

/** Round 3B Phase 2: an actual, runnable preflight check -- not just a one-time manual
 *  confirmation -- that a deployment claiming to be "safe to run genuine Square Sandbox
 *  transactions against" really is. Every check here is pulled from the directive's own list
 *  ("confirm Square SDK targets Sandbox... webhook destination is the intended test endpoint...
 *  no live fulfillment worker can consume test orders"), scoped to what this codebase can verify
 *  from its own configuration without making an outbound call to Square/Supabase/n8n itself (this
 *  is a config-shape check, not a live connectivity probe).
 *
 *  Deliberately returns a structured report rather than throwing -- the caller (a human running
 *  the Phase 5 Sandbox test orders, or the admin-only preflight endpoint) decides what "unsafe,
 *  refuse to proceed" means for their context; this module's job is just to make every individual
 *  signal explicit and checkable in one place instead of scattered manual env-var reads. */

export interface PreflightCheckResult {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface PreviewIsolationPreflightReport {
  vercelEnv: string | undefined;
  checks: PreflightCheckResult[];
  allPassed: boolean;
}

export interface PreviewIsolationPreflightEnv {
  vercelEnv?: string;
  squareEnv?: string;
  squareApplicationId?: string;
  supabaseUrl?: string;
}

function liveEnv(): PreviewIsolationPreflightEnv {
  return {
    vercelEnv: process.env.VERCEL_ENV,
    squareEnv: process.env.NEXT_PUBLIC_SQUARE_ENVIRONMENT,
    squareApplicationId: process.env.NEXT_PUBLIC_SQUARE_APPLICATION_ID,
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
  };
}

export function runPreviewIsolationPreflight(env: PreviewIsolationPreflightEnv = liveEnv()): PreviewIsolationPreflightReport {
  const checks: PreflightCheckResult[] = [];

  checks.push({
    id: "deployment-is-preview",
    label: "This deployment identifies itself as Preview",
    passed: env.vercelEnv === "preview",
    detail: `VERCEL_ENV=${env.vercelEnv ?? "(unset)"}`,
  });

  checks.push({
    id: "square-env-sandbox",
    label: "Square SDK/API target Sandbox",
    passed: env.squareEnv === "sandbox",
    detail: `NEXT_PUBLIC_SQUARE_ENVIRONMENT=${env.squareEnv ?? "(unset)"}`,
  });

  // Square's own Application ID convention: Sandbox ids are issued under the "sandbox-sq0idb-..."
  // prefix, real/live ids under "sq0idp-...". Not a network check, just a shape check -- catches
  // the realistic mistake of a Production application id being pasted into a Preview env var by
  // accident, which NEXT_PUBLIC_SQUARE_ENVIRONMENT=sandbox alone would not catch.
  const appId = env.squareApplicationId;
  checks.push({
    id: "square-application-id-sandbox-shaped",
    label: 'Square Application ID is Sandbox-shaped (starts with "sandbox-")',
    passed: Boolean(appId) && appId!.startsWith("sandbox-"),
    detail: appId ? `${appId.slice(0, 14)}...` : "(unset)",
  });

  const supabaseIsolated = !isProductionSupabaseUrl(env.supabaseUrl);
  checks.push({
    id: "supabase-isolated-from-production",
    label: "Supabase project is isolated from the known Production project",
    passed: supabaseIsolated,
    detail: supabaseIsolated ? "does not match the known Production project id" : "MATCHES the known Production project id",
  });

  // This is the Phase 1 fix, re-asserted here as its own explicit preflight check: for a genuine
  // Preview+Sandbox deployment shape, canDispatchRealFulfillmentSideEffect must be false (n8n,
  // Sheets logging, and real postage purchase all simulate instead of dispatching).
  const fulfillmentDispatchBlocked = !canDispatchRealFulfillmentSideEffect(env.vercelEnv, env.squareEnv);
  checks.push({
    id: "fulfillment-dispatch-guard-active",
    label: "Real fulfillment dispatch (n8n/Sheets/postage-purchase) is blocked for this deployment shape",
    passed: fulfillmentDispatchBlocked,
    detail: `canDispatchRealFulfillmentSideEffect(vercelEnv=${env.vercelEnv ?? "(unset)"}, squareEnv=${env.squareEnv ?? "(unset)"}) = ${!fulfillmentDispatchBlocked}`,
  });

  return { vercelEnv: env.vercelEnv, checks, allPassed: checks.every((c) => c.passed) };
}
