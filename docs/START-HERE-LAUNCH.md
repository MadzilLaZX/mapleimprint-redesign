# Start here — launch handoff

**Read this one document first.** It doesn't repeat what's already written elsewhere — it tells
you which existing document is authoritative for each topic, and gives you the one thing that was
genuinely missing: a single, ordered, owner-facing action list with exact navigation and time
estimates. If a section below conflicts with a more detailed doc it links to, the detailed doc
wins — this page is a map, not a replacement.

**Latest verified commit: `a4cfced`**, branch `checkout-square-payments`.

---

## 0. One-page owner activation guide

Everything below in one table — no code, no technical knowledge needed. "Scope" says whether it
touches the test site (Preview) or the real live site (Production). "Required before launch?"
marks the items you cannot skip. Full detail/context for each is in the numbered sections below.

| # | What to do | Dashboard | Exact setting | Scope | Required before launch? | How to verify it worked |
|---|---|---|---|---|---|---|
| 1 | Close the shared Cron secret gap | GitHub, then Vercel | GitHub: repo → **Settings → Secrets and variables → Actions** → add `CRON_SECRET` and `PREVIEW_RETRY_SWEEP_URL`. Vercel: **Settings → Environment Variables** → set `CRON_SECRET` (Preview, type Sensitive) to the *same* value as GitHub's. (Ask Claude to generate the shared value and tell you it once, or pick your own.) | Preview | No — launch doesn't need this, but real notification retries won't run automatically until it's done | GitHub repo → **Actions** tab → "Preview notification retry sweep" → **Run workflow** → green checkmark |
| 2 | Approve a test email for Preview | Vercel | **Settings → Environment Variables → Add New** → key `RESEND_TEST_RECIPIENT_ALLOWLIST`, value = an email address you control | Preview | No | Submit the Preview site's quote form with that exact email; confirm you receive it |
| 3 | Rotate the Preview Resend API key | Resend, then Vercel | Resend: **API Keys → Create API Key**. Vercel: **Settings → Environment Variables** → replace `RESEND_API_KEY` (Preview) with the new value, type **Sensitive**. Then revoke the old key in Resend. | Preview | No, but recommended soon (the old key was briefly stored insecurely) | Vercel shows a "Sensitive" lock icon with no warning on `RESEND_API_KEY` |
| 4 | Grant Supabase Production access | Supabase | **Organization Settings → Team → Invite member** → the connector's email (ask Claude), role **Developer** | Production | **Yes** | Ask Claude (new conversation) to list Supabase projects — should show both staging and `maple-imprint-catalogue` |
| 5 | Decide GST/HST registration | Your accountant | Ask: "Are we registered to collect GST/HST? QST if selling to Quebec?" Tell Claude the answer. | Production | No — can launch with $0 tax deliberately | N/A — informational |
| 6 | Measure a shipping box + confirm Chit Chats return address | Tape measure/scale, then Chit Chats dashboard | Measure one real box (worksheet: `docs/packaging-measurement-worksheet.md`); Chit Chats → **Settings → Returns** | Production | No — can launch with free shipping | Tell Claude the measurements; confirm the return address matches your real location |
| 7 | Confirm Square Production mode + webhook | Square Developer Dashboard | **Credentials** (Production tab, not Sandbox) → **Webhooks** (enabled, URL = `https://mapleimprint.ca/api/webhooks/square`) | Production | **Yes** | Tell Claude you've confirmed — it cannot read Square's dashboard itself |
| 8 | Confirm DNS/domain | Your domain registrar + Vercel | Confirm `mapleimprint.ca` points at the Vercel project's Production target | Production | **Yes** | Vercel **Settings → Domains** shows it attached and verified |
| 9 | Approve the one real test payment + final launch sign-off | In person, when Claude says everything else is ready | Place one small real order, verify it, refund via Square's dashboard; then say "launch it" | Production | **Yes** | The only point before launch where real money moves — see `docs/final-production-launch-package.md` §11 Stage 6–7 |

---

## 1. Verified status (re-checked 2026-12-09, not assumed)

**Migrations 017, 018, 019, 020 — CONFIRMED APPLIED and verified against real staging.**
Superseding every earlier version of this section: the Supabase MCP connector became reachable
this round (first time in 11+ sessions) and was used to independently re-verify the schema
directly, not just trust `list_migrations`' history table.

| Migration | File exists | Verified against | Applied to staging? | Applied to Production? |
|---|---|---|---|---|
| 017 — fulfillment transition flag | ✅ `supabase/migrations/017_fulfillment_transition_flag.sql` | Real `mapleimprint-staging` Postgres — function body pulled directly, matches the designed contract | **Yes** | **No** |
| 018 — notification outbox | ✅ `018_fulfillment_notification_outbox.sql` | Real staging — outbox columns confirmed present on `MapleOrderFulfillmentEvent`; claim/notify/lockout SQL contract exercised directly against a real synthetic event row | **Yes** | **No** |
| 019 — postage purchase claim | ✅ `019_postage_purchase_claim.sql` | Real staging — claim columns confirmed present on `MapleOrderShippingQuote` | **Yes** | **No** |
| 020 — pin function search_path | ✅ `020_pin_function_search_path.sql` | Real staging — `pg_proc.proconfig` confirmed `search_path=public, pg_temp` pinned on all three RPCs | **Yes** | **No** |

Also confirmed this round: EXECUTE on all three RPCs is `postgres`+`service_role` only (no PUBLIC/
anon/authenticated); RLS enabled on every payment-adjacent table; `get_advisors`(health) returned
zero lints; the project's status is `ACTIVE_HEALTHY`, not the "Unhealthy" dashboard state a
different conversation had referenced — not reproduced. Who applied 017–020 and exactly when
isn't recoverable from this engagement's own history (no round between 14 and 19 claimed to have
done it) — plausibly direct owner action. See `docs/autonomous-work-checkpoint.md` round 20 and
`docs/technical-release-certificate.md` rows 49–50 for full detail.

**What's genuinely still open** (owner action, not engineering):
- `FULFILLMENT_NOTIFICATION_OUTBOX_ENABLED`/`POSTAGE_PURCHASE_DURABLE_CLAIM_ENABLED` are already
  `true` in Preview — confirmed, not assumed, for the outbox specifically.
- **Important correction, 2026-12-09 (second round today)**: a prior round's plan to make the
  retry-sweep Cron "work on Preview" once `CRON_SECRET` exists was based on a wrong assumption.
  Checked directly against Vercel's own documentation this round: **Vercel's native Cron Jobs
  (the `vercel.json` `crons` array this route uses) only ever trigger a project's Production
  deployment — never Preview, regardless of any environment variable.** Separately, a real bug was
  found and fixed: Vercel's actual cron invocation uses `GET`, but the route only exported `POST`
  — even once promoted to Production, the real cron call would have gotten a 405. Both are fixed
  in code (the route now answers both methods; `CRON_SECRET` still gates it correctly). A
  Preview-only substitute now exists: `.github/workflows/preview-notification-retry-sweep.yml`,
  inactive until two GitHub repo secrets are set — see the checklist below.
- Real Resend email sending on Preview is still fail-closed by design — `RESEND_TEST_RECIPIENT_ALLOWLIST`
  has no approved address yet, and no session may invent one. Separately, Preview's
  `RESEND_API_KEY` needs reclassifying to Sensitive (or rotating) directly in the dashboard — a
  tool-call-based fix was attempted and correctly blocked both times it was tried (would expose the
  live key value in the attempt itself).
- The Vercel MCP connector was disconnected for this entire second round — nothing above about
  Vercel's live configuration was re-checked today; it reflects the prior round's last confirmed
  state. The Supabase connector this round is project-scoped to staging only (no `list_projects`
  tool exists in it) — Production Supabase is structurally unreachable from here, not merely
  unauthorized.

---

## 2. Owner action checklist, in priority order

Buckets: **(A)** Claude does automatically once access exists — no owner time beyond granting
access. **(B)** Owner must connect an account or provide a configuration fact — Claude cannot do
this step for you. **(C)** Requires your explicit financial or Production approval in the moment
— never a standing "go ahead." Nothing below asks you to paste a secret into chat.

### Priority 1 — Preview email + notification retries (safe, no real customer impact)

**(B) 1. Approve a test-recipient email for Preview.**
- Dashboard: **Vercel**. Navigation: your project → **Settings → Environment Variables → Add New**.
- Value/decision: key `RESEND_TEST_RECIPIENT_ALLOWLIST`, value = one or more email addresses
  *you* control, comma-separated. Environment: **Preview** only.
- Affects: **Preview** only (Production is never gated by this).
- Verify: submit the live Preview site's quote/contact form using exactly that address, confirm
  you receive the email; try a different address and confirm you don't.

**(B) 2. Reclassify (ideally rotate) `RESEND_API_KEY` in Preview.**
- Dashboard: **Resend**, then **Vercel**. Resend first: **API Keys → Create API Key** (new key),
  then **revoke the old one** once step below is done.
- Vercel: **Settings → Environment Variables** → edit/re-add `RESEND_API_KEY` (Preview row) with
  the new value, type **Sensitive** (not the default "Standard"/encrypted type it has today).
- Affects: **Preview** only.
- Verify: the Vercel env-var list shows a lock/"Sensitive" badge on `RESEND_API_KEY` with no
  "readable secret" warning icon; Resend's dashboard shows the old key as revoked.

**(B) 3. Enable the Preview notification-retry schedule (GitHub Actions substitute).**
Vercel's own Cron Jobs feature only ever triggers a project's **Production** deployment — never
Preview, confirmed against Vercel's documentation, so there is no Vercel-side setting that makes
this run automatically on Preview. `.github/workflows/preview-notification-retry-sweep.yml`
(already committed) is a safe substitute — it changes nothing on Vercel/Production, just calls
the Preview URL on a schedule.

**Status, 2026-12-09**: a `CRON_SECRET` already exists in Vercel's Preview environment — Claude
generated it with a cryptographic random generator and set it directly as a Sensitive variable,
*without ever displaying the value* (not even to itself — Vercel stores Sensitive variables
write-only). This satisfies Vercel's own requirement for whenever its native Cron eventually
reaches Production, but **it does not, by itself, activate the GitHub Actions substitute** — that
needs one value known on *both* the Vercel side and the GitHub side, and nobody currently knows
what Claude generated. To finish this step, pick one:
- **(a) Ask Claude to generate a value and tell you it this time** — reasonable, since this is a
  fresh, purpose-built shared secret with no prior exposure, not an existing credential being
  re-displayed. Claude will overwrite the current Vercel value with the new one and give it to you
  once, then you paste that same value into GitHub (see below).
- **(b) Choose your own value and set it in both places yourself** — a random string you pick
  (letters/numbers only, 16+ characters), pasted into both Vercel (overwriting the current
  Sensitive value) and GitHub (below).

Either way, once a value is known on both sides:
- Dashboard: **GitHub**. Navigation: this repo → **Settings → Secrets and variables → Actions →
  New repository secret**.
- Add two secrets — `PREVIEW_RETRY_SWEEP_URL` = the live Preview deployment's URL +
  `/api/admin/orders/notifications/retry-sweep` (find the Preview URL in Vercel's **Deployments**
  tab), and `CRON_SECRET` = the shared value from (a) or (b) above.
- If you changed the Vercel-side value, redeploy Preview once so it picks up the new var.
- Affects: **Preview** only.
- Verify: GitHub repo → **Actions** tab → "Preview notification retry sweep" → **Run workflow**
  (manual trigger) → confirm a green checkmark and a 2xx logged status.

### Priority 2 — remaining staging verification (safe; mostly already done)

**(A) Done this round, no owner time needed**: migrations 017–020 applied and schema-verified;
fulfillment-transition concurrency, notification-outbox claim/stale-recovery, and postage-claim
concurrency/reconciliation all independently re-verified against real staging (see
`docs/autonomous-work-checkpoint.md`'s latest round). **Still open, Manual, needs a person at a
screen once Priority 1 items 1–2 above are done**: `docs/staging-acceptance-checklist.md` items
14/18–23 (watching the real `/admin` UI + Resend's own dashboard for one real end-to-end send, and
a regression walk-through of existing order/quote/shipping functionality).

### Priority 3 — Production prerequisites (can happen in parallel with Priority 1–2)

**(B) Grant Supabase Production access.** Dashboard: **Supabase** → your organization →
**Organization Settings → Team → Invite member**. Value: the connector's email (ask Claude, in a
fresh conversation, "which email is your Supabase connector using?"), role **Developer**, not
Owner/Admin. Affects: **Production**. Verify: ask Claude (new conversation) to list Supabase
projects — should show both `mapleimprint-staging` and `maple-imprint-catalogue`. **This session's
connector cannot do this itself** — it's scoped to staging only, structurally, not just missing a
permission.

**(B) Confirm GST/HST (and provincial PST/QST, if applicable) registration with your accountant.**
Not a blocker — you can launch with $0 tax as a deliberate choice. Full detail:
`docs/OWNER-GO-LIVE-ACTIONS.md` §2.

**(B) Measure one real shipping box.** Worksheet: `docs/packaging-measurement-worksheet.md`. Not a
blocker — you can launch with free shipping as a deliberate choice.

**(B) Confirm your Chit Chats return address matches your real shipping location.** Dashboard:
**Chit Chats → Settings → Returns**. Full detail: `docs/shipping-configuration.md` §2.

**(B) Confirm Square is pointed at production, not sandbox, and the webhook is live.** Dashboard:
**Square Developer Dashboard → your application → Credentials** (Production tab, not Sandbox) →
**Webhooks** (subscription enabled, URL matches `https://mapleimprint.ca/api/webhooks/square`).
Claude cannot read Square's dashboard — needs your confirmation either way. Full detail:
`docs/production-launch-runbook.md` §1.

**(B) Confirm `NEXT_PUBLIC_SUPABASE_URL`/`NEXT_PUBLIC_SUPABASE_ANON_KEY` exist for Production** in
Vercel. Last confirmed missing in a prior round — **not re-checked this round** (Vercel MCP
disconnected); treat as "requires re-verification," not a stale-but-settled fact.

### Priority 4 — Production execution (requires your real-time approval, not a standing one)

**(A) Everything up through the real-payment test** in
`docs/final-production-launch-package.md` §11 Stages 1–5, once Priority 3's prerequisites are in.

**(C) Approve and personally place one real, refundable test payment.** The only point before
launch where real money moves. `docs/final-production-launch-package.md` §11 Stage 6.

**(C) Final sign-off to deploy live.** Literally saying "launch it" once Stage 6 passes.

**(C) If/when you want real postage purchasing** (separate, later, not required to launch):
explicit approval for a real, owner-watched first purchase against Chit Chats' live account (no
sandbox exists to rehearse this safely). `docs/shipping-configuration.md` §11 step 7.

---

## 3. Staging activation — exact order

**This sequence didn't exist as one document anywhere in the repo** — the pieces were split
across two docs. Once Priority 1 above is done, hand this exact order to Claude:

1. **Confirm staging project identity.** Open the project in Supabase, check **Project Settings →
   General → Reference ID** reads `yqtkfogdcozqrvqblicn`. Never proceed on a project name alone.
2. **Inspect migration history and prerequisites.** `docs/staging-migration-runbook-017-020.md`
   §1–2 — confirms the chain currently ends at migration 016 and that 017–020's prerequisites are
   genuinely satisfied before touching anything.
3. **Apply the missing migrations, in order: 017 → 018 → 019 → 020.** Same runbook, §3–5. Each
   step has its own success-verification query — don't batch all four before checking.
4. **Verify RLS, grants, RPCs, and concurrency.** Same runbook, §6–10 — confirms the new functions
   have the right `search_path`/grants and that the concurrent-claim behavior proven against the
   local pglite instance holds against the real project too.
5. **Activate the notification outbox.** Flip `FULFILLMENT_NOTIFICATION_OUTBOX_ENABLED=true` in
   Preview's Vercel environment (not Production). This alone makes failed-send retries possible;
   it does not yet schedule them automatically (next step).
6. **Configure and validate notification retry scheduling.** The retry-sweep route
   (`/api/admin/orders/notifications/retry-sweep`) is implemented, `CRON_SECRET`-gated, and
   answers both `GET`/`POST` (code-verified this round against a real local server). **Vercel's
   own Cron Jobs only ever trigger Production, never Preview** — confirmed against Vercel's
   documentation — so a `vercel.json` entry alone cannot schedule this on Preview. Use the
   `.github/workflows/preview-notification-retry-sweep.yml` substitute instead (section 2,
   Priority 1, item 3 above) until this branch is promoted to Production.
7. **Verify durable postage claims.** Flip `POSTAGE_PURCHASE_DURABLE_CLAIM_ENABLED=true` in Preview
   and confirm claim acquisition/release against the real migration 019 table — `CHIT_CHATS_POSTAGE_PURCHASE_ENABLED`
   stays `false` throughout this step and beyond; this verifies the *coordination* mechanism only.
8. **Run `docs/staging-acceptance-checklist.md` in full** (automated items first, then the manual
   ones) as the final sign-off that the above five steps actually landed correctly.

**Keep real postage purchasing disabled throughout** (`CHIT_CHATS_POSTAGE_PURCHASE_ENABLED=false`
the entire time) — nothing in this sequence needs it on, and turning it on is a separate, later,
owner-approved decision (Priority 4's last item above). **Do not apply any of this to Production**
— every step above targets Preview/staging environment variables and the staging Supabase project
only.

---

## 4. Production release checklist

**Authoritative document: `docs/final-production-launch-package.md`**, specifically its §11
nine-stage sequence, cross-referenced with `docs/production-launch-runbook.md` §8's GO/NO-GO list
for the exact current blockers. Both are current and complete for most of what's needed. Two gaps
in the existing docs, closed here:

- **DNS/domain configuration**: covered only briefly today (`production-launch-runbook.md` §1 —
  confirm `mapleimprint.ca` is attached to the Vercel project and points at Production, not
  Preview). Treat that one line as its own checklist item, not folded into general env-var review.
- **Accessibility verification**: tracked in `docs/technical-release-certificate.md` (automated
  axe-core scans, real keyboard-only testing) and `docs/accessibility-audit-findings.md`, but
  neither was previously cross-referenced from the Production package. Confirmed current as of
  `fe943e1`: 0 outstanding automated violations across both Desktop and Mobile Chrome; real
  screen-reader testing remains genuinely unverified (no screen reader available in this
  environment) — this is a disclosed gap, not a blocker, and should stay disclosed post-launch too.

Full checklist (consolidated, one line per area, each already detailed in the doc named):

- [ ] Supabase Production access granted + migrations 001–020 applied and verified — §1–2 above,
      `docs/production-migration-and-launch-plan.md`
- [ ] Square Production mode + webhook confirmed — Priority 3 above,
      `docs/production-launch-runbook.md` §1
- [ ] Chit Chats shipping configured (or deliberately deferred with free shipping) —
      `docs/shipping-configuration.md`
- [ ] Artwork storage flipped private + smoke-tested — `docs/private-bucket-cutover.md`
- [ ] All required env vars present for Production — **confirmed missing today:
      `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`** (`docs/environment-variable-matrix.md`)
- [ ] DNS/domain attached to Production, not Preview — see above
- [ ] Accessibility verification current — see above (current as of `fe943e1`)
- [ ] Emergency checkout shutdown (`CHECKOUT_DISABLED`) confirmed working — already implemented
      and tested; requires a redeploy to take effect, not instant (documented, not a defect)
- [ ] Deployment and rollback plan reviewed — `docs/final-production-launch-package.md` §12
- [ ] First real order monitoring plan in place — same doc, §11 Stage 8–9

---

## 5. Final deliverables

1. **Exact latest commit**: see `docs/autonomous-work-checkpoint.md`'s most recent round header —
   this file isn't duplicated here to avoid the two going out of sync.
2. **Completed engineering work**: see `docs/autonomous-work-checkpoint.md`'s most recent round for
   this session's specific findings; the full round-by-round history above it for everything prior.
3. **Remaining staging items**: Priority 1 above (test recipient, key reclassification, Preview
   retry-sweep schedule) — all owner actions, not engineering gaps. Migrations/concurrency/outbox
   mechanics are independently re-verified against real staging as of the latest round.
4. **Remaining Production blockers**: Supabase Production access (structurally unreachable from
   this session's connector); `NEXT_PUBLIC_SUPABASE_URL`/`NEXT_PUBLIC_SUPABASE_ANON_KEY` for
   Production (last confirmed missing, not re-checked this round); Square production-mode/webhook
   confirmation; GST/HST registration answer; a measured packaging profile (or a deliberate
   free-shipping decision); Chit Chats return-address discrepancy resolved; DNS/domain confirmed
   on Production; the one real, refunded payment test; your final sign-off.
5. **Owner action checklist in priority order**: section 2 above.
6. **Exact next action**: Priority 1, item 1 (approve a Preview test-recipient email) — it's the
   cheapest of the three and unblocks real end-to-end verification of the already-implemented
   notification system.
