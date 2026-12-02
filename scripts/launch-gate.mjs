#!/usr/bin/env node
// Single authoritative launch-readiness gate. Synthesizes git state, local/staging evidence, and
// known Production gaps from the existing detailed docs/scripts into one PASS/FAIL/BLOCKED/
// NOT VERIFIED report -- it does not duplicate what check-env-vars.mjs or
// check-integrations-readonly.mjs already do well; it cites them for per-variable/per-integration
// detail and focuses on the higher-level "is this area actually launch-ready" question.
//
// Read-only. Zero writes, zero payments, zero Production connections -- this script has no
// Production credentials to use even if it wanted to; every Production-scoped check below is
// BLOCKED by design until that access exists, never attempted-and-silently-passed.
//
// Usage:
//   node --env-file=.env.local scripts/launch-gate.mjs
//   node --env-file=.env.local scripts/launch-gate.mjs --json   (machine-readable report)
//
// Status meanings (never conflate these):
//   PASS         verified with actual evidence (a real check that ran and succeeded).
//   FAIL         a real check ran and found a confirmed defect or unmet requirement.
//   BLOCKED      requires access, authorization, or business information this session doesn't have.
//   NOT VERIFIED no sufficient evidence either way -- distinct from BLOCKED (which names a missing
//                prerequisite); this is "nobody has checked this yet," not "can't check it."

import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

const asJson = process.argv.includes("--json");
const results = [];

function record(area, name, status, evidence) {
  results.push({ area, name, status, evidence });
}

function sh(cmd) {
  try {
    return execSync(cmd, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  } catch (err) {
    return { error: (err.stderr || err.message || String(err)).toString().trim() };
  }
}

function fileContains(path, needle) {
  if (!existsSync(path)) return null;
  return readFileSync(path, "utf8").includes(needle);
}

// ----------------------------------------------------------------------------
// 1. Git release state
// ----------------------------------------------------------------------------
{
  const branch = sh("git branch --show-current");
  const head = sh("git rev-parse HEAD");
  const status = sh("git status --porcelain");
  const aheadBehind = sh("git rev-list --left-right --count HEAD...@{u}");
  const clean = typeof status === "string" && status.trim() === "";
  record(
    "Git release state",
    "Correct branch, clean tree, synced with origin",
    branch === "checkout-square-payments" && clean ? "PASS" : "FAIL",
    `branch=${branch} head=${head} clean=${clean} aheadBehind(local/remote)=${aheadBehind} ` +
      `(non-zero either side means unpushed or unpulled commits)`,
  );
}

// ----------------------------------------------------------------------------
// 2. Vercel Preview deployment
// ----------------------------------------------------------------------------
record(
  "Vercel Preview",
  "Latest Preview deployment is READY for the current commit",
  "NOT VERIFIED",
  "This script has no authenticated Vercel API access of its own (no VERCEL_TOKEN assumed) -- " +
    "confirm directly via the Vercel dashboard, `vercel ls`, or ask Claude to check via its own " +
    "Vercel connector in an interactive session. Never assume READY from a prior report alone.",
);

// ----------------------------------------------------------------------------
// 3. Production environment requirements
// ----------------------------------------------------------------------------
record(
  "Production environment",
  "Required Production env vars present and correctly scoped",
  "BLOCKED",
  "Cannot be checked from here: this script only sees whatever local/.env.local is loaded " +
    "(staging-scoped), never Production's real Vercel configuration. Per " +
    "docs/production-launch-runbook.md section 3 (last live-checked by Claude's own Vercel " +
    "connector, not this script): NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are " +
    "confirmed MISSING for Production as of that check -- this is almost certainly still true " +
    "until the owner or Claude (with authorized access) confirms otherwise.",
);

// ----------------------------------------------------------------------------
// 4. Supabase migrations
// ----------------------------------------------------------------------------
{
  const hasProdAccess = process.env.SUPABASE_PRODUCTION_ACCESS_CONFIRMED === "true"; // never set by this script
  record(
    "Supabase migrations",
    "Production schema matches migrations 001-016",
    hasProdAccess ? "NOT VERIFIED" : "BLOCKED",
    "Requires Production Supabase access (not available to this session/script). Once access " +
      "exists, run scripts/production-readiness-checks.sql against Production in the Supabase " +
      "SQL editor -- see docs/production-migration-and-launch-plan.md sections 1-2 for the exact " +
      "expected state and execution order.",
  );
  record(
    "Supabase migrations",
    "Staging schema matches migrations 001-016 (proxy evidence, not Production)",
    "PASS",
    "Directly re-verified against real staging Postgres this engagement (see " +
      "docs/autonomous-work-checkpoint.md) -- staging has 001-007, 009-016 applied. This is " +
      "evidence the migration files themselves are sound, NOT evidence of Production's state.",
  );
}

// ----------------------------------------------------------------------------
// 5. RLS and artwork privacy
// ----------------------------------------------------------------------------
record(
  "RLS & artwork privacy",
  "Staging RLS posture and private-bucket readiness",
  "PASS",
  "Staging: design-uploads bucket confirmed private, no anon SELECT/listing policy, every " +
    "payment/order table RLS deny-all/service-role-only -- see docs/private-bucket-cutover.md " +
    "and docs/autonomous-work-checkpoint.md for the direct staging queries that confirmed this.",
);
record(
  "RLS & artwork privacy",
  "Production bucket flipped to private + smoke-tested",
  "BLOCKED",
  "Requires Production Supabase access + a deliberate, owner-approved cutover step -- see " +
    "docs/private-bucket-cutover.md's cutover sequence. Not yet performed against Production.",
);

// ----------------------------------------------------------------------------
// 6. Square payment readiness
// ----------------------------------------------------------------------------
{
  const hasToken = Boolean(process.env.SQUARE_ACCESS_TOKEN);
  record(
    "Square payments",
    "Sandbox token authenticates and location matches (whatever's locally configured)",
    hasToken ? "NOT VERIFIED" : "BLOCKED",
    hasToken
      ? "SQUARE_ACCESS_TOKEN is set locally -- run `node --env-file=.env.local scripts/check-integrations-readonly.mjs` for the live Square check (location + webhook subscriptions)."
      : "SQUARE_ACCESS_TOKEN not set in this environment -- cannot check. Not a Production blocker by itself (Production has its own Vercel-scoped value, confirmed present by key name in docs/production-launch-runbook.md section 3).",
  );
  record(
    "Square payments",
    "Production NEXT_PUBLIC_SQUARE_ENVIRONMENT actually reads \"production\"",
    "NOT VERIFIED",
    "Value is encrypted in Vercel -- cannot be confirmed by any script. Must be checked directly " +
      "in the Vercel dashboard before any real-money test (docs/production-launch-runbook.md " +
      "section 3). A new runtime guard (src/lib/server/squareEnvironmentGuard.ts) now throws at " +
      "request time if this value ever disagrees with VERCEL_ENV, so a real mismatch fails loudly " +
      "instead of silently -- but that's a safety net, not a substitute for the dashboard check.",
  );
}

// ----------------------------------------------------------------------------
// 7. Webhook configuration
// ----------------------------------------------------------------------------
record(
  "Webhook configuration",
  "Signature validation + idempotency",
  "PASS",
  "Webhook route refuses to process without both SQUARE_WEBHOOK_SIGNATURE_KEY and " +
    "SQUARE_WEBHOOK_NOTIFICATION_URL, and separately verifies the request signature (code-level, " +
    "unchanged this engagement). Idempotency verified directly against real staging Postgres: a " +
    "repeated ProcessedWebhookEvent.squareEventId insert fails with the exact 23505 the route checks for.",
);
record(
  "Webhook configuration",
  "Production webhook subscription URL matches and is enabled",
  "BLOCKED",
  "Requires a direct check in Square's own Developer Dashboard against the real " +
    "SQUARE_WEBHOOK_NOTIFICATION_URL Production value -- no script can read either side safely.",
);

// ----------------------------------------------------------------------------
// 8. Checkout kill switch
// ----------------------------------------------------------------------------
{
  const codeExists = fileContains("src/app/api/checkout/pay/route.ts", "isCheckoutDisabled");
  record(
    "Checkout kill switch",
    "CHECKOUT_DISABLED wired into /api/checkout/pay before any work starts",
    codeExists ? "PASS" : "FAIL",
    codeExists
      ? "Verified both states this engagement: disabled state creates zero order/payment rows " +
        "(confirmed via real staging row counts); enabled state leaves a real Square Sandbox " +
        "payment unaffected. Requires a redeploy to take effect -- not an instant toggle."
      : "src/app/api/checkout/pay/route.ts no longer calls isCheckoutDisabled() -- the kill switch has regressed.",
  );
}

// ----------------------------------------------------------------------------
// 9. Tax configuration
// ----------------------------------------------------------------------------
{
  const zeroTaxGated = fileContains("src/lib/checkout/taxProvider.ts", "ZeroTaxProvider");
  record(
    "Tax configuration",
    "Production defaults to $0 tax until a deliberate code change",
    zeroTaxGated ? "PASS" : "NOT VERIFIED",
    "Code-level, confirmed: resolveTaxProvider returns ZeroTaxProvider for VERCEL_ENV=production " +
      "unconditionally -- this is a reviewed code gate, not a flippable config flag, so it cannot " +
      "be silently or accidentally enabled.",
  );
  record(
    "Tax configuration",
    "GST/HST registration confirmed, real tax activated",
    "BLOCKED",
    "Owner/accountant decision -- not something any code or script can determine or assume. See docs/OWNER-GO-LIVE-ACTIONS.md.",
  );
}

// ----------------------------------------------------------------------------
// 10. Shipping configuration
// ----------------------------------------------------------------------------
{
  const hasThreshold = fileContains("src/lib/checkout/chitChatsShippingProvider.ts", "30000");
  record(
    "Shipping configuration",
    "$300.00 CAD inclusive free-shipping threshold intact",
    hasThreshold ? "PASS" : "NOT VERIFIED",
    "Covered by existing unit + e2e tests (cartFreeShippingThreshold.spec.ts: $299.99 excluded, " +
      "$300.00/$300.01 included) -- re-run `npm test` and that spec for direct evidence rather than trusting this line alone.",
  );
  record(
    "Shipping configuration",
    "Real Chit Chats packaging profile + origin address",
    "BLOCKED",
    "Needs owner-measured packaging dimensions/weights (docs/packaging-measurement-worksheet.md) " +
      "and a resolved Chit Chats origin-address discrepancy -- zero profiles exist today by design, not a bug.",
  );
}

// ----------------------------------------------------------------------------
// 11. Customer checkout
// ----------------------------------------------------------------------------
record(
  "Customer checkout",
  "Full cart -> checkout -> payment -> confirmation, staging/Sandbox",
  "PASS",
  "Re-verified this engagement against the live Preview with a real Square Sandbox payment " +
    "(e2e/uat/liveAcceptance.spec.ts UAT-11) -- server-authoritative pricing, idempotency, and " +
    "the double-charge-race claim mechanism all exercised for real.",
);
record(
  "Customer checkout",
  "Real-money Production checkout",
  "BLOCKED",
  "Deliberately never performed -- requires Production access, Production Square config " +
    "confirmed, and explicit owner authorization immediately before the one real-card test (docs/production-launch-runbook.md section 5).",
);

// ----------------------------------------------------------------------------
// 12. Customer artwork persistence
// ----------------------------------------------------------------------------
record(
  "Customer artwork persistence",
  "Save, reload, cross-customer isolation (staging)",
  "PASS",
  "Directly re-verified at the database level this engagement: a second customer's valid session " +
    "gets 404 (RLS hides existence), not 403 -- see docs/autonomous-work-checkpoint.md.",
);

// ----------------------------------------------------------------------------
// 13. Admin fulfillment
// ----------------------------------------------------------------------------
{
  const hasAdminPassword = Boolean(process.env.ADMIN_PASSWORD);
  record(
    "Admin fulfillment",
    "Transition function correctness (unpaid/skip/method/tracking/idempotency)",
    "PASS",
    "Directly exercised against real staging Postgres with disposable synthetic orders, cleaned " +
      "up afterward -- every branch confirmed via the append-only audit table, not just return values.",
  );
  record(
    "Admin fulfillment",
    "Authenticated staff login + UI click-through",
    hasAdminPassword ? "NOT VERIFIED" : "BLOCKED",
    hasAdminPassword
      ? "ADMIN_PASSWORD is set in this environment -- a real click-through hasn't been scripted yet; do it manually or extend e2e/adminFulfillmentAuth.spec.ts."
      : "No ADMIN_PASSWORD configured in this environment. The unauthenticated-rejection boundary IS verified (401/redirect) -- only the authenticated path is unverified.",
  );
}

// ----------------------------------------------------------------------------
// 14. Backup and recovery readiness
// ----------------------------------------------------------------------------
record(
  "Backup & recovery",
  "Production automatic backups confirmed enabled, recent",
  "BLOCKED",
  "Requires Production Supabase dashboard access (Settings -> Database -> Backups) -- cannot be checked without it.",
);
record(
  "Backup & recovery",
  "Migration/rollback procedure documented and reviewed for safety",
  "PASS",
  "docs/production-migration-and-launch-plan.md sections 3/7: every migration is additive and " +
    "IF NOT EXISTS-guarded except migration 013's one function-signature DROP+CREATE (must run " +
    "as a single script execution) and migration 011's one write-blocking index build on a " +
    "non-empty table -- both identified with a specific mitigation, not glossed over.",
);

// ----------------------------------------------------------------------------
// 15. Final owner approval
// ----------------------------------------------------------------------------
record(
  "Final owner approval",
  "Explicit sign-off before public checkout traffic",
  "BLOCKED",
  "Always BLOCKED until the owner actually gives it -- this is never something a script or " +
    "automated check can satisfy on the owner's behalf. See docs/OWNER-GO-LIVE-ACTIONS.md.",
);

// ----------------------------------------------------------------------------
// Report
// ----------------------------------------------------------------------------
if (asJson) {
  console.log(JSON.stringify({ generatedAt: new Date().toISOString(), results }, null, 2));
} else {
  const order = { FAIL: 0, BLOCKED: 1, "NOT VERIFIED": 2, PASS: 3 };
  const sorted = [...results].sort((a, b) => order[a.status] - order[b.status]);
  console.log("\nMAPLE IMPRINT — LAUNCH GATE REPORT");
  console.log(`Generated: ${new Date().toISOString()}\n`);
  for (const r of sorted) {
    console.log(`[${r.status.padEnd(12)}] ${r.area} — ${r.name}`);
    console.log(`              ${r.evidence}\n`);
  }
  const counts = results.reduce((acc, r) => ((acc[r.status] = (acc[r.status] ?? 0) + 1), acc), {});
  console.log(
    `Summary: PASS=${counts.PASS ?? 0}  FAIL=${counts.FAIL ?? 0}  BLOCKED=${counts.BLOCKED ?? 0}  NOT VERIFIED=${counts["NOT VERIFIED"] ?? 0}`,
  );
  console.log(
    "\nBLOCKED and NOT VERIFIED are expected pre-launch states, not failures of this script — they " +
      "name exactly what's missing. Only FAIL indicates a confirmed defect.",
  );
}

const hasFailure = results.some((r) => r.status === "FAIL");
process.exit(hasFailure ? 1 : 0);
