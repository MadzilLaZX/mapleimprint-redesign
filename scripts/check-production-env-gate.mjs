#!/usr/bin/env node
// Guards against exactly the 2026-12-19 incident: a Production deploy went out with
// NEXT_PUBLIC_SUPABASE_URL/NEXT_PUBLIC_SUPABASE_ANON_KEY completely unconfigured, silently
// breaking the entire "Customize" flow for every customer -- discovered only by a post-deploy
// audit, not at deploy time (see docs/post-production-verification-2026-12-19.md section 0).
//
// Runs automatically before every `npm run build` (see package.json's "prebuild" script, which
// npm invokes for any `npm run build` -- including Vercel's own default build command for this
// framework, so this runs on every real deploy with no extra configuration there). A no-op for
// local dev and Preview builds (VERCEL_ENV is unset locally, "preview" on Preview deploys) --
// only a real `VERCEL_ENV=production` build is held to this gate, since that's the one case an
// incomplete environment is a customer-facing incident rather than an expected, in-progress state.
import { spawnSync } from "node:child_process";

if (process.env.VERCEL_ENV !== "production") {
  console.log(`[check-production-env-gate] not a Production build (VERCEL_ENV=${process.env.VERCEL_ENV ?? "unset"}) -- skipping.`);
  process.exit(0);
}

console.log("[check-production-env-gate] Production build detected -- verifying required environment variables are present...");
const result = spawnSync(process.execPath, ["scripts/check-env-vars.mjs"], { stdio: "inherit" });
if (result.status !== 0) {
  console.error(
    "\n[check-production-env-gate] BLOCKING this Production build: one or more required environment " +
      "variables are missing or empty (see the report above). This build would otherwise ship with a " +
      "customer-facing feature silently broken. Fix it in Vercel's Production Environment Variables, " +
      "then redeploy -- never bypass this by removing a variable from check-env-vars.mjs's required list " +
      "without confirming that variable is genuinely no longer needed by any live code path.",
  );
  process.exit(1);
}
console.log("[check-production-env-gate] OK -- all required environment variables present for this Production build.");
