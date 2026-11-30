# Owner final launch checklist

Written at `checkout-square-payments` HEAD `3b988e4`+ (see git log for the exact commit this
version shipped with). This is the single, concise action list for resuming the Production launch
— for full technical detail behind any item, see `docs/production-migration-and-launch-plan.md`
(migrations), `docs/production-launch-runbook.md` (env vars, Square, bucket cutover, real-payment
test, GO/NO-GO), and `docs/private-bucket-cutover.md` (artwork storage detail). Nothing here
repeats what those already cover in depth — this is the index, not the manual.

**Nothing in this document has been executed.** No Production setting, credential, or data has
been touched to produce it.

---

## Tasks you must personally complete

These require information, access, or authority only you have — no amount of autonomous work can
resolve them.

1. **Grant Production Supabase access.** Invite the Supabase account Claude's connector is
   authenticated as (check claude.ai → Settings → Connectors → Supabase for the email) to the
   `maple-imprint-catalogue` organization, minimum role needed to read schema/run SQL. Full steps:
   `docs/production-migration-and-launch-plan.md` §9. Verify in a **new conversation** (not a
   retry in an existing one) that both Supabase projects are visible.
2. **Confirm GST/HST (and QST, if selling to Quebec) registration** with your accountant. The 13%
   Ontario HST rate is already correctly coded (`CanadianSalesTaxProvider`) — this is purely the
   registration/authorization question. Production stays at $0 tax until you confirm this.
3. **Confirm the shipping-origin address** on file in the Chit Chats dashboard (Settings → Returns)
   matches your actual shipping location — no API exposes this for code to check.
4. **Provide real measured packaging dimensions/weights** for at least one product
   (`docs/packaging-measurement-worksheet.md`) — no real Chit Chats rate can be quoted for any
   product until at least one profile exists.
5. **Confirm Square Production configuration**: in the Vercel dashboard, confirm
   `NEXT_PUBLIC_SQUARE_ENVIRONMENT` for Production actually reads `production` (its value is
   encrypted — no automated check can read it); in Square's own dashboard, confirm the webhook
   subscription URL matches `SQUARE_WEBHOOK_NOTIFICATION_URL` and is enabled.
6. **Authorize and personally perform the one real-card payment + refund test**, after items 1-5
   and the migration/env work below are done. This is the one step that touches real money — it
   needs your deliberate, in-the-moment approval, not a standing authorization.
7. **Give final sign-off** before public checkout traffic is enabled.

## Tasks Claude can complete after you return (once the above unblocks them)

In this order — each depends on the one before it:

1. **Read-only Production schema verification** — run `scripts/production-readiness-checks.sql`
   (paste into the Supabase SQL editor) against the real Production project, now that access
   exists (task 1 above). Confirms what's actually applied before touching anything.
2. **Apply approved migrations 001–016 in order** — `docs/production-migration-and-launch-plan.md`
   §1 has the full sequence and the one execution-method requirement (migration 013 must run as a
   single script execution, not split across multiple runs).
3. **Re-run the verification script** to confirm the expected end state (table/column/function
   presence, grants, RLS posture).
4. **Set Production's missing environment variables** (`NEXT_PUBLIC_SUPABASE_URL`,
   `NEXT_PUBLIC_SUPABASE_ANON_KEY`) in Vercel, pointed at the now-confirmed Production project.
5. **Execute the artwork-storage privacy cutover** — flip `design-uploads` to private in the
   Production dashboard, smoke-test immediately (`docs/private-bucket-cutover.md` cutover sequence).
6. **Final launch verification** — run the GO/NO-GO checklist in
   `docs/production-launch-runbook.md` §8, then the real-card payment test (your task 6 above,
   performed together).

## Preparation already completed, waiting for you

- `scripts/production-readiness-checks.sql` — read-only schema/grants/RLS/bucket inspection,
  validated against staging this round (every query confirmed working on real Postgres).
- `scripts/check-env-vars.mjs` — presence-only check (never prints a value) for every required/
  optional environment variable, run with `node --env-file=.env.local scripts/check-env-vars.mjs`.
- `scripts/check-integrations-readonly.mjs` — read-only Square (locations + webhook subscriptions)
  and Supabase (table reachability + bucket status) checks. Never creates, modifies, or deletes
  anything, and never prints any credential value, even partially.
- `docs/production-migration-and-launch-plan.md` — the full migration sequence, dependency
  analysis, and safety findings (013's execution-method requirement, 011's index-build caveat).
- Migration 016 (the checkout double-charge race fix) is confirmed installed and working on
  staging — live-verified against real Square sandbox and real concurrent Postgres calls this
  engagement. Nothing further needed there before Production migration.

## Current known-good state (no action needed, listed for your confidence)

- 418/418 unit tests passing, clean TypeScript, clean ESLint, successful production build.
- Vercel Preview deployment confirmed `READY`, `target: null` (Preview, never Production).
- A fresh, targeted defect sweep across Product Studio mobile/accessibility, customer accounts/
  order tracking, catalog pricing edge cases, and staff administration found **no new concrete
  defects** — this codebase has already been thoroughly hardened across many prior rounds. Two
  minor, non-exploitable observations were noted (a non-modal mobile nav panel without an Escape
  handler; a documented, not-yet-needed Cron auth exemption) — neither blocks launch.
