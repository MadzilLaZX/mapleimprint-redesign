# Owner final launch checklist

**If you want the short version, read `docs/OWNER-GO-LIVE-ACTIONS.md` instead** — it covers the
same ground in plain language, sequentially, with no jargon. This document is the fuller
technical breakdown behind it.

**RELEASE CANDIDATE FROZEN at HEAD `6d359ae`** — four full rounds of independent testing found
zero unresolved application defects. No further independent development is planned; everything
below is now the real, complete remaining work, and all of it requires you. See
`docs/autonomous-work-checkpoint.md`'s "Release candidate freeze" section for the evidence.

This is the single, concise handoff for resuming the Production launch —
detailed technical procedures live in `docs/production-migration-and-launch-plan.md` (migrations),
`docs/production-launch-runbook.md` (env vars, Square, bucket cutover, real-payment test, full
GO/NO-GO checklist), `docs/private-bucket-cutover.md` (artwork storage detail), and
`docs/autonomous-work-checkpoint.md` (what was verified in the most recent autonomous session,
and with what kind of evidence). This document is the index, not the manual — nothing below
repeats what those already cover in depth.

**Nothing in this document has been executed.** No Production setting, credential, or data has
been touched to produce it.

---

## A. Fully completed work

Verified and ready — no further action needed before launch.

- **Checkout double-charge protection**: migration 016's atomic Square-Order-creation claim is
  installed on staging, wired into `/api/checkout/pay/route.ts`, and live-verified against real
  Square sandbox + genuine concurrent Postgres calls (exactly one winner of four simultaneous
  claim attempts). Regression-covered in `checkoutAttemptState.test.ts`.
- **$300.00 free-shipping threshold**: confirmed inclusive (`>=`, not `>`) at exactly $300.00,
  consistent across cart preview, checkout quote, and payment. Tested at $299.99/$300.00/$300.01
  in unit tests and live on Preview.
- **Manual shipping-quote fallback**: confirmed live on Preview — an unprofiled product with a
  real delivery address correctly falls back to "Request a Shipping Quote" with an honest "we
  never guess a shipping price" message, never a fabricated rate.
- **Checkout order-summary sidebar bug** (found and fixed this engagement): no longer gets stuck
  showing an animated "Calculating…" skeleton forever after a failed shipping quote — now shows a
  clear, static message matching the main panel's error.
- **Order-fulfillment-status feature** (migrations 014/015, admin UI): audited this engagement —
  RLS deny-all on both new tables, grants correctly scoped to `service_role` only, atomic
  `FOR UPDATE` transitions, `PAID` precondition enforced, no bypass of the DB function found.
- **Artwork storage (private-bucket readiness)**: code-level audit complete, no code changes
  needed — staging has been running on a fully private bucket since creation, with Preview
  exercising the real signed-URL path the whole time. See `docs/private-bucket-cutover.md`.
- **Drinkware 2D/3D customization**: verified this round — `PreviewMode.tsx` defaults to an
  honest 2D "Placement Preview" view (visibly labeled, with an "Approximate — confirmed before
  production" disclaimer) with an optional 3D toggle for every drinkware vessel. Matches the
  "generic illustration, never claimed as dimensionally accurate" requirement already.
- **Storefront page sweep** (this round, newly run): 35 representative pages across every major
  nav section (shop, categories, products, policies, resources, solutions, cart, checkout,
  account) all returned HTTP 200 with zero broken links, zero visible application errors, and
  zero genuine console errors (one benign React dev-mode CSP/`eval()` warning, which React's own
  message confirms never fires in production).
- **Security**: a fresh, targeted sweep this engagement across Studio mobile/accessibility,
  customer account/order-tracking authorization, catalog pricing edge cases, and staff admin
  routes found no new concrete defects — this codebase has been thoroughly hardened across many
  prior rounds (admin session HMAC-signed with timing-safe comparison, RLS deny-all on every
  payment/order table, signed URLs used everywhere artwork is served, `/track` input sanitized
  against wildcard injection).
- **Production readiness tooling** (this round): `scripts/production-readiness-checks.sql`
  (validated against real staging Postgres — every query confirmed working, not just written),
  `scripts/check-env-vars.mjs`, `scripts/check-integrations-readonly.mjs` — all read-only, never
  expose a credential value.
- 421/421 unit tests, clean TypeScript, clean ESLint, successful production build, Vercel Preview
  confirmed `READY` (`target: null`, never Production) — current as of this round.
- **Checkout kill-switch** (`CHECKOUT_DISABLED` env var, `src/lib/checkout/checkoutKillSwitch.ts`):
  added and directly verified both states this round — disabled state creates zero order/payment
  rows and blocks before any Square call; enabled state leaves a real Square Sandbox payment
  unaffected. Requires a redeploy to take effect, not an instant toggle. See
  `docs/final-production-launch-package.md`'s rollback plan.
- **Full customer-journey re-verification against the live Preview** (this round): the entire
  UAT suite (browsing, apparel Studio → real design persistence, drinkware entry point, quote
  submission + duplicate-protection + validation, admin-redirect, network-failure handling, full
  cart→checkout→real Square Sandbox payment→order creation, saved designs) re-run fresh — 13/13
  passed, 1 expected skip (documented pre-existing limitation, not a regression). Plus 16/16
  local Playwright specs (admin auth, quote drafts, order tracking, saved designs).
- **Catalogue structural integrity** (this round, new tool: `scripts/check-catalog-coverage.mjs`):
  all 1769 real products checked for broken routes, duplicate slugs, pricing-function exceptions,
  and orphaned variant colours — zero errors. 73 "no image" warnings remain (a known, already
  gracefully-handled supplier-asset gap, not a defect).
- **Duplicate Square webhook delivery**: the real unique-constraint-based idempotency mechanism
  (`ProcessedWebhookEvent_squareEventId_key`) was directly verified against real staging
  Postgres this round — a repeated insert of the same event id correctly fails with the exact
  error code the webhook route checks for.
- **Full product-family sweep, completed**: headwear, bags, drinkware, printed marketing
  materials (business cards + flyers), promotional products (keychains), and packaging all
  confirmed working — real pricing, real Studio entry points, correct cart/quote routing per
  product. Real staging artwork persistence and cross-customer isolation verified directly
  against the database (a different customer's valid session gets a 404, not a 403 — RLS hides
  existence rather than merely blocking access). One confirmed, zero-risk dead code path found
  and left alone (`BannerConfigurator` — unreachable, zero products use it).

## B. Remaining technical work

Genuinely unfinished implementation or testing — not owner-dependent, but not yet done either.

- **Admin fulfillment transitions (authenticated HTTP click-through only)**: unauthenticated
  rejection is verified, and the real authority behind every transition —
  `transition_order_fulfillment_status()` — is now REAL-DB-DIRECT verified against staging for
  every branch (unpaid rejection, illegal skips, wrong fulfillment method, missing tracking
  number, idempotency, both full state chains). Only the thin HTTP/session wrapper (staff login +
  button click) remains unexercised, because no `ADMIN_PASSWORD` is configured in this development
  environment. Very low risk now — worth a real click-through whenever credentials are available
  locally, but not blocking.
- **Local Docker-based integration tests** (`privateStorageIntegration.test.ts`,
  `chitChatsQuoteStore.integration.test.ts`'s local-stack path) remain unrun — Docker isn't
  installed in this development environment. Low priority: the equivalent behavior is already
  verified against real staging Supabase via Preview.
- **Vercel Cron wiring** for `scripts`-adjacent `/api/admin/chit-chats-quotes/cleanup` — the route
  exists and is correctly admin-gated, but needs a `CRON_SECRET` auth exemption in `src/proxy.ts`
  before a cron schedule could call it. Deliberately not added yet: Vercel Crons only fire against
  Production, so wiring this now would plant a dormant Production-activating config rather than a
  Preview-safe change. Revisit at Production-activation time, not before.
- **Real Chit Chats rate pipeline**: untestable until at least one real packaging profile exists
  (owner-dependent, see C below) — this is expected, not a code gap.

## C. Owner-dependent tasks

Require your information, access, or authority — no amount of autonomous work resolves these.

1. **Grant Production Supabase access.** Invite the Supabase account Claude's connector is
   authenticated as (check claude.ai → Settings → Connectors → Supabase for the email) to the
   `maple-imprint-catalogue` organization, minimum role needed to read schema/run SQL. Full steps:
   `docs/production-migration-and-launch-plan.md` §9. Verify in a **new conversation** (not a
   retry in an existing one) that both Supabase projects become visible.
2. **Confirm GST/HST (and QST, if selling to Quebec) registration** with your accountant. The 13%
   Ontario HST rate is already correctly coded — this is purely the registration/authorization
   question. Production stays at $0 tax until you confirm this.
3. **Confirm the shipping-origin address** on file in the Chit Chats dashboard (Settings →
   Returns) matches your actual shipping location — no API exposes this for code to check.
4. **Provide real measured packaging dimensions/weights** for at least one product
   (`docs/packaging-measurement-worksheet.md`) — no real Chit Chats rate can be quoted for any
   product until at least one profile exists.
5. **Confirm Square Production configuration**: in the Vercel dashboard, confirm
   `NEXT_PUBLIC_SQUARE_ENVIRONMENT` for Production actually reads `production` (its value is
   encrypted — no automated check can read it); in Square's own dashboard, confirm the webhook
   subscription URL matches `SQUARE_WEBHOOK_NOTIFICATION_URL` and is enabled.
6. **Authorize and personally perform the one real-card payment + refund test** (D step 6 below).
7. **Give final sign-off** before public checkout traffic is enabled.

## D. Production activation sequence

Exact order, once C.1 unblocks it. Each step depends on the one before it.

1. **Read-only Production schema verification** — run `scripts/production-readiness-checks.sql`
   in the Supabase SQL editor against the real Production project. Confirms what's actually
   applied before touching anything.
2. **Apply approved migrations 001–016 in order** — `docs/production-migration-and-launch-plan.md`
   §1. One execution-method requirement: migration 013 must run as a single script execution, not
   split across multiple runs (it drops and recreates a payment-critical function).
3. **Re-run the verification script** to confirm the expected end state.
4. **Set Production's missing environment variables** (`NEXT_PUBLIC_SUPABASE_URL`,
   `NEXT_PUBLIC_SUPABASE_ANON_KEY`) in Vercel, pointed at the now-confirmed Production project.
5. **Execute the artwork-storage privacy cutover** — flip `design-uploads` to private in the
   Production dashboard, smoke-test immediately (`docs/private-bucket-cutover.md`).
6. **Perform the real-card payment + refund test** (C.6), together.
7. **Run the full GO/NO-GO checklist** in `docs/production-launch-runbook.md` §8.
8. **Deploy `checkout-square-payments` to Production** (merge/promote, per your normal process —
   this is the one step this entire engagement has deliberately never performed).

## E. Final launch acceptance — what must be true before going live

- [ ] Production schema matches the verification script's expected output (step D.1/D.3).
- [ ] `NEXT_PUBLIC_SUPABASE_URL`/`NEXT_PUBLIC_SUPABASE_ANON_KEY` set for Production, confirmed via
      a real homepage/product-page load with no "X is not set" error in Vercel logs.
- [ ] `design-uploads` bucket private, smoke-tested (upload → reload → remove-background → quote
      submission → admin view → ZIP download all still work).
- [ ] Square Production: environment confirmed `production`, webhook subscription confirmed
      matching and enabled.
- [ ] Tax posture is a deliberate choice (real HST confirmed registered, or knowingly $0 for now).
- [ ] Shipping posture is a deliberate choice (real Chit Chats rate active with a real packaging
      profile, or knowingly free/flat for now).
- [ ] One real, refunded Canadian-card payment completed and verified — amount matches exactly,
      confirmation page/email correct, webhook fired and recorded, artwork retrievable from the
      now-private bucket.
- [ ] `OWNER_NOTIFICATION_EMAIL` decision made (a real address, or knowingly left unset).
- [ ] Your explicit, final sign-off given.

**All boxes checked → ready to announce launch.** Any unchecked box is a known, named gap — you
decide if it's acceptable to launch with that gap open or whether it blocks you specifically.
