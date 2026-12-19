# Environment variable matrix

Every variable this app reads, across every environment it runs in. No secret values appear
below — only names, purpose, scope, and how to validate each one safely. For Supabase's three
variables specifically, `docs/environment-configuration.md` has more detail (fail-closed
behavior, which client reads which). For the full present/missing-by-key-name audit of
Production's actual Vercel configuration, see `docs/production-launch-runbook.md` section 3 and
`docs/production-migration-and-launch-plan.md` section 6 — both were live-checked (key names only,
no values decrypted) against the real Vercel project.

**Environments, left to right below:** Local dev (`.env.local`, gitignored), Vercel Preview
(`checkout-square-payments` branch), Vercel Production (`main`, not yet deployed to). Supabase
Staging/Production and Square Sandbox/Production are the external services those Vercel
environments point at — listed per-variable, not as separate columns, since which Supabase/Square
project is "staging" vs "Production" is entirely determined by which values these same Vercel
variables hold.

## Supabase

| Variable | Purpose | Local | Preview | Production | Safe validation |
|---|---|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Which Supabase project | staging | staging | **missing** — owner action needed | `node scripts/check-env-vars.mjs` (presence only); never log the value |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public/anon key, RLS-governed | staging | staging | **missing** — owner action needed | same |
| `SUPABASE_SERVICE_ROLE_KEY` | Bypasses RLS — a real secret | unset (admin routes fail closed) | staging | present (key confirmed, value unverified) | presence only, never decrypt/print |

## Square

| Variable | Purpose | Local | Preview | Production | Safe validation |
|---|---|---|---|---|---|
| `NEXT_PUBLIC_SQUARE_ENVIRONMENT` | `"sandbox"` or `"production"` | sandbox (or unset) | sandbox | present, **value not independently confirmed** (encrypted) | Must be checked directly in the Vercel dashboard; `squareEnvironmentGuard.ts` now throws at request time if this ever disagrees with `VERCEL_ENV` |
| `NEXT_PUBLIC_SQUARE_APPLICATION_ID` | Web Payments SDK | sandbox app id | sandbox | present | `node scripts/check-integrations-readonly.mjs` confirms the token authenticates and the location matches |
| `NEXT_PUBLIC_SQUARE_LOCATION_ID` | Which Square location | sandbox location | sandbox | present | same |
| `SQUARE_ACCESS_TOKEN` | Server-side API calls — secret | sandbox token or unset | sandbox | present | presence + live-authenticates check only, never print |
| `SQUARE_WEBHOOK_SIGNATURE_KEY` | Verifies webhook signatures — secret | usually unset locally | sandbox | present | webhook route refuses to process without it; never print |
| `SQUARE_WEBHOOK_NOTIFICATION_URL` | Must match Square's dashboard subscription exactly | n/a | Preview URL | present, **URL match not independently confirmed** | Direct check in Square's own Developer Dashboard |

## Chit Chats (shipping — correctly Preview-only today)

| Variable | Purpose | Local | Preview | Production | Safe validation |
|---|---|---|---|---|---|
| `CHIT_CHATS_ENVIRONMENT` | Must be `"production"` (Chit Chats' own staging host is confirmed unreachable) | set | set | **correctly absent** | `node scripts/chit-chats-staging-check.mjs` |
| `CHIT_CHATS_API_ACCESS_TOKEN` | Secret | set | set | **correctly absent** | presence only |
| `CHIT_CHATS_CLIENT_ID` | Scopes every API path | set | set | **correctly absent** | presence only |
| `CHIT_CHATS_TEST_*` (recipient/address/weight/size) | Manual test-shipment inputs, never defaulted | owner-supplied when testing | n/a | n/a | Required by `scripts/chit-chats-*-check.mjs`; scripts refuse to run without them |
| `CHIT_CHATS_PRODUCTION_TEST_APPROVED` | Exact-phrase gate before any script purchases real postage | unset unless deliberately testing | n/a | n/a | Must match the literal phrase the script checks for |

Production stays off Chit Chats entirely until a deliberate, separate code change moves it off
`FreeShippingProvider` (`src/lib/checkout/shippingProvider.ts`) — adding these variables to
Production ahead of that change would do nothing and only risks confusion.

## Admin / staff

| Variable | Purpose | Local | Preview | Production | Safe validation |
|---|---|---|---|---|---|
| `ADMIN_PASSWORD` | Shared staff login password | **unset in this dev environment** | set | present | presence only, never print; see `docs/owner-final-launch-checklist.md` for the authenticated-click-through gap this causes |
| `ADMIN_SESSION_SECRET` | HMAC-signs the staff session cookie | unset | set | present | presence only |

## Email / notifications

| Variable | Purpose | Local | Preview | Production | Safe validation |
|---|---|---|---|---|---|
| `RESEND_API_KEY` | Transactional email — secret | optional | set | present | presence only |
| `RESEND_FROM_EMAIL` | Must be a Resend-verified sending domain | optional | set | present | Confirm domain verification in the Resend dashboard, separately for Production use |
| `OWNER_NOTIFICATION_EMAIL` | New-order/lead staff alerts | unset | unset | unset | Not launch-blocking — app functions without it, simply no alert email until set |
| `N8N_ORDER_CONFIRMATION_WEBHOOK_URL` | Paid-order → Drive/Sheets handoff | optional | set | **not confirmed present** | Decide with the n8n workflow owner whether Production orders need this before launch |
| `RESEND_TEST_RECIPIENT_ALLOWLIST` | Comma-separated approved-recipient gate for non-Production sends (`emailRecipientGuard.ts`) | n/a (no `VERCEL_ENV`, gate doesn't apply) | **must be set before any real send** — unset blocks every recipient | not read (gate only applies outside Production) | `emailRecipientGuard.test.ts`; never defaulted/invented, same convention as `CHIT_CHATS_TEST_*` |

## Incident response

| Variable | Purpose | Local | Preview | Production | Safe validation |
|---|---|---|---|---|---|
| `CHECKOUT_DISABLED` | Kill switch — any case/whitespace variant of `"true"` disables `/api/checkout/pay` | unset | unset | unset | `src/lib/checkout/checkoutKillSwitch.test.ts`; requires a redeploy either direction, not instant |

## Other integrations (all optional — app degrades gracefully if unset)

| Variable | Purpose |
|---|---|
| `PHOTOROOM_API_KEY` | Studio's "Remove Background" — shows a friendly "not available yet" message if unset |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` / `GOOGLE_PRIVATE_KEY` / `GOOGLE_SHEET_ID` / `GOOGLE_DRIVE_FOLDER_ID` | Lead-log Sheet + Drive file uploads |
| `TELEGRAM_BOT_TOKEN` / `TELEGRAM_CHAT_ID` | Optional owner lead alerts |

## Preventing a silent Production/Sandbox or Production/staging mix-up

Two independent, code-level guards exist specifically so a misconfigured variable fails loudly
instead of silently serving the wrong environment:

1. **Supabase**: `src/lib/server/supabaseEnv.ts`'s `requireEnv()` throws immediately, naming the
   missing variable, if either Supabase variable is absent — there is no hardcoded fallback
   project for either client to silently default to.
2. **Square**: `src/lib/server/squareEnvironmentGuard.ts` (added this engagement) cross-checks
   Vercel's own `VERCEL_ENV` against `NEXT_PUBLIC_SQUARE_ENVIRONMENT` and throws if they disagree
   — this is the one variable in the table above that's a manually-typed string rather than a
   full connection string, so it was the one place a human typo could previously go undetected
   until either a real customer's payment silently did nothing, or test traffic charged a real
   card. Both directions are now covered, with focused unit tests
   (`squareEnvironmentGuard.test.ts`).

3. **Email**: `src/lib/automation/email/emailRecipientGuard.ts`'s `isRecipientApprovedForEnvironment()`
   is called from `sendEmail()` before every real Resend API call — outside Production, any
   recipient not on `RESEND_TEST_RECIPIENT_ALLOWLIST` is blocked (logged, not thrown — consistent
   with `sendEmail()` never throwing). This was a real, previously-unguarded gap: every call site
   (`notify.ts`, `fulfillOrder.ts`, `fulfillmentNotificationRetrySweep.ts`, the admin fulfillment
   route) sends to a customer- or staff-entered address with no environment check, and Preview now
   has real Resend credentials configured — without this gate, submitting the live quote/contact
   form on the Preview deployment with any email address would send that address a real email.

Nothing analogous was found missing for Chit Chats or admin auth — both already fail closed
(missing token → script refuses; missing password → login always rejects) with no fallback value
to silently mix up in the first place.
