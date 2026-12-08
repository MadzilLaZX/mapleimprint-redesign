# Start here — launch handoff

**Read this one document first.** It doesn't repeat what's already written elsewhere — it tells
you which existing document is authoritative for each topic, and gives you the one thing that was
genuinely missing: a single, ordered, owner-facing action list with exact navigation and time
estimates. If a section below conflicts with a more detailed doc it links to, the detailed doc
wins — this page is a map, not a replacement.

**Latest verified commit: `ddaafc2`**, branch `checkout-square-payments`.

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
  `true` in Preview — confirmed, not assumed, for the outbox specifically this round.
- The retry-sweep Cron schedule is written (`vercel.json` + `CRON_SECRET`-checking code) but
  **not yet authenticating** — `CRON_SECRET` itself doesn't exist in the Vercel project yet. Owner
  must create it (Preview, type Sensitive, any random value) directly in the dashboard.
- Real Resend email sending on Preview is still fail-closed by design — `RESEND_TEST_RECIPIENT_ALLOWLIST`
  has no approved address yet, and no session may invent one. Separately, Preview's
  `RESEND_API_KEY` needs reclassifying to Sensitive (or rotating) directly in the dashboard — a
  tool-call-based fix was attempted and correctly blocked (would expose the live key value).

---

## 2. Owner action checklist, in priority order

Buckets: **(A)** Claude does automatically once access exists — no owner time beyond granting
access. **(B)** Owner must connect an account or provide a configuration fact — Claude cannot do
this step for you. **(C)** Requires your explicit financial or Production approval in the moment
— never a standing "go ahead."

Nothing below asks you to paste a password, API key, or secret into chat. Every credential either
goes directly into Vercel's/Supabase's/Square's/Chit Chats' own dashboard, or Claude reads its
presence (not its value) via a connector.

### Priority 1 — unblocks everything else

**(B) Grant Supabase staging access to Claude's connector.** ~10 minutes.
Exact steps (already fully written — follow these, not a re-explanation here):
`docs/production-migration-and-launch-plan.md` §9 "Supabase access recovery." The same mechanism
works for either project — staging (`mapleimprint-staging`, ref `yqtkfogdcozqrvqblicn`) or
Production (`maple-imprint-catalogue`, ref `ovqkwedpwmuusnijbxro`). **Grant staging first** —
everything in section 3 below only needs staging, and it's the lower-risk project to practice the
access-grant flow on.
- Navigation: Supabase dashboard → your organization → **Organization Settings → Team → Invite
  member**. Minimum info needed: the connector's email (ask Claude, in a fresh conversation,
  "which email is your Supabase connector using?"). Minimum role: "Developer" or equivalent — not
  "Owner"/"Admin."

### Priority 2 — staging activation (safe; no real customer impact, no real money)

**(A) Everything in section 3 below**, once Priority 1 is done. Zero owner hands-on time beyond
watching/approving if you want to.

### Priority 3 — Production prerequisites (can happen in parallel with Priority 1–2)

**(B) Confirm GST/HST (and provincial PST/QST, if applicable) registration with your accountant.**
~15 minutes (a phone call or email to your accountant, not a technical task). Needed before real
tax can turn on; the site currently charges $0 tax on purpose until this is answered. Not a
blocker for launching — see `docs/OWNER-GO-LIVE-ACTIONS.md` §2.

**(B) Measure one real shipping box.** ~15–20 minutes with a tape measure and a kitchen scale.
Worksheet: `docs/packaging-measurement-worksheet.md`. Not a blocker for launching — you can launch
with free shipping as a deliberate, temporary choice.

**(B) Confirm your Chit Chats return address matches your real shipping location.** ~5 minutes.
Navigation: Chit Chats dashboard → **Settings → Returns**. Compare against the address Claude will
tell you is currently hardcoded in the app (`BUSINESS.addressLine1`, etc.). If they differ, tell
Claude which one is correct — full detail in `docs/shipping-configuration.md` §2.

**(B) Confirm Square is pointed at production, not sandbox, and the webhook is live.**
~10 minutes. Navigation: Square **Developer Dashboard → your application → Credentials** (confirm
you're looking at the Production tab, not Sandbox) → **Webhooks** (confirm a subscription exists,
is enabled, and its URL exactly matches `https://mapleimprint.ca/api/webhooks/square`). *(Square's
own dashboard labels occasionally shift — if a menu name here doesn't match what you see, the
Credentials/Webhooks sections are still both under the application's own settings area; ask
Claude to double check the current `SQUARE_WEBHOOK_NOTIFICATION_URL` value it can see the name of,
without the value, to cross-reference.)* Claude cannot read Square's dashboard itself — this one
needs your confirmation either way. Full detail: `docs/production-launch-runbook.md` §1.

**(B) Grant Supabase Production access**, same mechanism as Priority 1, same doc, but for
`maple-imprint-catalogue` this time. ~10 minutes. Do this only when you're actually ready to move
toward Production — it has no staging benefit.

### Priority 4 — Production execution (requires your real-time approval, not a standing one)

**(A) Everything up through the real-payment test** in
`docs/final-production-launch-package.md` §11 Stages 1–5, once Priority 3's prerequisites are in —
Claude does this as a sequence of individually-approved steps, each one stoppable.

**(C) Approve and personally place one real, refundable test payment.** ~10 minutes of your direct
attention at the moment Claude says everything else is ready. You place the order with a real
card, check the charge/email/order are correct, then refund yourself via Square's dashboard. This
is the only point before launch where real money moves — see `docs/final-production-launch-package.md`
§11 Stage 6 and `docs/OWNER-GO-LIVE-ACTIONS.md` §6.

**(C) Final sign-off to deploy live.** ~2 minutes — literally saying "launch it" once Stage 6
passes. `docs/final-production-launch-package.md` §11 Stage 7.

**(C) If/when you want real postage purchasing** (separate from and later than the above — launch
does not require this; you can run with manual/quote-based shipping indefinitely): explicit
approval for a real, owner-watched first purchase against Chit Chats' live account (no sandbox
exists to rehearse this safely). `docs/shipping-configuration.md` §11 step 7.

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
   (`/api/admin/orders/notifications/retry-sweep`) exists and is tested but has **no automatic
   trigger today** — no Vercel Cron entry, and the route itself has no `CRON_SECRET` check yet
   (only the standard staff-cookie gate). Two real pieces of work, not config: add a `vercel.json`
   Cron entry, and add `Authorization: Bearer $CRON_SECRET` handling to the route so Cron's
   non-cookie requests are accepted. Validate with one manual trigger first before relying on the
   schedule.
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

1. **Exact latest commit**: `fe943e1`, branch `checkout-square-payments`.
2. **Completed engineering work**: see `docs/autonomous-work-checkpoint.md`'s Nineteenth round
   (most recent) for this session's specific findings; the full round-by-round history above it
   for everything prior. Headline: 550/550 unit tests, clean `tsc`/lint/build, both Desktop Chrome
   and Mobile Chrome Playwright projects passing, real mobile layout/accessibility bugs found and
   fixed this round, live staging UAT suite passing end-to-end.
3. **Remaining staging blockers**: exactly one — Supabase staging access (Priority 1 above).
   Everything in section 3's 8-step sequence is ready to execute the moment that's granted.
4. **Remaining Production blockers**: Supabase Production access; missing
   `NEXT_PUBLIC_SUPABASE_URL`/`NEXT_PUBLIC_SUPABASE_ANON_KEY` for Production; Square
   production-mode/webhook confirmation; GST/HST registration answer; at least one measured
   packaging profile (or a deliberate free-shipping decision); Chit Chats return-address
   discrepancy resolved; DNS/domain confirmed on Production; the one real, refunded payment test;
   your final sign-off.
5. **Owner action checklist in priority order**: section 2 above.
6. **Estimated hands-on time per owner action**: given inline in section 2 — nothing above ~20
   minutes individually; the full Priority 1–3 list is roughly **1–1.5 hours of your actual time**
   spread across a few dashboards and one phone call to your accountant, not one sitting.
7. **Exact next action to unblock the project**: grant Claude's Supabase connector access to the
   `mapleimprint-staging` project (section 2, Priority 1). Nothing else below that can start until
   this one step happens.
