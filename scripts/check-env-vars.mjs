#!/usr/bin/env node
// Presence-only environment-variable readiness check -- NEVER prints a value, only whether each
// variable is set/empty/missing in whatever environment this is run under. Safe to run anywhere
// (local .env.local, or paste the output pattern into a CI step) -- this performs zero network
// calls and touches no external system.
//
// Usage:
//   node --env-file=.env.local scripts/check-env-vars.mjs
//   (or just `node scripts/check-env-vars.mjs` to check whatever's already in the shell's env)

function presence(name) {
  const value = process.env[name];
  if (value === undefined) return "MISSING";
  if (value.trim() === "") return "EMPTY";
  return "SET";
}

function report(title, vars) {
  console.log(`\n--- ${title} ---`);
  let anyRequiredMissing = false;
  for (const { name, required } of vars) {
    const status = presence(name);
    const problem = required && status !== "SET";
    if (problem) anyRequiredMissing = true;
    const marker = status === "SET" ? "OK   " : problem ? "FAIL " : "--   ";
    console.log(`  ${marker}${name.padEnd(40)} ${status}${required ? "" : " (optional)"}`);
  }
  return anyRequiredMissing;
}

// Each report() call has the side effect of printing its section -- every section must run
// unconditionally, so results are collected into an array and combined only at the end (an
// earlier `||=`/`|` approach either short-circuited later calls or relied on confusing bitwise
// semantics; this way each call is unconditional and the combination step is a separate, obvious
// final line).
const sectionFailures = [];

sectionFailures.push(
  report("Supabase (checkout, Studio, admin, quotes)", [
    { name: "NEXT_PUBLIC_SUPABASE_URL", required: true },
    { name: "NEXT_PUBLIC_SUPABASE_ANON_KEY", required: true },
    { name: "SUPABASE_SERVICE_ROLE_KEY", required: true },
  ]),
);

sectionFailures.push(
  report("Square payments", [
    { name: "SQUARE_ACCESS_TOKEN", required: true },
    { name: "NEXT_PUBLIC_SQUARE_APPLICATION_ID", required: true },
    { name: "NEXT_PUBLIC_SQUARE_LOCATION_ID", required: true },
    { name: "NEXT_PUBLIC_SQUARE_ENVIRONMENT", required: true },
    { name: "SQUARE_WEBHOOK_SIGNATURE_KEY", required: true },
    { name: "SQUARE_WEBHOOK_NOTIFICATION_URL", required: true },
  ]),
);

sectionFailures.push(
  report("Admin authentication", [
    { name: "ADMIN_PASSWORD", required: true },
    { name: "ADMIN_SESSION_SECRET", required: true },
  ]),
);

report("Chit Chats shipping (only required once Production is deliberately moved off FreeShippingProvider -- see shippingProvider.ts)", [
  { name: "CHIT_CHATS_API_ACCESS_TOKEN", required: false },
  { name: "CHIT_CHATS_CLIENT_ID", required: false },
  { name: "CHIT_CHATS_ENVIRONMENT", required: false },
]);

report("Optional integrations (app degrades gracefully if unset -- see AUTOMATION.md)", [
  { name: "RESEND_API_KEY", required: false },
  { name: "RESEND_FROM_EMAIL", required: false },
  { name: "OWNER_NOTIFICATION_EMAIL", required: false },
  { name: "N8N_ORDER_CONFIRMATION_WEBHOOK_URL", required: false },
  { name: "PHOTOROOM_API_KEY", required: false },
  { name: "GOOGLE_SHEET_ID", required: false },
  { name: "GOOGLE_DRIVE_FOLDER_ID", required: false },
  { name: "GOOGLE_OAUTH_CLIENT_ID", required: false },
  { name: "GOOGLE_OAUTH_CLIENT_SECRET", required: false },
  { name: "GOOGLE_OAUTH_REFRESH_TOKEN", required: false },
  { name: "TELEGRAM_BOT_TOKEN", required: false },
  { name: "TELEGRAM_CHAT_ID", required: false },
]);

const anyFailure = sectionFailures.some(Boolean);
console.log(`\n${anyFailure ? "FAIL" : "PASS"}: ${anyFailure ? "one or more required variables are missing/empty for this environment." : "every required variable is set for this environment."}`);
console.log("Note: this only confirms a variable is SET -- it cannot confirm the value is correct (e.g. a valid Square token) without a real network call. See check-integrations-readonly.mjs for that.");
process.exit(anyFailure ? 1 : 0);
