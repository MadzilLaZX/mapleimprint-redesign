# Final Production launch package

**Status: RELEASE CANDIDATE FROZEN.** This is the single top-level entry point for launching
Maple Imprint to Production. It is an index with a short summary of each area — it does not repeat
the detailed procedures that already exist in the documents it links to.

**Nothing in this document, or any document it links to, has been executed against Production.**
No Production setting, credential, or data has been touched to produce this package.

**`docs/technical-release-certificate.md` is the single authoritative evidence table** — every
release gate (tests, security, accessibility, payment integrity, Studio persistence) with its
exact evidence source, tested commit, and honest PASS/FAIL/BLOCKED/NOT VERIFIED/NOT APPLICABLE
status. Read that first for "is X actually verified," not this document's prose summaries.

Run `node --env-file=.env.local scripts/launch-gate.mjs` for a live PASS/FAIL/BLOCKED/NOT VERIFIED
report across every launch area, with evidence cited per line (never converts a BLOCKED item into
PASS just because a doc exists). `docs/environment-variable-matrix.md` is the complete
per-variable, per-environment table. `docs/staff-operating-guide.md` covers what staff can
actually do in `/admin` today. `docs/accessibility-audit-findings.md` has the full real,
tool-backed accessibility audit detail. `docs/shipping-configuration.md` is the consolidated
Chit Chats shipping activation index (credentials, packaging data, label-purchasing permissions,
Production activation sequence, rollback). `docs/OWNER-GO-LIVE-ACTIONS.md` is the short,
jargon-free owner-facing version of everything below.

---

## 1. Exact release commit

- Branch: `checkout-square-payments`
- Current commit: see `git log -1` (this doc is updated per-round; check
  `docs/autonomous-work-checkpoint.md`'s most recent round header for the exact SHA this content
  corresponds to) — built on the frozen release candidate `4d00085`, no application behavior
  regressed since.
- Working tree clean except an unrelated untracked `debug.log` (a local Chromium/Electron log
  file, not part of the application — not committed).

## 2. Verified Preview deployment

- **Not independently confirmed this round** — the Vercel MCP connector disconnected mid-session
  before this round's commit could be checked via the API. A `curl` against the branch's stable
  alias URL returned `200` (the branch is serving something), which is weaker evidence than the
  per-commit `READY` check every prior round performed via the Vercel API — named as a real
  limitation, not glossed over. The next session with Vercel access restored should confirm this
  specifically before assuming it's fine.

## 3. Final test results (re-run this session, not reused from memory)

| Check | Result |
|---|---|
| Unit tests (`npm test`) | **443/443 passing** |
| TypeScript (`npx tsc --noEmit`) | Clean, 0 errors |
| ESLint (`npm run lint`) | 0 errors, 31 pre-existing `no-unused-vars` warnings (unused destructured params in test mocks/stubs — cosmetic, unchanged from prior rounds) |
| Production build (`npm run build`) | Succeeds — all ~1980 product pages + routes compile |
| Live Preview UAT (`e2e/uat/liveAcceptance.spec.ts`) | Not re-run this round (Vercel MCP disconnected before the per-commit Preview check could be confirmed READY; see section 2) — last confirmed 13/13 passed, 1 expected skip, against a prior commit |
| Local Playwright (`e2e/`, Desktop Chrome) | **54/58 passed**, stable pattern across every round's runs. 1 deterministic known pre-existing local-only gap (missing local `SUPABASE_SERVICE_ROLE_KEY`). The other 3 "failures" are intermittent axe color-contrast scan-timing artifacts — confirmed non-deterministic across multiple rounds by observing a *different* set of pages fail each run, consistent with round 10's direct-inspection finding that the underlying colors are actually correct. 4 skipped (Mobile-Chrome-only specs) |
| Admin authorization (live HTTP requests against a real local server) | Every admin route (fulfillment, quote-status, design JSON, order/quote ZIP, Chit Chats cleanup) correctly rejected missing AND forged-signature cookies; case/slash/traversal bypass attempts all failed safely — see `docs/autonomous-work-checkpoint.md` round 11 for the full probe list |
| Accessibility audit (`@axe-core/playwright`, WCAG 2.2 AA) | 6 real, confirmed defects found and fixed across 10 pages; see `docs/accessibility-audit-findings.md` |

No regressions. This confirms the frozen state in `docs/autonomous-work-checkpoint.md` is still
accurate as of today; see that file for the full evidence trail (four rounds of journey,
adversarial, catalog, and artwork-integrity testing against real staging, plus this round's
lockdown verification).

## 4. Known technical limitations (not launch-blocking, documented not hidden)

- **Admin fulfillment transitions (authenticated HTTP click-through only)**: unauthenticated
  rejection is verified, and the underlying `transition_order_fulfillment_status()` Postgres
  function — the real authority for every transition — was directly exercised against real
  staging Postgres this session (REAL-DB-DIRECT, synthetic orders, cleaned up afterward): correctly
  rejects an unpaid order, rejects every illegal state skip, rejects the wrong fulfillment method
  (SHIPPED for pickup, READY_FOR_PICKUP for delivery), rejects SHIPPED without a tracking number,
  is idempotent on a repeated identical call, and correctly completes both the full pickup and
  full delivery chains — confirmed via the append-only audit table, not just the function's return
  value. What's left unverified is only the thin HTTP/session wrapper around it (the admin login +
  button click), which needs a real `ADMIN_PASSWORD` not configured in this environment — low risk,
  since the route's authorization gate was already separately verified (401 without a session) and
  the business logic it calls is now thoroughly proven correct.
- **Local Docker-based integration tests**: still unavailable in this environment (`docker` not
  found). Equivalent behavior already verified against real staging Supabase via Preview.
- **Vercel Cron wiring** for the Chit Chats quote-cleanup route: deliberately not wired yet —
  Vercel Crons only fire against Production, so adding this now would plant a dormant
  Production-activating config ahead of time. Revisit during Production activation (Stage C below).
- **Real Chit Chats rate pipeline**: untestable until at least one real packaging profile exists
  (owner-dependent, item 6.4 below).
- **`BannerConfigurator`**: confirmed dead code (zero live products use `houseProductKind:
  "banner"`). Left in place, matching the established precedent of documenting rather than
  removing unreachable code during this engagement.

## 5. Production migration requirements

Full procedure: `docs/production-migration-and-launch-plan.md`. Summary:

- Apply migrations 001–016, in order, against the real Production Supabase project (never done —
  Production schema is currently unverified/unknown from this side, since no access exists yet).
- Migration 013 must run as a single script execution (it drops and recreates a payment-critical
  function) — do not split it across multiple statements/runs.
- Migration 016 introduces the atomic Square-Order-creation claim that closes the checkout
  double-charge race — functionally re-verified this engagement against real staging Postgres
  (concurrent claim attempts: exactly one winner).
- Pay attention to Postgres's grant behavior on function signature changes: a changed parameter
  list creates a new overload with its own default `PUBLIC` grant — always re-check grants after
  any function-signature migration, not just assume the old grant carried over.
- Run `scripts/production-readiness-checks.sql` before and after migrating, in the Supabase SQL
  editor, to get a concrete before/after diff of actual schema state.

## 6. Required configuration

| Area | What's needed | Owner-dependent? |
|---|---|---|
| Supabase | Production org access granted to the connector account; `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY` set in Vercel Production | Yes — access grant |
| Square | `NEXT_PUBLIC_SQUARE_ENVIRONMENT=production` confirmed in Vercel; webhook subscription URL confirmed matching and enabled in Square's dashboard | Yes — dashboard confirmation |
| Tax | GST/HST (+ QST if selling to Quebec) registration confirmed with accountant; code defaults to $0 tax until flipped | Yes — registration status |
| Shipping | Real packaging dimensions/weights for at least one product; shipping-origin address confirmed in Chit Chats dashboard | Yes — physical measurement + dashboard |
| Storage | `design-uploads` bucket flipped to private in Production (code already supports this; staging has run this way since creation) | Yes — one dashboard toggle, then smoke test |
| Notifications | `OWNER_NOTIFICATION_EMAIL` — a real address, or a deliberate decision to leave unset | Yes — business decision |

## 7. Tax and shipping prerequisites

See `docs/production-launch-handoff.md` items 2–3 for the exact ask, and
`docs/packaging-measurement-worksheet.md` for the measurement procedure. Both have a documented
"launch now, activate later" fallback (Path A in `production-launch-handoff.md`): $0 tax and
free/flat shipping are safe, honest interim defaults already coded — not bugs, not silent
mistakes.

## 8. Square activation procedure

Full checklist: `docs/chit-chats-production-readiness.md` (shipping side) and
`docs/production-launch-runbook.md` (Square side). Summary:
1. Confirm `NEXT_PUBLIC_SQUARE_ENVIRONMENT=production` in Vercel.
2. Confirm Square dashboard webhook subscription URL matches `SQUARE_WEBHOOK_NOTIFICATION_URL`
   exactly and is enabled.
3. Confirm Sandbox and Production credentials cannot be mixed — verified this engagement: the
   codebase reads a single `NEXT_PUBLIC_SQUARE_ENVIRONMENT` value per deployment target (Preview
   vs Production use Vercel's separate env-var scoping), so there is no code path that can read a
   Sandbox key while believing it's in Production or vice versa.
4. Perform the one real-card payment + refund test (owner-performed, Stage D below) — this is
   also the only way to confirm Square's live payment form correctly accepts a real Canadian
   billing postal code (Sandbox cannot test this at all).

## 9. Artwork privacy cutover procedure

Full procedure: `docs/private-bucket-cutover.md`. Summary: code is ready and already
dress-rehearsed on staging (private since creation). Remaining step is a single Production
dashboard toggle (`design-uploads` bucket public → private) followed immediately by a four-step
smoke test (upload → reload → remove-background → quote submission → admin view → ZIP download).

## 10. Owner action checklist

See `docs/owner-final-launch-checklist.md` section C for the authoritative list. In priority
order:
1. Grant Production Supabase access (unblocks everything else — do this first).
2. Confirm GST/HST (+QST) registration with your accountant.
3. Confirm the Chit Chats shipping-origin address.
4. Provide real measured packaging dimensions/weights for at least one product.
5. Confirm Square Production environment + webhook configuration in the respective dashboards.
6. Personally authorize and perform the one real-card payment + refund test.
7. Give final sign-off before public checkout traffic is enabled.

## 11. Production launch sequence — nine controlled stages

Each stage lists what must already be true, who/what can act, exactly what to do, how to confirm
it worked, and when to stop. Full technical detail for every stage lives in the docs referenced;
this is the sequencing, not a replacement for them. Owner-facing version:
`docs/OWNER-GO-LIVE-ACTIONS.md`.

### Stage 1 — Owner prerequisites
- **Preconditions**: none — this is the starting point.
- **Who**: owner only.
- **Actions**: grant Production Supabase access (`docs/production-migration-and-launch-plan.md`
  §9); decide and confirm GST/HST (+QST) registration with an accountant; confirm the Chit Chats
  shipping-origin address; supply real packaging measurements for at least one product
  (`docs/packaging-measurement-worksheet.md`); confirm Square's Production environment + webhook
  config in their respective dashboards.
- **Evidence**: a fresh conversation can list the Production Supabase project; the other four are
  owner-confirmed facts, not independently checkable by code.
- **Stop condition**: none of Stages 2–7 can start without Stage 1's Supabase access specifically.

### Stage 2 — Production inspection (read-only)
- **Preconditions**: Stage 1's Supabase access exists.
- **Permissions**: whatever read role Stage 1 granted — sufficient for `SELECT`-only queries.
- **Actions**: run `scripts/production-readiness-checks.sql` in the Supabase SQL editor against
  the real Production project. Confirm the project's Reference ID reads `ovqkwedpwmuusnijbxro`
  before running anything.
- **Evidence**: the script's own output — which migrations/functions/grants already exist.
- **Stop condition**: if the Reference ID doesn't match, stop immediately — wrong project.

### Stage 3 — Backup and migration (separate explicit authorization required)
- **Preconditions**: Stage 2 complete and reviewed.
- **Permissions**: same role, now actually executing SQL (see the access-model note in
  `docs/production-migration-and-launch-plan.md` §9 — Supabase doesn't technically separate
  read-only from DDL within one role; this is a procedural gate, not a technical one).
- **Actions**: confirm automatic backups are enabled and note the latest timestamp; apply
  migrations 001–016 in order, with migration 013 submitted as a single script execution
  (`docs/production-migration-and-launch-plan.md` §1–3).
- **Evidence**: re-run Stage 2's script; confirm the expected end state (all 16 artifacts present,
  correct function signatures and grants).
- **Stop condition**: any migration errors, even partially — stop and do not proceed to Stage 4
  until the actual cause is understood, not just retried.

### Stage 4 — Environment configuration (separate explicit authorization required)
- **Preconditions**: Stage 3's migrations confirmed applied.
- **Permissions**: Vercel project access (owner or whoever holds it).
- **Actions**: set `NEXT_PUBLIC_SUPABASE_URL`/`NEXT_PUBLIC_SUPABASE_ANON_KEY` for Production,
  pointed at the real project confirmed in Stage 2; confirm `NEXT_PUBLIC_SQUARE_ENVIRONMENT` reads
  `production` (its value is encrypted — this can only be checked directly in the dashboard).
- **Evidence**: load the Production homepage/a product page after this deploy; confirm no "X is
  not set" error in Vercel's runtime logs.
- **Stop condition**: if any Supabase-dependent page still errors after this, stop — don't proceed
  to a real-money test against a broken configuration.

### Stage 5 — Artwork privacy cutover (separate explicit authorization required)
- **Preconditions**: Stage 4's code/config is live in Production.
- **Actions**: flip `design-uploads` to private in the Production Supabase dashboard; immediately
  smoke-test (upload → reload → remove-background → quote submission → admin view → ZIP download)
  — full sequence in `docs/private-bucket-cutover.md`.
- **Evidence**: all five smoke-test steps succeed.
- **Stop condition**: any smoke-test step fails — flip the bucket back to public immediately
  (section 12 below), don't leave it half-migrated.

### Stage 6 — Controlled real-payment verification (separate explicit authorization required)
- **Preconditions**: Stages 1–5 complete.
- **Who**: owner personally authorizes and performs this, immediately before it happens — not a
  standing approval from earlier in this sequence.
- **Actions**: one real, refundable Canadian-card payment through each live fulfillment path (at
  minimum Ottawa pickup); confirm charge amount, webhook delivery, confirmation email, artwork
  retrieval from the now-private bucket; refund through the Square dashboard.
- **Evidence**: all of the above confirmed, in writing, before Stage 7.
- **Stop condition**: wrong charge amount, missing webhook, or any discrepancy — refund, stop, and
  diagnose before attempting again.

### Stage 7 — Final Production deployment (separate explicit authorization required)
- **Preconditions**: Stage 6 passed cleanly.
- **Actions**: merge `checkout-square-payments` into `main` via a reviewed PR (never a direct
  push); watch the resulting Production deployment reach `READY`.
- **Evidence**: Vercel dashboard shows `READY` for the new Production deployment; the previous
  deployment keeps serving until it does.
- **Stop condition**: build failure — nothing live is affected; fix and retry, no rollback needed
  since nothing new is serving traffic yet.

### Stage 8 — Post-launch verification
- **Actions**: payment, order, quote, and fulfillment flows spot-checked against real Production;
  customer access (order tracking, saved designs) confirmed; webhook delivery monitored; security
  posture unchanged (RLS, signed URLs, admin gating — all already verified at the code level,
  re-confirm nothing about the deploy itself changed them).
- **Evidence**: a short written confirmation of each, same evening as launch.
- **Stop condition**: any customer-facing failure — proceed to Stage 9.

### Stage 9 — Recovery
- **Checkout shutdown**: `CHECKOUT_DISABLED=true` + redeploy (section 12 below) — not instant.
- **Deployment rollback**: Vercel's Instant Rollback to the previous Production deployment —
  code-only, no data implication.
- **Database recovery**: point-in-time restore to immediately before the migration batch, if
  something about the migration itself (not the deploy) is wrong — see section 12's caveat that
  this is not automatically safe to assume unnecessary.
- **Escalation**: if a real customer was affected (double-charge, wrong amount, exposed artwork),
  that's a direct owner conversation, not just a technical fix — document what happened before
  remediating.

## 12. Rollback and recovery plan

Full detail: `docs/production-launch-runbook.md`. Key points, stated plainly rather than assumed
safe:

- **Application rollback** (bad deploy, no data touched): Vercel instant rollback to the previous
  Production deployment. Safe and fast — this is the easy case.
- **Migration rollback is NOT automatically safe.** None of migrations 001–016 should be assumed
  reversible by simply running an inverse script:
  - Migrations that add columns/tables with defaults are low-risk to leave in place even if the
    app is rolled back (old code simply won't reference the new column).
  - Migration 016's claim mechanism is safety-critical for checkout — do not drop it while any
    Production traffic might still be relying on it, even during a rollback.
  - If a migration must be undone, write and review a specific reverse migration for that
    migration, do not guess a generic `DROP`/`ALTER`.
- **Checkout stop switch**: set the `CHECKOUT_DISABLED` environment variable to `true` (case and
  surrounding whitespace don't matter — `"TRUE"`, `"True "` etc. all work, so a typo under
  incident pressure still disables checkout) in Vercel's Production environment, then redeploy —
  `/api/checkout/pay` returns `503` to every customer immediately, before any payment/order work
  starts (`src/lib/checkout/checkoutKillSwitch.ts`). Directly verified this round: with the switch
  on, zero `MapleOrder`/`PaymentAttempt` rows are created and no Square call happens (confirmed
  via real staging row counts, before/after); with it off, normal checkout proceeds unaffected
  (confirmed via a real Square Sandbox payment completing end-to-end against the live Preview).
  **Not instant**: Vercel bakes environment variables into each deployment at build time, so this
  requires a redeploy to take effect, not just a dashboard toggle — budget for that when deciding
  how fast you need to react. Unset it and redeploy again to resume checkout.
- **Storage rollback**: reverting `design-uploads` from private back to public is possible in the
  Supabase dashboard but re-exposes every previously-uploaded file's permanent URL — treat this as
  a last resort, not a casual toggle.
- **Stop conditions**: halt and do not proceed past the current stage if: a migration step errors
  (even partially), the post-migration verification script doesn't match the expected schema, the
  real-card test charges the wrong amount, or the webhook fails to fire/record on that same test
  payment. Each of these is a "stop and investigate," not a "retry and hope."

---

*For the full evidence trail behind every claim above, see `docs/autonomous-work-checkpoint.md`.
For the owner-facing task breakdown, see `docs/owner-final-launch-checklist.md`. Neither of those
is superseded by this document — this one is the front door; those are the rooms behind it.*
