# Round 7 — Payment Readiness Working Document

Scoped exclusively to getting production payments operational, per the owner's own "IMMEDIATE
PRIORITY" and follow-up directives. Supplements `docs/ROUND-7-PROGRESS.md` — this file holds the
payment-specific detail that doc summarizes.

## 1. Square Developer Dashboard — exact identification info

**Sandbox/Preview application ID**: `sandbox-sq0idb-dRxP7w32h3rLOtbxVgSTQA`
**Production application ID**: `sq0idp-V5h3T4WPksMFmnrpAFmXEQ`

Both read directly from this project's own Vercel config (`NEXT_PUBLIC_SQUARE_APPLICATION_ID`) —
not invented. These are not secrets (the `NEXT_PUBLIC_` prefix means they're already shipped to
every visitor's browser, exactly like any other Square Web Payments SDK integration). In the
Square Developer Dashboard, under each application's **Credentials** page, the Sandbox tab shows
an Application ID starting `sandbox-sq0idb-...` and the Production tab shows one starting
`sq0idp-...` — match against the exact strings above. If more than one application exists in the
account, these two full values are the unambiguous way to identify the right one.

## 2. Webhook subscription — required event types (from the route's own code, not guessed)

`src/app/api/webhooks/square/route.ts`'s own header comment states the minimum required
subscription explicitly: **`payment.created`, `payment.updated`, `refund.created`,
`refund.updated`**. The route only acts on these four; any other event type is still recorded (for
idempotency bookkeeping) but triggers no business logic. Signature verification
(`WebhooksHelper.verifySignature`) requires the notification URL Square is configured to call to
match **exactly** what this app's own `SQUARE_WEBHOOK_NOTIFICATION_URL` env var holds for
whichever environment receives the call — a mismatch here causes silent verification failure on
our side (logged as "invalid Square webhook signature"), or, if Square can't reach the URL at all,
no delivery attempt on Square's side either.

## 3. A real, found configuration bug: the Preview webhook URL points at the wrong branch

Checked directly (not assumed): the current `SQUARE_WEBHOOK_NOTIFICATION_URL` for Preview is

```
https://mapleimprint-redesign-git-che-6fee5a-zaberali855-2993s-projects.vercel.app/api/webhooks/square
```

This is a Vercel **git-branch alias** — stable per-branch, but tied to whichever branch's name
hashes to `che-6fee5a` (almost certainly one of the older `checkout-*` branches this project has
had, not identifiable further without Vercel's own alias-to-branch lookup, which this session's
tools don't expose directly). The branch actually being tested right now —
`round5/functional-completion-and-pricing-integrity` — has its own, **different** stable alias,
confirmed directly from its latest deployment:

```
https://mapleimprint-redesign-git-rou-03bbc8-zaberali855-2993s-projects.vercel.app/api/webhooks/square
```

These two URLs are not the same. If Square's Dashboard subscription is configured to call the
first (`-che-`) URL, it is not calling round5's own current deployment.

**Correction (2027-01-02), superseding the "zero-delivery" claim below this line in the original
version of this section**: the owner checked Square's own Dashboard delivery log directly and
found 35 real deliveries, all HTTP 200, including a `payment.updated` event
(`2ddb8470-c77c-3868-ab9b-50ab12568f5f`) at 2027-01-01 00:25:05 UTC — sent to exactly this
`-che-6fee5a-` URL. Square **is** delivering successfully. My earlier claim that zero Vercel log
entries meant zero invocations was wrong: the route's own code (re-checked) logs nothing at all
on its success path (`return NextResponse.json({ ok: true })`, no `console.log`) — only on the
config-missing/bad-signature/insert-failure branches. Zero log lines is equally consistent with
"nothing arrived" and "everything succeeded silently," and I should have said so the first time
instead of treating it as confirming evidence.

Resolving `-che-6fee5a-` directly (`get_deployment` by hostname) shows it belongs to
`checkout-square-payments`, a branch from well before this round, frozen at commit `a20c9210`.
Diffing that commit's `route.ts` against current HEAD returns **zero differences** — byte-
identical — and `git merge-base --is-ancestor` confirms it predates and is an ancestor of the
current branch. So this frozen deployment is running the exact same webhook logic as round5
today, against the same staging Supabase database, which is why it's able to verify the signature
and process events correctly even though nothing has redeployed that branch recently.

**Net effect: the webhook pipeline is very likely actually working**, just via an old, easy-to-
orphan deployment rather than a deliberately-chosen one — see section 8 for the one remaining
check (DB-level persistence) and why this session still can't finish that check itself.

**Deliberately not changed this round**: `SQUARE_WEBHOOK_NOTIFICATION_URL` was left as-is. Given
section 8's finding that the current setup is demonstrably delivering and signature-verifying
successfully right now, changing only the Vercel side of this pair without also updating the
Square Dashboard subscription URL would break a currently-working flow, not fix a broken one —
the two must move together, and only the owner can change the Dashboard side. This is a judgment
call (durability over urgency), not a limitation; see section 8 for the reasoning in full.

## 4. Targeted refund verification — prepared, not yet executable

This app **never calls Square's own refund API** (`route.ts`'s own comment: "This app never calls
Square's refunds API; it only reflects a refund that already happened via Square's own
dashboard/API"). Refunds are always initiated on Square's side (Dashboard or direct API call by
someone with Square credentials) and this app only *passively records* the resulting
`refund.created`/`refund.updated` webhook. That means:

- This session cannot initiate a test refund itself — no refund-initiation code exists anywhere in
  this app to call, and this session has no direct Square API credentials (the real
  `SQUARE_ACCESS_TOKEN` is a Vercel "sensitive"-type secret, confirmed unreadable by anyone via API
  per `docs/ROUND-7-PROGRESS.md`'s earlier finding).
- **The test plan, ready for whoever has Square Dashboard/API access**: issue a partial Sandbox
  refund against either `MO-LFDUBELX` or `MO-D7CPMLYF` (both real, already-paid Sandbox orders
  from this round) via Square's Dashboard. Once done, this session can check: (a) Vercel runtime
  logs for a `/api/webhooks/square` hit, (b) whether the admin order page for that reference now
  shows a non-zero refunded amount, as real, observable evidence — not assumed.
- **This test is not meaningful until the webhook delivery question in section 3 is resolved**
  first — testing refund recording against a webhook path that isn't delivering anything yet would
  just reproduce the same zero-delivery result for an unrelated reason, muddying rather than
  clarifying the result.

Existing, already-passing coverage (not repeated this round, per the standing "don't re-run
settled audits" discipline): `refundTracking.pglite.test.ts` proves the refund-recording logic
itself — partial refunds, double-refund prevention, idempotent retries, out-of-order
`refund.created`/`refund.updated` delivery — against a real Postgres instance. That logic is sound;
what's unverified is only whether a real webhook ever reaches it in this environment.

## 5. Branch reconciliation — already satisfied, re-confirmed, no new action

Already established this round (`docs/ROUND-7-PROGRESS.md` section 5): `round5/
functional-completion-and-pricing-integrity` is a strict superset of both `master` and
`release/storefront-candidate`, zero divergence, confirmed via `git merge-base`. Re-checked just
now — still true, nothing has changed. **No further branch reconciliation work is needed.**

## 6. Payment-ready production release candidate

The release candidate is the current tip of `round5/functional-completion-and-pricing-integrity`:
**commit `9a947eb`** (as of this writing). This branch already contains every commit from `master`
and `release/storefront-candidate`, plus this round's checkout fix and all prior rounds' work —
it is deployable to Production as-is from a code standpoint. What's **not yet satisfied** before
it could actually be promoted and have payments enabled, per the already-established 12-step
sequence (`docs/ROUND-6-RELEASE-PLAN.md`):

- Production database migrations `010`-`029` are **not applied to Production** (only applied to
  staging so far: `010`, `011`, `028` — see section 7 below for the full batch).
- The webhook delivery question (section 3) is unresolved.
- `CHECKOUT_DISABLED=true` remains correctly set on Production and must stay that way until every
  prior step is genuinely done and the owner gives the second, separate, explicit authorization
  named in the release plan's step 10 — not touched this round, per the owner's own explicit
  instruction to keep it disabled.

## 7. Production migration batch — prepared, dependency-ordered, ready for staging rehearsal then promotion

Current real state, confirmed directly against both databases this round (not assumed):
**staging** has `010`, `011`, `028` applied (each independently confirmed via either the owner's
direct dashboard check or a live runtime-error signature). **Production** has nothing past the
`001`-`009` batch. The full batch Production eventually needs, in dependency-respecting order
(unchanged from `docs/ROUND-6-RELEASE-PLAN.md`'s analysis, restated here with the `010`/`011`/
`028` staging status folded in):

| # | Migration | Staging status | Depends on |
|---|---|---|---|
| 010 | `chit_chats_shipping_quotes` | **Applied** (dormant code path, zero functional risk either way) | — |
| 011 | `checkout_attempt_id` | **Applied** | — |
| 012 | `scope_payment_reconciliation_to_in_flight_attempt` | Not yet applied | 011 |
| 013 | `scope_payment_reconciliation_by_idempotency_key` | Not yet applied | 012 |
| 014 | `order_fulfillment_status` | Not yet applied | — |
| 015 | `order_shipping_quote` | Not yet applied | — |
| 016 | `square_order_creation_claim` | Not yet applied | — |
| 017 | `fulfillment_transition_flag` | Not yet applied | 014 |
| 018 | `fulfillment_notification_outbox` | Not yet applied | 017 |
| 019 | `postage_purchase_claim` | Not yet applied | 015 |
| 021 | `refund_tracking` | Not yet applied | — |
| 022 | `maple_order_square_id_indexes` | Not yet applied | — |
| 023 | `refund_idempotency_by_square_refund_id` | Not yet applied | 021 |
| 024 | `rate_limit_bucket` | Not yet applied | — |
| 025 | `form_submission_idempotency` | Not yet applied | — |
| 026 | `refund_notification_retry` | Not yet applied | 023 |
| 029 | `order_line_supplier_reference` | Not yet applied | — |
| 020 | `pin_function_search_path` | Not yet applied | **last** — pins `search_path` on whichever payment/fulfillment functions exist by that point, must run after all function-creating migrations above |
| 027 | `revoke_public_rls_auto_enable` | Not yet applied | **none — separate decision point**, needs its own explicit go-ahead distinct from the rest of this batch (defensive hardening only, zero functional risk, see the file's own header) |
| 028 | `order_notes` | **Applied** (this round, by the owner directly) | — |

**Next concrete step for this batch**: apply `012` through `026` and `029` to **staging** first (in
the order above), verify each against real staging data, then promote the entire `010`-`029` set
to **Production** together in the same order — `027` excluded from the routine run pending its own
separate approval. This session cannot apply any of these itself (same staging-access gap as
before — Supabase MCP connector doesn't yet see `mapleimprint-staging`), so this is prepared and
ready to hand off, not executed.

## 8. Owner's direct Dashboard check (2027-01-02) — answers to the 5 verification questions

The owner checked Square's Dashboard directly and reported: subscription "Maple Imprint -
Staging Payments," **Enabled**, API version `2026-09-16`, notification URL
`https://mapleimprint-redesign-git-che-6fee5a-zaberali855-2993s-projects.vercel.app/api/webhooks/square`,
subscribed to `payment.created`/`payment.updated` only — **no refund events subscribed**.

**1. Does this URL point to an outdated branch?** Yes, confirmed. It is not round5's current
alias. Checked one known candidate directly (`checkout-recovery-round3`, which produced real
orders in an earlier round) — its actual alias is `-che-c69dde-`, a *different* hash suffix, so
it isn't that branch either. The `-che-6fee5a-` alias belongs to some third, now-unidentified
branch starting with "che" from an earlier round. Pinning its exact name would require paging
through this project's full multi-month deployment history (the recent window checked — 100+
deployments — is entirely `round5/...`); not worth the cost here since the practical answer is
unaffected either way: **whichever branch it is, it is not the one under active testing.**

**2. Exact URL to replace it with**: `https://mapleimprint-redesign-git-rou-03bbc8-zaberali855-2993s-projects.vercel.app/api/webhooks/square`
— confirmed directly as round5's current stable alias via `get_deployment` on its latest
deployment (`dpl_fCw6F2fCk4awu6X5djgrjNAQx35c`, commit `e311d4e`).

**3. Does Vercel deployment protection block Square from reaching the endpoint?** No — checked
directly via `get_project`: `passwordProtection.enabled: false`, `ssoProtection.enabled: false`,
`trustedIps.enabled: false` project-wide. This rules out deployment protection as a cause, for
either the old URL or the new one. Whatever was blocking delivery, it isn't this.

**4. Does `SQUARE_WEBHOOK_NOTIFICATION_URL` match the Dashboard's configured URL?** Yes, exactly
— both are the same stale `-che-6fee5a-` value. The env var and the Dashboard agree with each
other; they're just both pointed at the wrong deployment for testing on round5. Updating the
Dashboard to the `-rou-03bbc8-` URL above, without also updating
`SQUARE_WEBHOOK_NOTIFICATION_URL` to match, would break signature verification again (the route
checks the notification URL value against what's configured in this app, per item 2 of the
original webhook review) — **both need to change together**, whoever has write access to each.

**5. Which event types does the implementation actually support?** `payment.created`,
`payment.updated`, `refund.created`, `refund.updated` — confirmed from the route's own code.
**The current subscription is missing `refund.created` and `refund.updated` entirely** — a
second, independent gap from the URL mismatch: even after fixing the URL, refund webhooks still
won't arrive until these two event types are added to the subscription.

## 10. Owner's real Square Dashboard delivery log (2027-01-02) — 7-point follow-up

The owner independently checked Square's webhook delivery log (not just the subscription
config) and found 35 real deliveries, all HTTP 200, including a `payment.updated` event
(`2ddb8470-c77c-3868-ab9b-50ab12568f5f`) at 2027-01-01 00:25:05 UTC. Answers below; the
"zero-delivery" framing in section 3's original text was wrong and is struck through there.

**1. Which deployment/branch owns this URL?** `checkout-square-payments`, deployment
`dpl_EftWZjCdtmye5P2qokJCyZ7c2h2w`, commit `a20c9210` — resolved directly by querying Vercel for
that exact hostname, not guessed. It is a much older branch than round5, frozen since before this
round started (no new deployments since).

**2. Correlate the event ID/timestamp with Vercel logs and the two real orders.** The event
(00:25:05 UTC) lands almost immediately after round5's own real checkout retest: that CI run's
deployments were created at 00:23:30 UTC (commit `b5d7fa2`) and 00:26:02 UTC (commit `9a947eb`,
the retest itself) — a ~1-2 minute gap is exactly what real async Square webhook delivery looks
like. This is almost certainly the real confirmation for one of `MO-LFDUBELX`/`MO-D7CPMLYF`.
Vercel's own runtime logs for that deployment show **nothing** in this window — but that's
expected, not contradictory: confirmed by re-reading the route that its success path
(`return NextResponse.json({ ok: true })`) contains no logging statement at all. Only the
failure branches (`console.error` on missing config, bad signature, or insert failure) produce
log output. Absence of logs cannot distinguish "never arrived" from "arrived and succeeded
silently" for this route — only the database can.

**3. Was it actually processed and persisted, not just acknowledged?** Still genuinely unverified
— this is the one thing this session cannot check directly: the staging Supabase project
(`mapleimprint-staging`) still isn't visible to the connected account (re-confirmed just now,
`list_projects` returns the same 4 unrelated projects as every prior check this round). The old
deployment's code is byte-identical to current HEAD (verified via `git diff`/`git merge-base`),
so if it ran, it ran the same logic round5 would have. **Exact query for the owner to run** (same
proven pattern as the `orderNotes` fix — read-only, safe):
```sql
select "squareEventId", "eventType", "receivedAt"
from "ProcessedWebhookEvent"
where "squareEventId" = '2ddb8470-c77c-3868-ab9b-50ab12568f5f';
```
One row back confirms real persistence. Zero rows back would mean Square's 200 was somehow not
backed by a successful DB write — which the code as read makes very unlikely (a `{ok:true}`
response only happens after either a successful insert or a caught `23505` duplicate; every
insert failure path returns a 5xx instead), but only the query settles it.

**4. Does the URL need replacing?** Not urgently — it is demonstrably working right now. It is,
however, fragile: it depends on an abandoned branch's frozen deployment continuing to exist
indefinitely and continuing to share the project's global (non-branch-scoped) Preview env vars.
Recommend pointing the Dashboard subscription at round5's own current alias
(`-rou-03bbc8-`, from section 3) as a deliberate, durable choice once convenient — but this is a
hygiene improvement, not an active-breakage fix.

**5. Exact refund events supported**: `refund.created`, `refund.updated` — confirmed directly
from `route.ts`. Restating the still-open, independent gap from section 8: the Sandbox
subscription only has `payment.created`/`payment.updated` enabled; refund events are not
subscribed at all, so no refund test can succeed until the owner adds both in the Dashboard.

**6. Independently resolve any necessary Vercel configuration changes.** None made. The one
Vercel-side change available to this session (editing `SQUARE_WEBHOOK_NOTIFICATION_URL`) is not
independently useful — per item 4, it must move in lockstep with the Square Dashboard's
subscription URL, which only the owner can edit, or the currently-working flow breaks instead of
improving. Making a unilateral half-change here would trade a working-but-fragile setup for a
guaranteed-broken one, which is worse than leaving it alone pending the owner's own Dashboard
edit.

**7. Continue resolving production payment dependencies.** No new items beyond what sections 5-7
already prepared (branch reconciliation done, production migration batch dependency-ordered and
ready for staging rehearsal, release candidate identified as round5's current HEAD). The one
remaining blocking unknown for payments specifically is item 3 above (DB persistence
confirmation) — everything past that point is already queued and described in this document.

## 12. Owner-authorized Vercel config sync, 2027-01-02 — actions actually taken

The owner updated the Square Sandbox Dashboard subscription (URL → `-rou-03bbc8-`, added
`refund.created`/`refund.updated`) and explicitly authorized syncing Vercel and redeploying.
Done, directly, this session:

1. **`SQUARE_WEBHOOK_NOTIFICATION_URL` (Preview, env id `Vu6vPQlvWfapF883`) edited** to
   `https://mapleimprint-redesign-git-rou-03bbc8-zaberali855-2993s-projects.vercel.app/api/webhooks/square`
   — now matches the Dashboard exactly. Confirmed via `filter_project_envs` that this var has no
   `gitBranch` scoping, so it's project-wide across all Preview deployments, not just round5.
2. **Triggered a fresh deployment** of round5's current HEAD (`gitSource` against
   `round5/functional-completion-and-pricing-integrity`, commit `1269f50`) — necessary because
   Vercel functions get env vars baked in at deploy time; the previously-running deployment would
   have kept serving the *old* URL value indefinitely otherwise. New deployment
   `dpl_Gy1Ct99JDeBJ9PHJpZK6aEuAtno4`, confirmed `READY`, confirmed aliased to the same
   `-rou-03bbc8-` URL (Vercel's branch alias always follows a branch's latest deployment, so no
   separate alias action was needed).
3. **Triggered one fresh real Sandbox checkout** (`gh workflow run e2e-playwright.yml`,
   `e2e/uat/liveAcceptance.spec.ts`, `preview_url` pinned to the now-redeployed `-rou-03bbc8-`
   URL) — this is not a repeat of the earlier unrelated pass; it specifically exercises the
   webhook config that just changed, which has never been tested. Run
   `53199490874`, watched in the background; result recorded in section 13 once it lands.

**Not done, and why**: a real Sandbox **refund** test. This app has no refund-initiation code or
Square API credentials available to this session (`SQUARE_ACCESS_TOKEN` is a Vercel "sensitive"
var, write-only by platform design, confirmed earlier this round) — refunds can only be initiated
from Square's own Dashboard or API by whoever holds those credentials. This is the one piece of
"execute real Sandbox payment and refund tests" this session cannot do itself; see section 4 for
the refund-test plan ready for whoever performs it.

## 13. Fresh checkout/webhook retest result (run 53199490874)

Ran against the just-redeployed `dpl_Gy1Ct99JDeBJ9PHJpZK6aEuAtno4` (corrected webhook URL baked
in). **14/14 passed on both Desktop Chrome and Mobile Chrome** — two new real Square Sandbox
orders created: `MO-8NX4XYTM` (Desktop, order created 2027-01-01T21:07:24Z) and `MO-2RCVNQEH`
(Mobile, 2027-01-01T21:07:38Z). Checkout itself is unaffected by the webhook change, as expected
(order creation/payment confirmation happen synchronously regardless of webhook delivery).

Checked `get_runtime_errors` and `get_runtime_logs` for this deployment across the run's time
window (21:06-21:15 UTC): **zero errors, zero log lines** — which, per section 3/10's finding
that this route's success path logs nothing, is consistent with success but doesn't positively
prove it arrived. Same structural limit as before: this route gives no visible signal on a clean
run, and this session still has no staging DB or Square Dashboard access to check further.

**Genuinely the only remaining step, and it needs the owner**: check Square's Sandbox webhook
delivery log for these two new orders (should appear within a minute or two of the timestamps
above, same as the previous round's ~2-minute gap) and confirm they show HTTP 200 **from the new
`-rou-03bbc8-` URL** specifically (not the old `-che-6fee5a-` one) — that's the one piece of
evidence that closes out item 4 of the owner's directive ("verify webhook delivery"). The earlier
read-only SQL query (section 10, item 3) still stands for confirming DB-level persistence of any
of these events whenever convenient.

## 14. Historical persistence closed; owner's Dashboard subscription now fully correct (2027-01-02)

The owner ran section 10/13's SQL query directly and got back exactly the predicted row
(`squareEventId 2ddb8470-c77c-3868-ab9b-50ab12568f5f`, `eventType payment.updated`, `receivedAt
2027-01-01 00:25:05.580615+00`) — **closes the historical webhook-persistence question for
good**: the earlier 200 response really was a successful, durable write, not just an
acknowledgment. The owner also updated the Square Sandbox subscription to the new
`-rou-03bbc8-` URL directly and enabled all four supported event types
(`payment.created`/`payment.updated`/`refund.created`/`refund.updated`) — this fully matches
what this session independently synced on the Vercel side in section 12, so both halves of the
pipeline now agree.

**Still open, from section 13**: whether Square actually delivered (and this app persisted) the
webhook for the two *new* orders (`MO-8NX4XYTM`, `MO-2RCVNQEH`) created against the corrected URL.
Query for the owner, covering the whole retest window:
```sql
select "squareEventId", "eventType", "receivedAt"
from "ProcessedWebhookEvent"
where "receivedAt" >= '2027-01-01 21:06:00+00'
order by "receivedAt" asc;
```
Two or more rows back (beyond the one already-confirmed historical row, which predates this
window) closes out "verify the new webhook destination" for the payment side completely.

**Refund verification — still the one task only the owner (or Square Dashboard/API access) can
do**: this app has no refund-initiation code of its own, and no Square API credentials are
available to this session. Now that all four event types are subscribed, the test is fully
executable on the owner's end: open Square's Sandbox Dashboard, find the payment for any of the
four real test orders this round (`MO-8NX4XYTM`, `MO-2RCVNQEH`, `MO-LFDUBELX`, `MO-D7CPMLYF`),
issue a partial refund, and this session will check for the resulting webhook
(`ProcessedWebhookEvent` row with `eventType refund.created`/`refund.updated`) and the order's
`refundedCents` reconciliation once it's done.

## 15. Migration batch: backups and rollback coverage (per the owner's item 6)

Checked every migration file in `supabase/migrations/` for a rollback comment (not assumed — a
plain grep across all 30 files). Found one real gap **within the batch actually pending for
Production** (`012`-`029`): `014_order_fulfillment_status.sql` had none — added one this round,
matching the established style (drops the new table/columns/function, restores 013's original
5-parameter `mark_order_paid_and_sync_attempt` in place). Every other file in the `012`-`029`
pending batch already had rollback instructions from earlier rounds. (`001`-`006`, `008`, `009`
also lack them, but those are original/long-applied migrations, already live on every
environment including Production — rollback there is a lower-priority historical gap, not
something blocking this batch.)

**Verified backups**: still genuinely open — `docs/ROUND-6-OWNER-CHECKLIST.md` item 1 ("confirm
encrypted automatic backups are enabled on the Production Supabase project's Backups page") was
never confirmed done in any doc this session can find. This is a Supabase Dashboard setting this
session cannot check or change (no write access to Production Supabase settings, and reading
backup configuration isn't exposed through the available tools) — needs the owner to confirm
directly before any Production migration batch runs, per that checklist item's own reasoning
(irreversible migrations should never run without a confirmed recent backup).

**Dependency checks**: already complete and unchanged — section 7's ordered table
(`010`/`011`/`028` staging-confirmed; `012`→`013`, `014`→`017`→`018`, `015`→`019`,
`021`→`023`→`026`, `020` last, `027` separate) is the full dependency accounting for this batch.

## 16. Fresh webhook destination: closed (2027-01-02)

The owner's Supabase query for the retest window (section 14) returned 6 new rows — 2
`payment.created`, 4 `payment.updated` — all between 21:07:28 and 21:08:45 UTC. **Correlation,
as requested:** 6 events across 2 orders (`MO-8NX4XYTM`, `MO-2RCVNQEH`) is 1 `payment.created` +
2 `payment.updated` per order, which matches Square's normal pattern for a Sandbox card payment
(created once on authorization, updated once on completion, and typically once more on final
settlement) — nothing anomalous. Both land inside the run's 21:07:24-21:07:49Z window from
section 13 almost exactly, with the same few-second-to-~1-minute delivery lag as every prior
real test this round. I don't have the individual event IDs (the owner's query returned
aggregate counts, not full rows) to name which event belongs to which order specifically, but
the count, timing, and type distribution together leave no real ambiguity: this is both orders'
real payment confirmations, delivered to the corrected `-rou-03bbc8-` destination, fully
persisted. **The payment side of the webhook investigation is closed.** No further checkout or
webhook-delivery retests planned, per the owner's explicit instruction.

## 17. Final status against the existing 12-step release sequence (`ROUND-6-RELEASE-PLAN.md`)

Not a new sequence — mapping this round's real progress onto the one already governing Production
release, so "prepare live payment activation" means something concrete rather than restating it:

| # | Step | Status |
|---|---|---|
| 1 | Verify encrypted backups | **Owner checking now** (per their latest message) |
| 2 | Confirm GST/HST registration | Still open — no confirmation recorded anywhere this round found |
| 3 | Migration staging rehearsal (`012`-`029` excl. `027`) | Still blocked — same staging Supabase write-access gap as every prior check this round; prepared and dependency-ordered (section 7), not executed |
| 4 | Sandbox payment/refund/webhook verification | Payment + webhook: **done** (sections 13/14/16). Refund: **owner executing now** |
| 5 | Resend/Chit Chats production-readiness | Untouched this round — pre-existing item from `ROUND-5B-OWNER-ACTIONS.md`, out of this round's payments-only scope |
| 6 | Owner authorization for the migration batch | Not yet given |
| 7 | Apply approved migrations to Production | Blocked on 3 and 6 |
| 8 | Deploy branch to Production, `CHECKOUT_DISABLED` still `true` | Not done — blocked on above |
| 9 | Production smoke test (checkout still disabled) | Not done |
| 10 | Second owner authorization, specifically to enable checkout | Not given |
| 11 | Flip `CHECKOUT_DISABLED` | Not done — correctly, per explicit instruction |
| 12 | Monitoring/rollback readiness | Doc exists (`deployment-and-rollback-procedure-2026-12-22.md`), unchanged, still current |

**What this session can still move independently, right now, without new owner input**: nothing
on this list — every remaining item is either an owner action already in motion (1, 4's refund
half) or blocked on the same staging-access gap this round already surfaced repeatedly (3, and
everything downstream of it). Flagging this plainly rather than manufacturing adjacent work, per
the standing instruction to stay exclusively on payments and not start an unrelated round.

## 19. Dashboard correction, refund test evidence, and a credential exposure (2027-01-02)

**Config reconfirmed byte-for-byte.** `SQUARE_WEBHOOK_NOTIFICATION_URL` (Preview) decrypts to
exactly `https://mapleimprint-redesign-git-rou-03bbc8-zaberali855-2993s-projects.vercel.app/api/webhooks/square`
— matches the owner's saved Dashboard value exactly. `SQUARE_WEBHOOK_SIGNATURE_KEY`'s
`createdAt`/`updatedAt` are identical (never edited since creation) — combined with every
delivery this round verifying successfully both before and after the URL change, this is strong
evidence the signing key is correct and was never the issue; the earlier missing-events problem
was purely the subscription's event-type list, as the owner's own investigation found.

**Structured success logging added** (`src/app/api/webhooks/square/route.ts`): every request now
logs `{ eventId, type, action }` just before returning, where `action` is one of "payment marked
paid" / "payment completed, no matching order" / "payment not completed yet (status: ...)" /
"refund recorded" / "refund completed, no matching order" / "refund not completed yet (status:
...)" / "duplicate delivery, acknowledged". Deliberately excludes the raw payload and any
internal DB id. All 6 existing route tests still pass unchanged. Deployed
(`dpl_CjJZ3rBiQxQhwrooTKXWyWEhnmdQ`, confirmed `READY`, same `-rou-03bbc8-` alias) — future
verification can now read Vercel's own log viewer instead of requiring a SQL query every time.

**Refund test result — a real gap found, not yet a clean pass.** The owner's CA$1.00 partial
Sandbox refund (22:00:27 UTC, HTTP 200, status `PENDING`) produced one persisted
`payment.updated` event at 22:00:33 UTC — **but the dedicated `refund.created`/`refund.updated`
events did not fire for this specific refund**, because the Sandbox subscription still only had
`payment.created`/`payment.updated` enabled at the moment this refund was issued (the owner's own
finding, confirmed by them fixing the subscription immediately after). Two separate reasons this
test isn't yet a full pass of the refund path:
1. The refund-specific webhook was never actually exercised against this app's
   `recordRefundAndNotify` code — only the payment side's `markOrderPaidAndNotify` repair path ran
   (harmlessly, since the order's already `PAID`).
2. Even with `refund.created`/`refund.updated` enabled, `route.ts` only acts on
   `refund.status === "COMPLETED"` (line 111) — a `PENDING` refund, which is Square Sandbox's
   normal async settlement behavior, would correctly do nothing yet. The refund needs to reach
   `COMPLETED` (via a follow-up `refund.updated`) before `recordRefundAndNotify` and the order's
   `refundedCents` reconciliation can be checked.

**Fresh refund test, prepared**: now that all four events are subscribed, a new partial refund
against a *different* Sandbox transaction will be a clean test of the actual refund path. Owner
has 4 real orders available from this round: `MO-8NX4XYTM`, `MO-2RCVNQEH`, `MO-LFDUBELX`,
`MO-D7CPMLYF` — any one not already refunded. Once issued, this session will check for: (a) a
`refund.created` row in `ProcessedWebhookEvent`, (b) a follow-up `refund.updated` once status
reaches `COMPLETED`, (c) `recordRefundAndNotify` actually ran (idempotency note: it keys on
`refund.id`, not the outer event id, so both events settling the SAME refund to `COMPLETED` is
expected and must still only record once — `refundTracking.pglite.test.ts` already proves this
against a real Postgres instance), and (d) the order's `refundedCents` reflects the real amount.

**Credential exposure — Sandbox `SQUARE_ACCESS_TOKEN` shown in screenshots.** Treating this as a
real exposure requiring rotation, not a paperwork item, even though it's Sandbox-only (lower
blast radius than a Production credential, but still live and usable against the real Sandbox
account until rotated). Coordinated rotation plan, split by who can safely do each step:

1. **Owner, in Square's Developer Dashboard**: regenerate/rotate the Sandbox Access Token for the
   affected application (Sandbox credentials page) — this immediately invalidates the exposed
   token.
2. **Owner, directly in Vercel's dashboard** (Settings → Environment Variables →
   `SQUARE_ACCESS_TOKEN`, Preview target, id `r8nGsJwBN2wUgxZ1`): paste the new token value there
   themselves. Deliberately not asking the owner to paste the new secret value into this
   conversation — this session won't request or print credentials, and Vercel's own dashboard is
   the correct place for a secret to enter the system, not a chat message.
3. **This session, once step 2 is confirmed done**: trigger a fresh redeploy (same pattern as
   sections 12/this section) so the new token is actually baked into a running deployment — this
   part needs no knowledge of the secret's value, only confirmation it was updated.
4. **Verification**: one more real Sandbox checkout after redeployment, confirming the new token
   authenticates correctly with Square (a wrong/old token would show as an immediate Square API
   auth failure in the checkout flow, not a silent success).

Not touched without the owner's go-ahead on step 1/2: this session did not and will not attempt
to set `SQUARE_ACCESS_TOKEN` itself, since doing so would require either generating a value it
has no authority to generate or asking for one in chat, both of which this plan deliberately
avoids.

## 21. Refund retest result: a real defect found, not a clean pass (2027-01-01 22:30-22:31 UTC)

The owner's fresh CA$1.00 partial refund (refund id
`e0NLxfDzLTCwFa1Ydt6Znh4G7bcZY_XX36zoeNBeYSjBYcplUqASjmVDf4FUqKF8Yl0smi9db`, Square order
`dAGdurxqrfK8PU2kwfvjaoWVPg4F`) generated exactly the webhook traffic expected — but surfaced a
real, previously-invisible bug. Evidence, read directly from Vercel's log viewer using this
round's new structured logging (section 19):

| Time (UTC) | Event ID | Type | Outcome |
|---|---|---|---|
| 22:31:00.379 | `005d4689...` | `refund.created` | not completed yet (status: PENDING) — correct, no action expected |
| 22:31:00.434 | `4cff5dfd...` | `refund.updated` | action logged "refund recorded" — **but the underlying RPC failed** |
| 22:31:00.596 | `59641fbd...` | `payment.updated` | "payment marked paid" — harmless idempotent re-confirmation, order was already PAID |
| 22:31:04.443 | `4cff5dfd...` (same id) | `refund.updated` | "duplicate delivery, acknowledged" — outer dedup correctly caught Square's redelivery of the same event |
| 22:31:06.929 | `65faaf63...` | `refund.updated` | action logged "refund recorded" — **a genuinely different event id, same underlying refund, RPC failed again** |

**Item 1 (inspect logs): done, above.** **Item 2 (signature verification): confirmed clean** —
every event reached past signature verification (no 401s anywhere in this window); the
permissions failure below is unrelated to signing. **Item 3 (does refund reach COMPLETED):
confirmed yes** — two independent events (`4cff5dfd`, `65faaf63`) both carried
`refund.status === "COMPLETED"` (the "not completed yet" branch only fires otherwise).

**Items 4-6 cannot be confirmed as passing, because they didn't actually happen.** Checking
`get_runtime_errors` for the same window surfaced the real cause, invisible until this round's
logging existed to expose it:
```
[checkout] record_order_refund failed: {
  code: '42501', message: 'permission denied for table ProcessedSquareRefund',
  hint: 'Grant the required privileges to the current role with:
         GRANT INSERT ON public."ProcessedSquareRefund" TO service_role;'
}
```
`service_role` was never explicitly granted any privilege on `"ProcessedSquareRefund"`
(`023_refund_idempotency_by_square_refund_id.sql` creates the table and enables RLS but, unlike
every function in this schema, never adds an explicit `grant ... to service_role` — the same
gap already found earlier this round against `RateLimitBucket`, confirming a real pattern, not a
one-off). `recordRefundAndNotify` catches this error and returns silently
(`fulfillOrder.ts:399-402`), so the webhook still answers Square with `200` — **the refund was
correctly verified and "processed" at the HTTP layer, but never actually recorded**. Because the
failure happened at the very first statement inside `record_order_refund` (the claim insert,
before the exception handler that only catches `unique_violation`), the whole RPC aborted with
nothing committed — so item 5 (duplicate-increment protection) is **not actually proven**: both
deliveries failed identically, which trivially prevents double-counting for the wrong reason
(total failure, not the idempotency logic working), and item 6 (not over-marking as fully
refunded) likewise never got exercised — the order's `status`/`refundedCents` are presumably
completely unchanged from before this test, not correctly partially-refunded.

**Fix prepared**: `supabase/migrations/030_grant_service_role_table_privileges_for_refund_and_rate_limit.sql`
(new file, committed) grants `select, insert, update` on both `ProcessedSquareRefund` and
`RateLimitBucket` to `service_role` — purely additive, touches no data or existing structure.

**Exact SQL for the owner to run directly on staging now** (same pattern as every prior direct
fix this round), to unblock re-testing without waiting for a full migration-batch pass:
```sql
grant select, insert, update on public."ProcessedSquareRefund" to service_role;
grant select, insert, update on public."RateLimitBucket" to service_role;
```
(No `NOTIFY pgrst, 'reload schema'` needed afterward — unlike the `orderNotes` fix, this changes
Postgres privileges, not PostgREST's schema cache; privilege checks are evaluated live on every
query, not cached.)

**After applying that**: a fresh refund test (same as prepared in section 19 — any of the 4 real
orders not yet refunded) should now show a clean pass: `record_order_refund` committing
successfully, `ProcessedSquareRefund` gaining exactly one row per distinct `squareRefundId`
regardless of how many webhook events reference it, and the order's `refundedCents`/`status`
updating exactly once to the real refunded amount. Verification query for the owner once a new
test is run:
```sql
select "squareRefundId", "orderId", "refundedCents", "applied", "notifiedAt"
from "ProcessedSquareRefund"
order by "createdAt" desc
limit 5;

select "reference", "status", "totalCents", "refundedCents", "squareOrderId", "squarePaymentId"
from "MapleOrder"
where "squareOrderId" = '<the Square order id from the new test>';
```

**Not a clean pass — disclosed plainly, per the explicit instruction not to declare this passed
without sufficient evidence.**

## 22. Systematic grant audit, silent-failure fix, and regression tests (2027-01-02)

Per the owner's explicit instruction not to repeat manual refund tests until the same root cause
was fixed systematically, not just for the two tables already proven broken.

**Item 1 — migration 030 confirmed matching what the owner ran.** The two `GRANT` statements in
`030_grant_service_role_table_privileges_for_refund_and_rate_limit.sql` are byte-for-byte what was
given to the owner and what they ran ("Success. No rows returned.").

**Item 2 — systematic audit, all payment/refund/webhook/checkout/rate-limiting tables.** Every
table-creating migration in `supabase/migrations/` was checked for explicit `service_role` grants.
None of `002` (MapleOrder, MapleOrderLine, PaymentAttempt, ProcessedWebhookEvent), `010`
(ChitChatsShippingQuote), `014` (MapleOrderFulfillmentEvent), or `015` (MapleOrderShippingQuote)
ever added one either — the identical gap already found against `023`/`024`, just not yet proven
to fail live. (Out of scope, by the owner's own stated scope: `QuoteRequest`/`QuoteRequestLine`
(003) and `Asset` (004) serve the quote wizard; `FormSubmissionIdempotency` (025) serves the
contact/appointment forms — none are payment, refund, webhook, checkout, or rate-limiting tables.)

New migration `031_systematic_service_role_table_grants.sql` grants each table exactly the verbs
its own code (REST calls or the SQL inside this schema's RPC functions) actually uses — checked
against source, not assumed; see the migration's own header for the per-table reasoning. One
real mistake was caught and fixed before shipping: an early draft also revoked `RateLimitBucket`'s
unused-looking `select` grant from migration 030, on the theory that `check_rate_limit()` only
inserts/updates. That's wrong — `insert ... on conflict (...) do update set count = count + 1
returning count` genuinely requires `select` in Postgres (the `DO UPDATE` clause reads the
existing row), and revoking it breaks the function. Caught by the new regression test below before
it reached staging; migration 031 leaves that grant alone and documents why.

**Item 3 — silent error handling fixed in both `recordRefundAndNotify` and
`markOrderPaidAndNotify`.** Both previously caught their core RPC call's error and returned `void`
either way — the exact reason the webhook route could answer Square `200` even when the durable
write genuinely failed. Both now return `{ durableWriteOk: boolean }`
(`src/lib/checkout/fulfillOrder.ts`). The synchronous `/api/checkout/pay` caller
(`markOrderPaidAndNotify`) deliberately ignores this return value — unchanged behavior there is
intentional: a customer who has already been charged by Square must never see a decline-shaped
error just because a follow-up DB write hit a transient issue; that path already has its own
safety net (the webhook will retry this same transition later).

**Item 4 — `ProcessedWebhookEvent` no longer blocks legitimate retries.** New migration
`032_webhook_event_processed_successfully.sql` adds a `processedSuccessfully` column (existing
rows backfilled to `true` — they really did succeed; new rows default `false` until explicitly
marked). `src/app/api/webhooks/square/route.ts` now checks this flag on a unique-constraint hit:
a row already marked `true` is a genuine duplicate (200, no reprocessing); a row still `false` is a
previously-failed delivery and is deliberately reprocessed, not swallowed. On a genuine durable-
write failure the route now returns `502` (so Square has a real reason to redeliver) instead of
`200`, and leaves the flag unset. Duplicate *financial* processing during a reprocess is still
prevented by the unrelated, already-existing atomic claims inside `record_order_refund()` /
`mark_order_paid_and_sync_attempt()`, keyed on `squareRefundId`/`squareOrderId` — this flag only
governs whether the route attempts reprocessing at all, not whether a second attempt could
double-apply money.

**Item 5 — reconciliation for the one known previously-failed refund.** The 2027-01-01T22:30:54Z
test refund (`e0NLxfDzLTCwFa1Ydt6Znh4G7bcZY_XX36zoeNBeYSjBYcplUqASjmVDf4FUqKF8Yl0smi9db`, Square
order `dAGdurxqrfK8PU2kwfvjaoWVPg4F`, CA$1.00, partial) is real and COMPLETED on Square's side but
was never recorded, and — because the route answered Square `200` at the time — Square has no
reason to ever redeliver it on its own. This does **not** call Square's refund API again; it only
catches our own bookkeeping up to what Square already did, using the exact same idempotent,
already-existing function this round's own refund-tracking tests cover:
```sql
-- Run ONCE, after migrations 031 and 032 are applied. Idempotent by construction --
-- record_order_refund()'s own claim on squareRefundId means running this twice is a safe no-op,
-- not a double-refund.
select * from record_order_refund(
  o.id,
  100,
  (o."refundedCents" + 100) >= o."totalCents",
  'e0NLxfDzLTCwFa1Ydt6Znh4G7bcZY_XX36zoeNBeYSjBYcplUqASjmVDf4FUqKF8Yl0smi9db'
)
from "MapleOrder" o
where o."squareOrderId" = 'dAGdurxqrfK8PU2kwfvjaoWVPg4F';
```
This reconciles the financial record only — calling the function directly in SQL skips the owner-
notification email `recordRefundAndNotify` would normally send. Since this is a Sandbox test
transaction, that's fine; it is not a substitute for the app's real-time webhook path on a genuine
Production refund. **Open question for the owner, not assumed**: the *first* refund test
(CA$1.00, status `PENDING` at 2027-01-01T22:00:27Z) was never given a refund ID in any message to
this session, and predates the refund-event subscription fix — whether it later settled to
`COMPLETED` and whether Square ever attempted a `refund.*` delivery for it is unknown here. If the
owner can find its refund ID in the Square Dashboard's refund history, the same reconciliation
pattern above applies to it too; not assumed or fabricated without that ID.

**Item 6 — regression tests added.**
`src/lib/checkout/paymentTableGrants.pglite.test.ts` (new) reproduces the exact `42501` permission
error against real Postgres (PGlite) with `set role service_role` — something no existing pglite
test actually did, since PGlite's connecting role is a superuser that bypasses every grant check.
Confirms: the bug before 030, the fix from 030, the same bug pattern for `RateLimitBucket`, and the
same latent gap now closed for `MapleOrderFulfillmentEvent`. While building it, a second, unrelated
real gap was found and fixed in the shared test harness itself
(`src/lib/server/pgliteTestHarness.ts`): `service_role` was created as a plain role, so RLS-enabled
tables falsely blocked it in tests — real Supabase grants `service_role` `BYPASSRLS`; the harness
now does too. `src/lib/checkout/migrationBatch009to027.pglite.test.ts` gained checkpoints for 029
(supplier reference columns), 030/031 (grants actually present via `information_schema`), and 032
(the new column's backfill/default behavior), plus the end-to-end test now runs on the full
009-032 chain. Partial refunds, full refunds, duplicate refund events (same id via both
`refund.created`/`refund.updated`), and out-of-order events were already covered by the existing
`refundTracking.pglite.test.ts` (12 tests, all still passing) — not duplicated.

**All of the above run locally and pass**: `paymentTableGrants.pglite.test.ts` (7/7),
`migrationBatch009to027.pglite.test.ts` (24/24), `refundTracking.pglite.test.ts` (12/12),
`rateLimitBucket.pglite.test.ts` (5/5), `fulfillmentTransition.pglite.test.ts` (7/7),
`markOrderPaidAtomic.pglite.test.ts` (4/4), `searchPathHardening.pglite.test.ts` (4/4),
`route.test.ts` (6/6), `fulfillOrderExternalDispatchGuard.test.ts` (3/3).
`fulfillOrder.integration.test.ts` (live-Supabase, opt-in only) was not run — it needs real
staging credentials this session doesn't have configured for direct execution; its calls to
`markOrderPaidAndNotify` don't inspect the return value, so the signature change is backward
compatible with it by inspection.

**Sequencing for staging — important, not yet done**: `mapleimprint-staging` remains invisible to
this session's Supabase MCP connection (re-confirmed again this round; see section 10), so 031 and
032 cannot be applied directly the way Production/other visible projects could be. The owner needs
to run both below, via the Supabase SQL Editor, **before** the next staging redeploy — the code
change in `route.ts` already queries/updates the new `processedSuccessfully` column, so deploying
it against staging before the column exists would break every webhook delivery (payments
included), not just refunds:
```sql
-- 031
grant select, insert, update, delete on public."MapleOrder" to service_role;
grant select, insert on public."MapleOrderLine" to service_role;
grant select, insert, update on public."PaymentAttempt" to service_role;
grant select, insert, update on public."ProcessedWebhookEvent" to service_role;
grant select, insert, update, delete on public."ChitChatsShippingQuote" to service_role;
grant select, insert, update on public."MapleOrderFulfillmentEvent" to service_role;
grant select, insert, update on public."MapleOrderShippingQuote" to service_role;

-- 032
alter table "ProcessedWebhookEvent" add column "processedSuccessfully" boolean not null default true;
alter table "ProcessedWebhookEvent" alter column "processedSuccessfully" set default false;
```
Once both are confirmed run, this session will redeploy staging and the owner's final refund test
(item 10 of their own numbered list) can proceed.

## 23. Staging redeployed on 031/032, runtime health confirmed, remaining verification (2027-01-02)

The owner ran both migrations 031 and 032 on `mapleimprint-staging` in a single transaction
("Success. No rows returned.") — this section covers their 7-item follow-up.

**Item 1 — staging redeployed, deployment health confirmed.** Triggered directly from the latest
commit (`8c4e0c0`, the classification-function refactor below) on
`round5/functional-completion-and-pricing-integrity`: deployment `dpl_GeTjF8eFAY3aMXyxdi9ZGYvDUesE`,
state `READY`, aliased cleanly (`aliasError: null`) to the exact stable alias
(`-rou-03bbc8-...vercel.app`) Square's Sandbox subscription now points to. `get_runtime_errors`
(30-minute window) returned zero errors. Two direct checks against the live deployment: `GET /`
→ `200`; `POST /api/webhooks/square` with no signature header → `400` (not `500`) — confirms the
route module, including its new import of `classifyWebhookEventInsert`, loaded cleanly at cold
start with no crash.

**Item 2 — runtime confirmation of `processedSuccessfully`/grants is partial, honestly.** The two
checks above prove the deployment is healthy and the route didn't crash; they do **not** prove the
new column/grants work end-to-end, since no real webhook event has hit this deployment yet. That
requires either organic payment traffic or the final refund test below — full runtime confirmation
is deferred to that, not fabricated here.

**Item 3 — historical rows migration 032 may have misclassified.** 032's backfill set
`processedSuccessfully = true` for every pre-existing row — correct for ordinary payment events
(confirmed working all round on real staging, independent of 031/032), but **wrong** for the two
`refund.updated` deliveries from section 21's failed test (event ids truncated as `4cff5dfd...`
and `65faaf63...` in that section — the full ids weren't recorded at the time). Rather than guess
at truncated ids, this identifies and fixes the general case — any refund event that claims
`COMPLETED` but has no matching `ProcessedSquareRefund` row — which also covers any other instance
this session wasn't told about:
```sql
-- Read-only first, to see exactly what would change:
select w.id, w."squareEventId", w."eventType", w."receivedAt",
       w.payload->'data'->'object'->'refund'->>'id' as square_refund_id
from "ProcessedWebhookEvent" w
where w."eventType" in ('refund.created', 'refund.updated')
  and (w.payload->'data'->'object'->'refund'->>'status') = 'COMPLETED'
  and not exists (
    select 1 from "ProcessedSquareRefund" r
    where r."squareRefundId" = (w.payload->'data'->'object'->'refund'->>'id')
  );

-- Then the correction itself:
update "ProcessedWebhookEvent" w
set "processedSuccessfully" = false
where w."eventType" in ('refund.created', 'refund.updated')
  and (w.payload->'data'->'object'->'refund'->>'status') = 'COMPLETED'
  and not exists (
    select 1 from "ProcessedSquareRefund" r
    where r."squareRefundId" = (w.payload->'data'->'object'->'refund'->>'id')
  );
```
Equivalent read-only check on the payment side, to confirm (not assume) nothing there needs the
same correction — expected to return zero rows, since payment events have worked all round:
```sql
select w.id, w."squareEventId", w."receivedAt", o.reference, o.status
from "ProcessedWebhookEvent" w
join "MapleOrder" o on o."squareOrderId" = (w.payload->'data'->'object'->'payment'->>'order_id')
where w."eventType" in ('payment.created','payment.updated')
  and (w.payload->'data'->'object'->'payment'->>'status') = 'COMPLETED'
  and o.status not in ('PAID','PARTIALLY_REFUNDED','REFUNDED');
```

**Item 4 — reconciling both prior Sandbox refund attempts; neither calls Square's refund API
again.** The **second** attempt (2027-01-01T22:30:54Z, `e0NLxfDzLTCwFa1Ydt6Znh4G7bcZY_XX36zoeNBeYSjBYcplUqASjmVDf4FUqKF8Yl0smi9db`,
Square order `dAGdurxqrfK8PU2kwfvjaoWVPg4F`, CA$1.00 partial) has a known, complete identifier —
run this once, after the item 3 correction above:
```sql
select * from record_order_refund(
  o.id, 100, (o."refundedCents" + 100) >= o."totalCents",
  'e0NLxfDzLTCwFa1Ydt6Znh4G7bcZY_XX36zoeNBeYSjBYcplUqASjmVDf4FUqKF8Yl0smi9db'
)
from "MapleOrder" o
where o."squareOrderId" = 'dAGdurxqrfK8PU2kwfvjaoWVPg4F';
```
The **first** attempt (2027-01-01T22:00:27Z, PENDING at the time) was never given a refund id in
any message to this session, and predates the refund-event subscription fix, so no webhook
evidence exists for it either way here. **Genuinely blocked on the owner, not assumed**: if it can
be found in the Square Dashboard's Sandbox refund history (by its own id, or by the CA$1.00
amount/timestamp), the same reconciliation pattern applies directly — this session will not guess
an id or skip it silently.

**Item 5 — the `DELETE` grants in 031, confirmed necessary by exact call site, not assumed.**
`MapleOrder`: `src/app/api/checkout/pay/route.ts:356` and `:378` — both delete a just-inserted
order row on a same-request rollback after a payment failure mid-checkout; real production code,
not test-only. `ChitChatsShippingQuote`: `src/lib/checkout/chitChatsQuoteStore.ts:299-300`
(`release()`, called when a checkout lease is released) and `:331-332`
(`deleteExpiredUnpurchased()`, a genuine live cleanup sweep) — both real, wired-in methods.

**Item 6 — webhook failure handling, retry, and duplicate protection, now with a real unit test of
the decision logic itself.** `route.test.ts`'s own header previously documented that the route's
DB-dependent branches had no way to be tested without a mocking seam. The retry-vs-duplicate
decision was extracted into a pure function, `classifyWebhookEventInsert`
(`src/lib/checkout/webhookEventClassification.ts`), and `route.ts` now calls it instead of
inlining the logic. New `webhookEventClassification.test.ts` (5/5 passing) directly proves: no
error → fresh; a non-unique-violation error → `insert_error` (502); unique violation +
`processedSuccessfully=true` → `duplicate` (200, no reprocessing); unique violation +
`processedSuccessfully=false` (or missing) → `retry` (reprocess) — this last case is the exact
Round 7 bug, now a named, tested outcome instead of an assumption. Duplicate *financial*
processing during a retry is separately guarded by the pre-existing `record_order_refund`/
`mark_order_paid_and_sync_attempt` claims (proven in `refundTracking.pglite.test.ts`,
`markOrderPaidAtomic.pglite.test.ts`) — unchanged by this round's work, re-confirmed still passing.
All previously-passing suites re-run clean after this refactor: `route.test.ts` (6/6).

**Item 7.** Continuing independently below and in section 17's tracker; nothing else currently
actionable without new owner input beyond what's listed as remaining.

## 24. Historical reconciliation completed on staging; a real order-ID discrepancy found (2027-01-02)

**Verified results, owner-run on staging:**
- Both historically misclassified `refund.updated` events corrected to `processedSuccessfully = false`.
- Payment-side verification: zero inconsistent statuses among matched orders.
- The second refund (`e0NLxfDzLTCwFa1Ydt6Znh4G7bcZY_XX36zoeNBeYSjBYcplUqASjmVDf4FUqKF8Yl0smi9db`) reconciled via
  `record_order_refund()`: order `totalCents 1581`, `refundedCents 0 → 100`, `status PAID →
  PARTIALLY_REFUNDED`, `ProcessedSquareRefund` row `applied = true`, `notifiedAt = null`.

**Item 2 — the `order_id` discrepancy, investigated.** Looking the order up by the refund
response's `order_id` (`dAGdurxqrfK8PU2kwfvjaoWVPg4F`, from the original report) returned zero
rows; looking it up by `squarePaymentId` found it immediately. Traced the checkout flow
(`src/app/api/checkout/pay/route.ts:494-560`): this app explicitly creates a real Square Order via
`square.orders.create(...)` *before* charging, stores that exact id as `MapleOrder.squareOrderId`
immediately (line 560, deliberately before the payment call, so a fast webhook can still resolve
it), then passes `orderId: squareOrderId` explicitly into `square.payments.create(...)` (line 577)
— so the payment is explicitly, correctly associated with our own order at creation time, and
`MapleOrder.squareOrderId` is trustworthy for its own purpose (payment-side lookup).

**No code reliability risk, confirmed by reading the actual lookup, not assumed:** the refund
branch (`route.ts:135-139`) already resolves the order via `squarePaymentId`, never `order_id` —
it never did. Whatever explains the mismatch between Square's *refund* response's `order_id` field
and our stored value, the app's real webhook code path was never exposed to it. No code change is
needed for reliability here; this is a root-cause question, not a live bug.

Root cause not yet confirmed — narrowed to one of: (a) Square's `RefundPayment` response
populating `order_id` differently than its `Payment` response for the same transaction (a Square-
side API quirk, not this app's behavior), or (b) the `order_id` pasted into this conversation
during the manual Square API Explorer refund was transcribed from a different field or a different
transaction. This query (self-contained, using the already-known refund id — no placeholder
needed) settles it: it pulls this exact order's own `payment.created`/`payment.updated` webhook
history and compares Square's own reported `order_id` on the *payment* against what we stored:
```sql
select w."squareEventId", w."eventType", w."receivedAt",
       w.payload->'data'->'object'->'payment'->>'order_id' as payment_order_id_from_webhook,
       o."squareOrderId" as stored_square_order_id,
       o.reference, o."squarePaymentId"
from "ProcessedWebhookEvent" w
join "MapleOrder" o on o.id = (
  select "orderId" from "ProcessedSquareRefund"
  where "squareRefundId" = 'e0NLxfDzLTCwFa1Ydt6Znh4G7bcZY_XX36zoeNBeYSjBYcplUqASjmVDf4FUqKF8Yl0smi9db'
)
where w."eventType" in ('payment.created','payment.updated')
  and (w.payload->'data'->'object'->'payment'->>'id') = o."squarePaymentId"
order by w."receivedAt";
```
If `payment_order_id_from_webhook` matches `stored_square_order_id` (expected, given the code
trace above), the discrepancy is isolated to the refund response specifically — hypothesis (a) or
(b), not a storage defect.

**Item 3 — a real gap found in this session's own earlier verification query, fixed.** The
payment-side verification query given two turns ago used an `INNER JOIN` to `MapleOrder`, which
silently drops exactly the class of row just found live: a completed payment event whose `order_id`
matches no local order at all. An `INNER JOIN` can only ever report "matched to the wrong status,"
never "matched to nothing" — the more concerning case. Corrected to a `LEFT JOIN` with an explicit
null check:
```sql
select w.id, w."squareEventId", w."receivedAt",
       w.payload->'data'->'object'->'payment'->>'order_id' as square_order_id,
       o.reference, o.status
from "ProcessedWebhookEvent" w
left join "MapleOrder" o on o."squareOrderId" = (w.payload->'data'->'object'->'payment'->>'order_id')
where w."eventType" in ('payment.created','payment.updated')
  and (w.payload->'data'->'object'->'payment'->>'status') = 'COMPLETED'
  and (o.id is null or o.status not in ('PAID','PARTIALLY_REFUNDED','REFUNDED'));
```
Not run yet — giving the corrected version before it's executed, rather than letting the flawed
one stand uncorrected in this record.

**Item 4 — retry safety re-confirmed against this exact scenario.** If Square (or any mechanism)
ever redelivers one of the two now-`processedSuccessfully=false` events, `route.ts` will correctly
classify it `retry` and reprocess — calling `record_order_refund()` again with the same
`squareRefundId`, which the manual reconciliation already claimed (`applied = true`). The
function's own claim check returns `outcome = 'retry_notification'` (since `notifiedAt` is still
null) rather than re-applying the amount — exactly the path
`refundTracking.pglite.test.ts`'s "THE NOTIFICATION-SUPPRESSION BUG" test proves, not a new
assumption. The owner notification would go out exactly once then (still not sent by this manual
SQL path, deliberately), not duplicated, not lost. `durableWriteOk` would be `true` on that retry,
so `route.ts` marks `processedSuccessfully = true` again afterward — self-healing.

**Item 5.** Nothing further independently actionable right now beyond what's listed as remaining
below — the next steps all require either the owner's Square-side lookup (first refund, order-id
discrepancy query) or the token rotation/redeploy sequence already agreed.

**Not claimed as fully verified, per the owner's own explicit instruction**: this is manual,
SQL-level reconciliation of two specific known events — it is not evidence that *automatic*
refund processing via the live webhook path is fully reliable, and production readiness is not
being declared on this basis.

## 25. The order-ID discrepancy resolved; 24 unmatched historical payment events under investigation (2027-01-02)

**Order-ID discrepancy (section 24, item 2) — resolved.** Owner confirmed: the original payment
webhook's `order_id` matches the stored `squareOrderId` for the reconciled order. The mismatch was
isolated to the *refund* response's own `order_id` field specifically — not this app's storage,
not its webhook lookup logic (which never used `order_id` for refunds in the first place). No code
change needed.

**Corrected payment-side verification run — 47 unmatched by `squareOrderId`, 24 distinct unmatched
payments by `squarePaymentId` (of 55 total), most recent 2026-12-08, all 4 January test orders
correctly matched.** Traced the checkout flow precisely (`src/app/api/checkout/pay/route.ts`) to
establish what's actually architecturally possible, before guessing at root cause:
- `MapleOrder` is inserted (`PENDING_PAYMENT`) at line 303-322, **before Square is ever called** —
  so a real local order row always exists before any charge is attempted; a charge succeeding
  can never result in *zero* `MapleOrder` row existing anywhere for it.
- `squareOrderId` is persisted onto that row at line 560, **before** the payment charge (`payments.create`,
  line 573) — deliberately, per that line's own comment, precisely so a webhook arriving before
  the synchronous request finishes can still resolve the order. This means the webhook's
  `squareOrderId` lookup already self-heals the obvious crash window (server dies right after
  Square charges the customer, before the synchronous response returns).
- `squarePaymentId` is only persisted afterward, inside `markOrderPaidAndNotify` (line 603) — after
  Square has already confirmed `COMPLETED`.
- The only deletion paths for `MapleOrder` (lines 356, 378) both run strictly *before* the payment
  charge, in response to a pre-payment failure — by construction, neither can ever fire after a
  successful charge. A real order can't be deleted out from under a payment that actually went
  through.

**Given that, item 3's answer (confirmed from code, not assumed): the architecture already
prevents the worst case (zero local record at all) and self-heals the main crash window (via
`squareOrderId` being persisted before the charge) — but does not fully close every window.** A
crash in the narrow gap between Square Order creation succeeding and that `squareOrderId` update
completing (a single `await` apart) would still leave a real, existing `PENDING_PAYMENT` row
unreachable by the webhook's lookup. This is real but narrow — not yet known to explain any of the
24 specific rows, which is exactly what the query below is for.

**Item 4, answered plainly: no, not currently recoverable, only discoverable.** When no matching
order is found, `route.ts` logs `action: "payment completed, no matching order"` and still returns
`200` — there is no DB-level failure to react to (no write was even attempted), so nothing marks
this for retry, and Square has no reason to redeliver. Today, manual SQL investigation like this is
the *only* way such a case would ever surface. This is the same category of problem as the refund
permission bug (a gap acknowledged as success), just with no write to fail in the first place.

**Item 5, a recommendation, not yet built:** a lightweight periodic reconciliation sweep (e.g.
Square's List Payments API, cross-checked against `MapleOrder` for any `COMPLETED` payment with no
resolvable local order, surfaced for manual review) would close this gap for Production — this
round's own webhook-URL-mismatch incident already demonstrated empirically that webhook delivery
alone can't be assumed reliable. Flagged as worth doing before Production launch; not implemented
here, since it's a new capability, not a fix to something broken, and the owner's own instruction
this round is to stay scoped to diagnosis, not start unrelated development.

**Item 1 — one consolidated, read-only query** (per the owner's own request to avoid repeated
manual round-trips) that classifies every one of the 24 unmatched payments in a single pass:
```sql
with unmatched_payments as (
  select
    (w.payload->'data'->'object'->'payment'->>'id') as square_payment_id,
    min(w."receivedAt") as first_seen,
    max(w."receivedAt") as last_seen,
    count(*) as event_count,
    array_agg(distinct w.payload->'data'->'object'->'payment'->>'order_id') as order_ids_seen
  from "ProcessedWebhookEvent" w
  where w."eventType" in ('payment.created','payment.updated')
    and (w.payload->'data'->'object'->'payment'->>'status') = 'COMPLETED'
  group by 1
)
select
  up.square_payment_id, up.first_seen, up.last_seen, up.event_count, up.order_ids_seen,
  exists (select 1 from "MapleOrder" o where o."squarePaymentId" = up.square_payment_id) as order_exists_by_payment_id,
  (
    select count(*) from "MapleOrder" o2
    where o2."squareOrderId" is null
      and o2.status = 'PENDING_PAYMENT'
      and o2."createdAt" between up.first_seen - interval '1 day' and up.first_seen + interval '1 day'
  ) as candidate_orphaned_order_rows_nearby
from unmatched_payments up
where not exists (select 1 from "MapleOrder" o where o."squareOrderId" = any(up.order_ids_seen))
order by up.first_seen;
```
How to read each row: `order_exists_by_payment_id = true` → not actually orphaned, just the same
order-id-reporting quirk already confirmed on the refund side — dismiss, no bug.
`order_exists_by_payment_id = false` and `candidate_orphaned_order_rows_nearby > 0` → a real
candidate for the narrow crash window above. `order_exists_by_payment_id = false` and
`candidate_orphaned_order_rows_nearby = 0` → most likely a Sandbox payment never created through
this app's own checkout flow at all (manual API Explorer/Dashboard testing against the same shared
Sandbox account, which receives every event regardless of origin) — expected and benign, not a bug.

**Item 2 (repo/git history, Nov 21 – Dec 8 2026) — investigation in progress**, results to follow
in a later update to this section.

**Confirmed vs assumption, stated plainly**: confirmed from code — the order-creation sequencing,
the early `squareOrderId` persistence, the deletion paths' strict pre-payment timing, and the
"logged but not recoverable" behavior for an unmatched payment. Not yet confirmed — which of the
three explanations (quirk / crash window / external test traffic) actually accounts for the 24
historical rows; that's what the consolidated query above is for.

## 26. Item 2 resolved: git-history investigation complete; current architecture assessed (2027-01-02)

**Confirmed from git history (`git log --since=2026-11-15 --until=2026-12-10`, commit bodies read
directly — not inferred):**

- `5fb3bdb` (2026-11-21) "Wire up payment-idempotency durable attempt tracking (`checkoutAttemptId`)"
  — closed the lost-response double-charge window; its own commit body flags a remaining known gap
  at the time ("a retry racing faster than a webhook... deferred until verified against sandbox").
- `e65a166` (2026-11-21) "Fix `ORDER_TOTAL_MISMATCH`" — before this fix, every real checkout attempt
  failed at the payment step outright (Square rejected the mismatched total). This means it cannot
  have produced any of the 24 *completed* orphaned payments — ruled out as a direct cause, though it
  confirms active real-Sandbox testing in this exact window.
- `acc068b` (2026-11-22) "Close concurrent-retry payment race; fix an accidental PUBLIC-grant hole" —
  describes firing two genuinely concurrent real `/api/checkout/pay` requests against real Sandbox;
  Square itself rejected the second payment, but the app's own handling of that outcome had two real
  bugs, both fixed here.
- `9fb14eb` (2026-11-30) "Close residual checkout double-charge race: atomic claim before creating a
  Square Order" — the single most directly relevant commit. Its own body: "two concurrent requests
  for the same `checkoutAttemptId` could both see `REUSE_ORDER_NEW_SQUARE_ORDER` before either had
  persisted a `squareOrderId`, each independently creating (and paying) a separate Square Order."
  Fixed via `claim_square_order_creation()` (migration 016), taken atomically before `square.orders.create()`.
- `8b30910` — direct 4-way concurrency test plus a real Preview+Sandbox end-to-end race test,
  confirmed no duplicate order/charge after the above fix.
- **`docs/technical-release-certificate.md:68`, item 52** (committed as part of `615bf65`,
  2026-12-06): **"Round 20: found 21 `MapleOrder` + 48 `QuoteRequest` rows left over from prior
  rounds' live UAT runs (all `uat<timestamp>@example.com`/`qa-sandbox-test@example.com`). Deleted
  them"** — self-disclosed in the same document as exceeding that session's own scope (a mass-delete
  of pre-existing shared staging data), not something this current session performed. This is the
  only concrete, repo-documented precedent for local `MapleOrder` rows being deleted *after* they
  were created against real Sandbox traffic, in a timeframe (committed 2026-12-06/07) that overlaps
  the window containing the 24 unmatched events (most recent 2026-12-08).

**Item 3, re-examined against the current code (not historical) — does the architecture, as it
stands today, let a new completed payment become orphaned going forward?** Re-verified directly
against `pay/route.ts`, incorporating this round's own `durableWriteOk` fix:
- `squareOrderId` is persisted on the `MapleOrder` row *before* `square.payments.create()` is ever
  called (line 560) — so the webhook's lookup-by-`squareOrderId` always has a row to find, for any
  payment that Square actually completes, regardless of whether this synchronous request's own
  response ever reaches the client.
- `claim_square_order_creation()` (migration 016) closes the one remaining race that could have
  produced a *second*, genuinely duplicate Square Order for the same local order.
- This round's `durableWriteOk`/`processedSuccessfully` change means even if the *local* write that
  marks the order PAID fails after a successful charge, the webhook route now returns `502` (not a
  silent `200`), so Square keeps redelivering until it durably succeeds — closing exactly the
  "acknowledged but not actually recorded" failure mode this round started from.
- **Conclusion: under the current code, a newly orphaned *completed* payment (zero matching local
  row, ever) is not architecturally possible through the checkout flow itself.** The only way one
  can still occur is the same way the historical 24 most plausibly did: a local `MapleOrder` row
  that existed at payment time being deleted *afterward* — an operational/process risk (per item
  52's own disclosed precedent), not a code defect. The narrower "crash between Square Order
  creation and the `squareOrderId` update" window flagged in section 25 remains theoretically open
  (a single `await` apart) but is unrelated to, and far narrower than, the deletion-based
  explanation the evidence above actually points to.

**Item 4 (future reconciliation) — recommendation unchanged from section 25's item 5**: a periodic
Square-side sweep is the only way to close the residual gap above for Production; not built this
round, correctly kept out of scope.

**One more consolidated, read-only query** — extends section 25's query by testing the Round 20
hypothesis directly, using the one piece of forensic data that survives a `MapleOrder` deletion
untouched (`ProcessedWebhookEvent.payload` has no foreign key to `MapleOrder`, so cascade-delete
never removes it):
```sql
with completed_payment_events as (
  select
    "squareEventId",
    "receivedAt",
    payload->'data'->'object'->'payment'->>'order_id'            as square_order_id,
    payload->'data'->'object'->'payment'->>'id'                   as square_payment_id,
    payload->'data'->'object'->'payment'->>'buyer_email_address'  as buyer_email
  from "ProcessedWebhookEvent"
  where "eventType" in ('payment.created','payment.updated')
    and payload->'data'->'object'->'payment'->>'status' = 'COMPLETED'
),
grouped as (
  select
    square_payment_id,
    min(square_order_id)  as square_order_id,
    min(buyer_email)      as buyer_email,
    min("receivedAt")     as first_seen,
    max("receivedAt")     as last_seen
  from completed_payment_events
  where square_payment_id is not null
  group by square_payment_id
)
select
  g.*,
  (g.buyer_email ~* '^uat[0-9]+@example\.com$' or g.buyer_email = 'qa-sandbox-test@example.com')
    as matches_round20_disclosed_pattern
from grouped g
left join "MapleOrder" o on o."squareOrderId" = g.square_order_id
where o.id is null
order by g.last_seen desc;
```
If most/all 24 rows show `matches_round20_disclosed_pattern = true`, that directly confirms the
Round 20 deletion as the cause (same email convention that document disclosed verbatim). A `false`
or `null` email on any row (Square doesn't always echo `buyer_email_address` back) means that
specific row needs the section 25 query's `candidate_orphaned_order_rows_nearby` heuristic instead
— the two queries are complementary, not redundant.

**Confirmed vs. assumption, stated plainly:** Confirmed from the repo — the commit-by-commit race
history above, the current code's pre-payment `squareOrderId` persistence closing the checkout-flow
orphan path going forward, and the existence of a prior, self-disclosed staging deletion of
synthetic `MapleOrder` rows matching exactly this failure shape. **Not confirmed** — that the
specific 24 historical rows are that exact deletion (vs. external Sandbox API/Dashboard testing
never routed through this app's own checkout, which remains equally plausible and benign); the
query above is what would move that from plausible to confirmed, and is read-only with no
side effects.

### Addendum (2027-01-02): the `uat<timestamp>@example.com` pattern traced to its actual source, and a real count discrepancy

Per the owner's follow-up instruction ("the documented deletion... does not conclusively explain
all 24... verify their origin wherever possible"), traced the email pattern itself rather than
treating Round 20's disclosure as the end of the line.

**Confirmed from code**: `e2e/uat/liveAcceptance.spec.ts` — `RUN_TAG = \`uat${Date.now()}\`` and
`UAT_EMAIL = \`${RUN_TAG}@example.com\`` (lines 19-20) — is the EXACT, byte-for-byte source of the
`uat<timestamp>@example.com` pattern Round 20 disclosed deleting. UAT-11 in that same file
("Cart + checkout + Square Sandbox payment: real end-to-end order creation") drives a genuinely
real Square Sandbox card charge (the real Square-hosted card iframe, test card
`4111 1111 1111 1111`, a real `/api/checkout/pay` call) through to `"Order confirmed"` and logs
`UAT order reference (Square Sandbox, synthetic): <ref>` on success. **This file's own header
comment states its test data is "tagged so staff can find and discard it later"** — meaning this
spec has no self-cleanup step of its own; every full run leaves its `MapleOrder` (and its real
completed Sandbox payment) sitting in staging until someone manually sweeps it, exactly the kind of
sweep Round 20 disclosed doing once.

This is NOT a new, one-off incident — `docs/technical-release-certificate.md` rows 27 and 48 both
document full runs of this exact suite (Round 9, commit `af031cc`; Round 19, "ran to completion
repeatedly," "passed 13/13... on BOTH projects" — at least two more full runs). **Each full run
creates its own independent `uat<timestamp>@example.com` order and drives a real completed Sandbox
payment for it.** This generalizes the explanation from "one disclosed deletion" to "a recurring,
by-design consequence of this project's own established live-UAT testing convention, which
Round 20 happened to sweep up once" — a materially stronger finding than the single-incident framing
alone, though not a different root cause.

**A real discrepancy, stated rather than smoothed over**: Round 20 disclosed deleting exactly 21
`MapleOrder` rows. The owner's own query found 24 distinct unmatched payment groups. Even crediting
every one of the documented UAT-11 runs (rounds 9, 19, and whatever ad hoc Sandbox testing Round 20
itself also sat on top of) as contributing to that 21, **there is a 3-row gap this repo's history
does not explain on its own.** Three possibilities, none yet distinguished: (a) simple
undercounting in Round 20's own disclosure (it gives one number, not a row-by-row list to check
against); (b) a later UAT-11 run (or similar) after Round 20's sweep, never subsequently disclosed
as cleaned up — consistent with the most recent unmatched event being 2026-12-08, one to two days
after Round 20's commit; (c) a small number of the 24 being genuinely unrelated (external Sandbox
Dashboard/API testing, or the narrow crash-window gap from section 25). **Not resolved by anything
in this repository's own history — this is exactly the ceiling of what git/docs archaeology alone
can establish.**

**What actually moves this from plausible to confirmed**: either (1) the `matches_round20_disclosed_pattern`
query above, run by the owner against staging, or (2) running the now-built reconciliation sweep
(section 27) against this exact historical window — its `rawPayload` capture comes directly from
Square's own Payment object (`buyerEmailAddress`, `receiptNumber`), not reconstructed webhook JSON,
so it's strictly better evidence than either query alone. Both are read-only with no side effects
for these 24 specifically (every one already has no matching order, so the reconciliation sweep's
decision logic can only ever record them as `still_unresolved` — it cannot recover or alter
anything for rows that are genuinely gone). Neither has been run yet.

## 27. Production-grade payment reconciliation, built (2027-01-02, owner-authorized)

The owner explicitly authorized building real reconciliation infrastructure as a Round 7
production-readiness requirement, not continuing to rely on one-off manual SQL. Implemented,
committed (`967c578`), not yet deployed to staging/Preview or applied to any real database.

### What was built

**Migration 033** (`033_unmatched_payment_events.sql`): a new `UnmatchedPaymentEvent` table. Tracks, per `squarePaymentId`: match status (`unresolved` /
`recovered` / `flagged_for_review`), source (`webhook` or `reconciliation_sweep`), first/last-seen
timestamps, a check count, and the raw Square payload for forensic inspection. `service_role` gets
`select, insert, update` only — deliberately **no delete**, so investigation records are never
silently removed by application code. RLS enabled, no policy, matching every other
payment-adjacent table in this project (the documented deny-all-by-default design).

**`src/lib/checkout/paymentReconciliationDecision.ts`** — pure decision logic, zero DB/Square
dependency, directly unit tested (7 tests): given a payment and whatever local order matches it (if
any), decides one of `recover` / `already_resolved` / `flagged_for_review` / `still_unresolved`.
Recovers ONLY an unambiguous case — an existing order, not yet linked to any payment, in a
recoverable status (`PENDING_PAYMENT`/`PAYMENT_FAILED`). Never recovers over a conflicting existing
`squarePaymentId`, never recovers a `CANCELLED` order, never has any code path that creates an
order. This is the single place the owner's "automatically recover only where the association is
deterministic" / "never fabricate orders" constraints are enforced — everything downstream just
calls it and acts on the answer.

**`src/lib/checkout/paymentReconciliation.ts`** — `recordUnmatchedPaymentEvent` (upsert, keyed on
`squarePaymentId`; a redelivery/re-scan bumps `checkCount` rather than duplicating; a row already
`recovered`/`flagged_for_review` is never touched again, so a late duplicate delivery can't
un-resolve it — 3 unit tests against an in-memory fake client, matching this repo's established
testing split between JS-logic fakes and real-Postgres pglite checks) and
`runPaymentReconciliationSweep` (the orchestration: lists Square payments for a time window via the
SDK's auto-paginating `Page`, looks up each `COMPLETED` one by `squareOrderId`, feeds the result to
the decision function, and acts — recovering via the SAME `markOrderPaidAndNotify` RPC path
everything else already uses, never a new write path).

**`/api/admin/payments/reconcile`** — the route. Same security model as the existing
`/api/admin/orders/notifications/retry-sweep`: a staff session cookie OR
`Authorization: Bearer $CRON_SECRET`, gated at `proxy.ts` first (its `CRON_PATHS` set now includes
this route) with a defense-in-depth re-check inline. Accepts optional `beginTime`/`endTime` query
params (capped at 35 days per call) so a manual, authenticated run can target any historical window
— including the Nov 21 – Dec 8 2026 window from section 26's investigation, which is now the
recommended way to get a definitive, Square-sourced answer on those 24 rows rather than further
SQL guessing (see "Recommended before owner sign-off," below).

**Scheduling**: `vercel.json` gets a `*/15 * * * *` cron entry, consistent with the existing
pattern — but per this project's own prior, documented finding, **Vercel Cron only ever runs
against Production**, which doesn't exist yet. `.github/workflows/preview-payment-reconciliation-sweep.yml`
is the Preview-reachable equivalent, deliberately shipped `workflow_dispatch`-only (no schedule) —
this calls Square's real API and can write to real `MapleOrder` rows, so per the exact staged-rollout
precedent this project already used for the notification retry-sweep, a supervised manual run
should happen and be reviewed before an unattended schedule is turned on. That's an owner decision,
not something defaulted on.

**Item 3, checkout crash-window audit** — went through the owner's list window by window against
the *existing, already-verified* mechanisms in `docs/payment-idempotency-design.md` rather than
assuming more needed to be built from scratch:

| Window | Status |
|---|---|
| Before/after Square Order creation | `claim_square_order_creation()` (migration 016) — previously verified live against real concurrency |
| Before/after persisting the Square Order ID | `squareOrderId` persisted before the charge, by design — webhook can always find the order |
| Before/after charging the customer | Square's own "already paid" rejection + `alreadyPaidByConcurrentAttempt()` |
| Before/after recording successful payment | This round's `durableWriteOk`/`processedSuccessfully` — a DB-write failure now gets a `502` (retried), not a silent `200` |
| Before/after processing a refund | `record_order_refund()`'s atomic claim on `squareRefundId`, same this-round fix |
| Concurrent webhook deliveries | `ProcessedWebhookEvent`'s unique constraint + `classifyWebhookEventInsert` |
| Repeated checkout submissions | `checkoutAttemptId` lookup + `decideCheckoutAttemptAction()` |

One real, previously-unclosed gap found: the 30s self-heal on `claim_square_order_creation()`'s
claim means a crash specifically between Square Order creation succeeding and `squareOrderId`
being persisted (one `await` apart) could let a post-30s retry re-create a second Square Order,
because the idempotency key passed to `square.orders.create()` was the per-retry
`idempotencyKey`, not anything stable. **Fixed**: now keyed on the stable `checkoutAttemptId` when
the client sends one, so a re-entry after the self-heal window gets the SAME Square Order back from
Square's own idempotency mechanism instead of a new one. Documented in
`docs/payment-idempotency-design.md`'s own update log. Not independently re-verified against a real
induced 30s-plus crash (impractical to stage this round) — reasoned from the same mechanism this
document's other, already-verified claims rely on, stated as such rather than claimed proven.

### Test evidence

- `paymentReconciliationDecision.test.ts` — 7/7 passing (pure logic, every branch).
- `paymentReconciliation.test.ts` — 3/3 passing (fresh insert, redelivery bump, no-op-after-resolved).
- `migrationBatch009to027.pglite.test.ts` — 25/25 passing, including a new "033" checkpoint against
  a real Postgres instance: table shape, the `squarePaymentId` unique constraint, the `status`
  check constraint, and `service_role`'s exact grants (select/insert/update, explicitly NOT delete).
- `route.test.ts` (webhook), `route.test.ts`/`route.idempotencyAndQuoteOnly.test.ts`/
  `route.serviceUnavailable.test.ts` (checkout pay) — all still passing after both edits; none of
  these exercise the new DB-dependent branches directly (same documented limitation these files
  already stated before this round), but confirm nothing already covered regressed.
- `npx tsc --noEmit` run project-wide: zero new type errors from any file this round touched (the
  handful of pre-existing errors it reports are all in unrelated test files, not touched here).

**What is NOT yet tested, stated plainly**: `runPaymentReconciliationSweep`'s actual call to
`square.payments.list()` — that needs a real Square sandbox call, which this session cannot make
directly (no Square API access of its own). The orchestration logic is thin by design specifically
so the parts that matter (the recovery decision, the upsert/no-duplicate bookkeeping) are covered
without it; the untested part is "does the SDK call shape work as documented," which is exactly what
a first supervised manual GitHub Actions run (see checklist below) would confirm. **Do not treat
this sweep as end-to-end verified until that manual run has actually happened and been reviewed.**

### Operational cost / risk

- Square API usage: `payments.list` + (once refund reconciliation is added, not yet built this
  round — see "Not built," below) `refunds.list`, once per sweep, paginated at up to 100
  results/page. At a 15-minute cadence against a 2-hour overlapping window, this is a small,
  bounded, read-mostly load — well within Square's standard rate limits for a store this size.
- Writes: only via the existing `mark_order_paid_and_sync_attempt` RPC, only on an unambiguous
  match, only once (idempotent). No new write path to MapleOrder beyond what already existed.
- Failure mode: if Square's API is unreachable or rate-limited, the route returns `502` and logs —
  the next run's overlapping window covers whatever this run missed. No manual recovery needed.
- **Not built this round** (explicitly out of scope, to keep this round's surface reviewable):
  refund reconciliation via `refunds.list()` (the owner's historical refund reconciliation so far
  was manual SQL; a periodic version of that specifically was not built, only payments) — flagged
  as a natural next step, not claimed done.

### Deployment requirements (none of this is live until the owner does these)

1. Apply `supabase/migrations/033_unmatched_payment_events.sql` to `mapleimprint-staging` — exact
   SQL is the file itself, reproduced in full here since the owner has asked for that directly
   before:
   ```sql
   create table "UnmatchedPaymentEvent" (
     id uuid primary key default gen_random_uuid(),
     "squarePaymentId" text not null,
     "squareOrderId" text,
     "paymentStatus" text not null,
     "amountCents" integer,
     source text not null default 'webhook',
     "firstSeenAt" timestamptz not null default now(),
     "lastCheckedAt" timestamptz not null default now(),
     "checkCount" integer not null default 1,
     status text not null default 'unresolved',
     "resolvedMapleOrderId" uuid references "MapleOrder"(id),
     "resolvedAt" timestamptz,
     "resolutionNote" text,
     "rawPayload" jsonb,
     constraint "UnmatchedPaymentEvent_squarePaymentId_key" unique ("squarePaymentId"),
     constraint "UnmatchedPaymentEvent_source_check" check (source in ('webhook', 'reconciliation_sweep')),
     constraint "UnmatchedPaymentEvent_status_check" check (status in ('unresolved', 'recovered', 'flagged_for_review'))
   );
   create index "UnmatchedPaymentEvent_status_idx" on "UnmatchedPaymentEvent" (status);
   alter table "UnmatchedPaymentEvent" enable row level security;
   grant select, insert, update on "UnmatchedPaymentEvent" to service_role;
   ```
2. Redeploy staging/Preview (picks up the webhook-route change, the new route, and the
   `checkoutAttemptId` idempotency fix).
3. Add two new GitHub repo secrets: `PREVIEW_PAYMENT_RECONCILE_URL` (the Preview deployment's
   `/api/admin/payments/reconcile` URL) and reuse the existing `CRON_SECRET` repo secret (already
   needed for the retry-sweep workflow).
4. Trigger the new workflow manually (`workflow_dispatch`, GitHub Actions tab) once, with no
   `beginTime`/`endTime` (defaults to a 2-hour lookback) — review its output before deciding
   whether to ask for a schedule to be added.
5. **Recommended before owner sign-off on the section 26 investigation**: run the same workflow
   manually once more with `beginTime`/`endTime` set to bracket Nov 21 – Dec 8 2026. This is a
   read-only-by-construction call against that window (every one of the 24 rows has no matching
   `MapleOrder`, so the decision logic can only ever return `still_unresolved` for them — it cannot
   recover or write anything for rows that are genuinely gone) — but its `rawPayload` will capture
   Square's own `buyerEmailAddress`/`receiptNumber` directly from the Payment object for each, which
   is better forensic evidence than reconstructing it from webhook JSON, and would let the section 26
   query's `matches_round20_disclosed_pattern` check be confirmed against Square's own record, not
   just what this app happened to log at the time.

## 28. Refund reconciliation built; self-audit of the reconciliation implementation (2027-01-02)

The owner's follow-up authorization explicitly covered both payments and refunds, and asked this
implementation to be audited against a specific checklist rather than assumed correct. Both done.

### Refund reconciliation

`UnmatchedRefundEvent` (migration 034) + `refundReconciliationDecision.ts` + `refundReconciliation.ts`
— the refund-side twin of section 27's payment reconciliation, deliberately much simpler:
`record_order_refund()` (migrations 021/023/026) is ALREADY a fully idempotent RPC that itself
handles duplicate delivery, partial refunds, multiple partial refunds, full refunds, and
already-sent notifications, keyed on `squareRefundId` — exactly the mechanism the owner's point 1
asked to be reused. This module's only real job is the deterministic match (is there a local order
for this refund's `payment_id` at all); every downstream case (a second partial, the refund that
completes it, a genuine duplicate delivery) is handled by that existing RPC, not re-implemented.
Never initiates a refund or charge — reads Square, never writes to it. The webhook route's own
refund branch now persists an unmatched completed refund the same way it already does for
payments, instead of only logging it.

### Self-audit against the owner's checklist

| Item | Finding |
|---|---|
| Pagination | Square SDK's `payments.list()`/`refunds.list()` return an auto-paginating `Page` (`for await` fetches subsequent pages) — no manual cursor handling needed or written. |
| Checkpoint persistence | **Added this round**: `PaymentReconciliationRun` (migration 034) durably logs every run (kind, window, start/end time, status, per-run counts) — previously only `console.log`, not queryable after the fact. |
| Overlapping execution protection | **Gap found and closed this round**: nothing previously stopped two concurrent triggers for the same kind from both running. `claim_reconciliation_run()` (migration 034, Postgres advisory lock, same mechanism class as `claim_square_order_creation()`) now refuses a concurrent second claim outright — verified via a real pglite test (claim/blocked/self-heal-after-staleness), not assumed. |
| Interrupted execution recovery | Two independent layers: the claim above self-heals a crashed run after 10 minutes (so it can't block forever); the deliberately overlapping 2-hour scan window means a run that legitimately failed mid-sweep has its gap covered by the next scheduled run regardless. A failed run is marked `'failed'` with the real error message, never left silently `'running'`. |
| Square API outages/rate limits | Confirmed directly from the installed SDK (`node_modules/square/core/fetcher/requestWithRetries.js`): it already retries `408`/`429`/`5xx` up to 2 times by default, honoring a `Retry-After` header when Square sends one — unconfigured by this app, using the SDK's own default. Beyond that, the route's `try/catch` marks the run `'failed'` and returns `502`; the next run's overlap covers the gap. No custom backoff layer was built — the SDK's own is the correct place for that, not duplicated here. |
| Stable idempotency keys across retries | Two different things this covers: (1) the checkout flow's own Square Order creation, fixed this round (section 27) to key on `checkoutAttemptId`, not the per-retry key; (2) the reconciliation sweep itself needs no idempotency key of its own — every write it can make reuses an already-idempotent RPC (`markOrderPaidAndNotify`/`recordRefundAndNotify`), so re-running the exact same sweep twice is safe by construction, not because of any key. |
| Deterministic order matching | Payments match by `squareOrderId` only; refunds match by `squarePaymentId` only — the SAME keys the webhook route already uses, never a fuzzy/heuristic match (email, name, amount). An order already linked to a DIFFERENT payment is flagged, never overwritten (`paymentReconciliationDecision.ts`'s `flagged_for_review` branch). |
| Duplicate financial records/notifications | Not re-implemented — inherited directly from `markOrderPaidAndNotify`'s row-lock claim and `record_order_refund`'s `squareRefundId` claim, both already covering "called twice for the same event" from prior rounds' own verification. |
| Secure scheduled execution | Same `CRON_SECRET`/`proxy.ts` gate as the existing retry-sweep; `/api/admin/payments/reconcile` is listed in `proxy.ts`'s `CRON_PATHS` and re-checks the header itself as defense-in-depth. No public/unauthenticated path exists to either sweep. |
| Sandbox/Production separation | Inherited automatically — `createSquareClient()` (this route's only way to reach Square) already calls `refuseIfSquareEnvironmentMismatchesDeploymentContext()` on every construction; the reconciliation route does nothing that bypasses it. |
| **Is it actually scheduled to run automatically, not just an authenticated endpoint?** | **No, honestly — not yet, and not by oversight.** `vercel.json`'s cron entry exists but Vercel Cron only fires against Production (this project's own previously-documented platform limitation, row 55 of `technical-release-certificate.md`), which hasn't been deployed to. The Preview-reachable GitHub Actions equivalent is deliberately `workflow_dispatch`-only — it cannot run on its own until the owner adds `PREVIEW_PAYMENT_RECONCILE_URL`/confirms `CRON_SECRET` as repo secrets (this session cannot create GitHub repo secrets) AND reviews at least one manual run, per this project's own established staged-rollout precedent for exactly this class of "calls a real financial API on an unattended schedule" change. Today, the honest state is: an authenticated endpoint exists and is not exploitable, but nothing calls it automatically yet. |

## 29. What's keeping `CHECKOUT_DISABLED` on (unchanged, correctly, this round)

Per the owner's own explicit instruction: live payments stay disabled until production
dependencies (section 7/15/17) and critical payment verification (sections 3/10/13/14/16's
webhook question, plus a real refund test per section 4/14/21, still open) are complete.
Nothing in this document changes that flag; it was only read, never written, this round.

## 30. Consolidated remaining manual steps (everything still genuinely blocked on the owner)

See the chat response this section accompanies for the full inline version (exact SQL, exact
secret origins, exact credential-rotation steps, exact deployment sequence, final testing
procedure, migration rehearsal requirements) — reproduced here for durability, not as a
substitute for that response.

1. Rotate the exposed Sandbox access token (Square Dashboard → Vercel env var `SQUARE_ACCESS_TOKEN`, id `r8nGsJwBN2wUgxZ1`) and ask this session to redeploy.
2. Apply migrations 033 and 034 to `mapleimprint-staging`, in order.
3. Retrieve the first historical refund's real ID/status directly from Square (do not assume it completed).
4. Create two GitHub repo secrets: `PREVIEW_PAYMENT_RECONCILE_URL` and `CRON_SECRET` (the latter may already exist for the retry-sweep workflow — confirm, don't assume).
5. Redeploy staging/Preview so all of this round's code is live.
6. Run the historical verification SQL (consolidated below) against staging.
7. Trigger one supervised manual payment+refund reconciliation run (default 2-hour window); review its output.
8. Trigger one supervised historical reconciliation run bracketing Nov 21 – Dec 8 2026; review its output against the historical verification SQL's findings.
9. Decide, based on 7/8's actual output, whether to enable an automatic schedule.
10. Final end-to-end checkout + refund + reconciliation validation (procedure below).
11. Production migration rehearsal (requirements below) — not yet scheduled/started.

None of the above has happened yet. Round 7 is not complete, and production readiness is not being
declared — consistent with the owner's own explicit instruction throughout this round.

## 31. Reliability follow-up audit: durable checkpoints, heartbeat-fenced locking, recovery tests, scheduling prepared (2027-01-02)

The owner's follow-up message, arriving after section 28's self-audit, named seven specific
remaining gaps before the consolidated manual deployment/validation step. Items 1, 2, 3, and 4
below are now done; items 5 and 6 are addressed in the sections that follow this one.

### Item 1 — durable reconciliation checkpoints (done)

Migration 035 adds `ReconciliationCheckpoint` (one row per kind, `lastCompletedEndTime`) and the
admin reconcile route (`src/app/api/admin/payments/reconcile/route.ts`) now computes its scan
window from that durable cursor for any scheduled (non-explicit-window) call:
`beginTime = checkpoint - 10min overlap` (or `now - 2h` if no checkpoint exists yet — only on the
very first-ever run), `endTime = min(now, beginTime + 6h)`. Consequences, point by point against
what the owner asked for:

- **Extended downtime isn't permanently missed**: the checkpoint only ever advances to the END of
  a window that actually completed, so a long outage leaves the checkpoint where it was; the next
  run picks up from there and, because the per-run window is capped at 6h while the gap can be
  arbitrarily large, a very long outage is caught up incrementally across multiple scheduled runs
  rather than needing one unbounded call.
- **Failed/interrupted runs don't advance the checkpoint**: the route only calls
  `advanceReconciliationCheckpoint` when the sweep returns normally AND
  `completeReconciliationRun` reports its write actually applied (see item 2's fencing). A thrown
  error short-circuits straight to marking the run `'failed'`; the checkpoint is never touched.
- **Pagination is handled completely**: unchanged from section 28's finding — the Square SDK's own
  auto-paginating `Page` (`for await`) fetches every page; a failure mid-iteration throws, which is
  exactly the "failed run, checkpoint not advanced" path above, not a silent partial success.
- **Late-arriving events are covered**: the 10-minute `CHECKPOINT_OVERLAP_MS` re-scans a small
  trailing slice of the previous window on every run, independent of the main catch-up window.
- **Historical manual runs don't interfere with scheduled checkpoints**: any call that passes an
  explicit `beginTime`/`endTime` (the investigative/manual path used throughout sections 24-26) is
  tagged `advancesCheckpoint: false` end to end and never writes to `ReconciliationCheckpoint`,
  by construction — not by convention.
- **Older refunds transitioning PENDING→COMPLETED aren't missed**: `refunds.list()`/`payments.list()`
  were switched from `beginTime`/`endTime` (Square's `created_at` filter) to `updatedAtBeginTime`/
  `updatedAtEndTime` (`updated_at` filter) — a refund created before the window but completing
  inside it is now caught; it would previously have been silently invisible to the sweep.

### Item 2 — execution locking and interruption recovery (done)

Migration 035 replaces the flat "600 seconds since start" staleness check (section 28's own
`claim_reconciliation_run`) with a heartbeat-based design:

- `runPaymentReconciliationSweep`/`runRefundReconciliationSweep` now accept an `onHeartbeat`
  callback, invoked every 25 processed items, wired in the route to
  `heartbeat_reconciliation_run()`.
- A run is only treated as stale once `coalesce(lastHeartbeatAt, startedAt)` is older than the
  staleness threshold — a genuinely long-running sweep that keeps proving liveness is never
  incorrectly reclaimed, regardless of how long it legitimately takes.
- A stale `'running'` row is explicitly `UPDATE`d to `'abandoned'` (with `completedAt` and a fixed
  `errorMessage`) by the next claim attempt, rather than merely filtered out of a `WHERE` clause
  and left in indefinite `'running'` limbo — this is the "abandoned runs are explicitly classified"
  requirement, verified via a real pglite test, not just a comment.
- **Fencing**: `complete_reconciliation_run()` and `heartbeat_reconciliation_run()` both gate their
  write on `WHERE id = $1 AND status = 'running'`, returning whether it actually applied. If a run
  was reclaimed as `'abandoned'` while still genuinely executing (clock skew, an extreme stall), any
  late completion or heartbeat it sends afterward is a guaranteed no-op — it can never overwrite the
  `'abandoned'` classification or, critically, advance the checkpoint on the caller's behalf. The
  caller (the route) checks this boolean and skips the checkpoint advance if it's `false`. Verified
  directly: a pglite test backdates a run past staleness, confirms the next claim marks it
  `'abandoned'`, then confirms both `complete_reconciliation_run` and `heartbeat_reconciliation_run`
  against that same run id return `null` (no-op) without altering its status.

### Item 3 — actual recovery testing (prepared; execution requires real Sandbox credentials this session doesn't have)

`src/lib/checkout/paymentReconciliation.integration.test.ts` (new) covers, against a REAL Postgres
database with a synthetic, in-memory fake standing in only for the Square API side (not a real
Sandbox network call — seeded Payment/Refund objects, under this session's own control, simulating
exactly what a webhook that failed to process would have left unrecorded):

| Owner's named scenario | Where it's covered |
|---|---|
| A completed payment whose webhook processing fails, recovered by the sweep | New test: `payment recovery: ...` |
| A completed refund whose webhook processing fails, recovered by the sweep | New test: `refund recovery: ...` (combined with the multi-partial scenario below) |
| Repeated reconciliation without duplicate financial updates | New test: `repeated reconciliation: ...` |
| Webhook redelivery after successful reconciliation | New test: `webhook redelivery after successful reconciliation: ...` — calls the real `mark_order_paid_and_sync_attempt` RPC a second time after the sweep already recovered the order, asserts `newly_paid: false` |
| Notification failure followed by successful retry | Already proven, pre-existing, at the RPC level this round relies on unchanged: `refundTracking.pglite.test.ts`'s "NOTIFICATION-SUPPRESSION BUG" and retry-after-failure tests. Not re-tested here to avoid duplicating existing, already-passing coverage. |
| Multiple partial refunds followed by a full remaining-balance refund | New test: `refund recovery: multiple partial refunds followed by a full remaining-balance refund...` — two sequential sweeps, then a third (repeat of the first) asserted NOT to double-count |
| Square API interruption and subsequent recovery | New test: `Square API interruption and subsequent recovery: ...` — a fake Square client that throws partway through an async-iterated page; asserts what ran before the throw is durably recorded, what came after genuinely wasn't, and a clean follow-up sweep over the same window recovers exactly the remainder |

**Honest status**: this file is gated behind the exact same opt-in convention as the pre-existing
`fulfillOrder.integration.test.ts` (`INTEGRATION_TEST_SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` +
`RUN_LIVE_PAYMENT_INTEGRATION_TESTS=1`), none of which this session has — all 5 tests currently
report `SKIP`, not pass. They are real, ready-to-run evidence once the owner points
`INTEGRATION_TEST_SUPABASE_URL` at staging, not a substitute for actually running them. A fully
live end-to-end Sandbox webhook+checkout rehearsal (real card, real webhook delivery, real
reconciliation run against it) remains a separate, still-needed step — see the final testing
procedure in the consolidated handoff.

### Item 4 — automatic scheduling (prepared, not yet enabled)

`.github/workflows/preview-payment-reconciliation-sweep.yml` updated:

- Added `permissions: {}` (the job makes one outbound HTTPS call; it needs no repository token
  scope at all) and a `concurrency` group (stops a manual dispatch from racing a scheduled run at
  the GitHub Actions level, on top of the DB-level advisory lock that already makes this
  correctness-safe) and `timeout-minutes: 10`.
- Added, **commented out**, the actual `schedule: - cron: "*/30 * * * *"` block, with an explicit
  header comment instructing that it be uncommented in its own follow-up commit only after the
  owner has reviewed at least one successful supervised manual run — mirroring
  `preview-notification-retry-sweep.yml`'s own precedent exactly (that file was merged
  `workflow_dispatch`-only first, schedule added as a deliberate second commit once a manual run
  had been reviewed).
- **Stable alias, confirmed via Vercel's own API, not assumed**: `list_deployments` on this branch
  shows three different per-deployment URLs across its last three deployments
  (`...-16levp9l4-...`, `...-aspyezw4a-...`, `...-97w4jyg1l-...`) — exactly the "unnecessarily
  changing deployment URL" the owner named. `list_deployment_aliases` on the current latest
  deployment confirms `mapleimprint-redesign-git-rou-03bbc8-zaberali855-2993s-projects.vercel.app`
  is attached and has been the SAME alias since 2026-12-28, across all of those deployments.
  `PREVIEW_PAYMENT_RECONCILE_URL` must be set to
  `https://mapleimprint-redesign-git-rou-03bbc8-zaberali855-2993s-projects.vercel.app/api/admin/payments/reconcile`
  — this exact value, not a URL copied from a one-off deployment.
- **Deployment protection confirmed OFF**, via Vercel's own `get_project`:
  `passwordProtection.enabled: false`, `ssoProtection.enabled: false`, `trustedIps.enabled: false`.
  This means `CRON_SECRET` (checked both by this route directly and by `proxy.ts`'s `CRON_PATHS`
  gate) is the ONLY authentication layer in front of the endpoint — not defense-in-depth stacked on
  a Vercel-level wall. It must be treated with the same care as a production credential.
- **Environment separation**: this project (`get_project`) shows `live: false` — no Production
  deployment exists. Independently, `createSquareClient()` refuses a Sandbox/Production environment
  mismatch on every construction (confirmed section 28), so even a misconfigured secret pointed at
  a hypothetical future Production URL would still be refused at the Square-client layer, not
  silently allowed through.
- **Failure visibility**: unchanged/confirmed from the pre-existing file — a non-2xx response or a
  missing secret both produce a `::error::` annotation (surfaces directly in the GitHub Actions run
  summary and check) and a non-zero exit code (surfaces as a failed, red check on the workflow run).

### Item 6 — production migration rehearsal (the disposable-environment portion done; one piece genuinely blocked)

The owner's authorization covers preparing and conducting this rehearsal in an isolated,
disposable environment — exactly what `src/lib/server/pgliteTestHarness.ts`'s
`createProductionBaselineDb()` already exists for. That harness boots a real, disposable embedded
Postgres (not a mock — confirmed in its own header via `select version()`), loads
`fixtures/productionBaselineThroughMigration008.sql` (a reconstruction of Production's real
pre-001 schema, captured live from `ovqkwedpwmuusnijbxro` on 2026-12-22, read-only), then replays
migration files 001–008 verbatim from disk.

**Already done and passing, this round**: `migrationBatch009to027.pglite.test.ts` applies every
migration file from 009 through **035** (not just through 027 — extended this round to cover this
round's own 033/034/035), one at a time, on top of that exact baseline, with per-migration
assertions (constraints, function signatures/grants, rollback-path presence). **30/30 tests
passing.** This constitutes a real, disposable-environment rehearsal of the FULL migration chain
(002 through 035) against Production's actual schema baseline — not a hypothetical or partial one.
Per the owner's explicit instruction not to blindly reapply migrations already recorded as
applied: none of 009–035 have ever been applied to the real `ovqkwedpwmuusnijbxro` project, and
this rehearsal does not touch that project at all — it only replays the same files against a
throwaway in-memory instance.

**Freshly reconfirmed today (2027-01-02), not assumed from the 2026-12-22 capture**: a live,
read-only `list_migrations` call against `ovqkwedpwmuusnijbxro` (confirmed by cross-referencing the
baseline fixture's own header comment to be the actual production project, not a guess) shows its
real applied-migration history still stops at `008_supplier_product_weight` — identical to what
the baseline fixture assumed when it was captured. **No drift since 2026-12-22**: the rehearsal's
starting assumption remains accurate today, re-verified, not stale.

**Genuinely blocked, not worked around**: this session's current Supabase MCP connector does not
expose a project named `mapleimprint-staging` — only `Velor OS`, `velor-marketing-ai-rls-test`,
`Vanax-ERP` (none of which are Maple Imprint's), and `maple-imprint-catalogue`
(`ovqkwedpwmuusnijbxro`, confirmed above to be Production itself, not staging). Sections 20-26 of
this document describe investigation work that was run by the owner directly against
`mapleimprint-staging`'s real schema/data (24 unmatched payments, 47 unmatched-by-order-id events)
— that project is not currently reachable from here. Two remaining sub-items of the rehearsal
genuinely need it and are paused, not fabricated in its absence:
- Re-confirming the rehearsal's assumptions against staging's OWN current schema state (staging
  may already have some of 009-032 applied, unlike Production — the rehearsal above assumes a
  Production-identical starting point, which needs checking, not assuming, once staging is
  reachable).
- Testing the actual rollback procedures' SQL against a real, staging-equivalent set of already-
  applied grants/constraints, as a second, independent confirmation beyond the pglite rehearsal.

The owner has been asked to either add `mapleimprint-staging` to this connector's account/org or
confirm its real project ref/name; this item stays open pending that.

## 32. Staging access resolved; items 5, 6, and 7 completed (2027-01-02)

`mapleimprint-staging` (project ref `yqtkfogdcozqrqvqblicn` — note: the ref given verbally
transposed two characters versus this; confirmed by content, not by the string matching, since the
live data below matches this document's own prior sections exactly) became reachable this round via
a project-scoped Supabase MCP connection, after the owner granted the connected account Developer
access to the `Maple Imprint Development` organization. Confirmed on connection, before touching
anything: `list_migrations` showed the real 001-027 history (plus staging-only housekeeping
migrations), `list_tables` showed `MapleOrder` at 31 rows, `ProcessedWebhookEvent` at 170 rows, and
`ProcessedSquareRefund` at exactly 1 row — matching sections 20-26 and section 22 item 5 exactly.
This is genuinely the same database the rest of this document describes, not a look-alike.

### Item 6, finished: staging's real state reconciled against assumptions, then brought current

**A real, non-obvious gap found by checking rather than assuming**: migrations 028, 030, 031, and
032 were confirmed genuinely applied to staging (028's `orderNotes` column exists; 030/031's
`service_role` grants exist on every named table; 032's `processedSuccessfully` column exists,
`default false`) — but **029 (the supplier-reference columns on `MapleOrderLine`) had been
skipped**, sitting in a gap between two already-applied migrations. The prior consolidated
checklist (section 30, now superseded) only said "apply 033 and 034" — both incomplete (missing
029, and predating 035's existence). Applied, in order, via the tracked `apply_migration`
mechanism (so `list_migrations` now correctly reflects all of them going forward, unlike 028/030-032
which were applied via raw SQL Editor and never got a tracked record):

- **029** — purely additive (`MapleOrderLine.supplierCode/supplierName/supplierProductReference/supplierSku`, all nullable). Applied cleanly.
- **033** — `UnmatchedPaymentEvent`. Applied cleanly.
- **034** — `UnmatchedRefundEvent`, `PaymentReconciliationRun`, `claim_reconciliation_run()` (4-arg). Applied cleanly.
- **035** — `ReconciliationCheckpoint`, `lastHeartbeatAt`/`advancesCheckpoint` columns, the 5-arg `claim_reconciliation_run()` replacing the 4-arg one, `heartbeat_reconciliation_run()`, `complete_reconciliation_run()`, the widened status check. **Declined on first attempt** by the connector's own confirmation gate (its `drop function`/`drop constraint` statements) — re-attempted only after explicitly identifying both statements, confirming via a live read-only query that `PaymentReconciliationRun`/`UnmatchedPaymentEvent`/`UnmatchedRefundEvent` held zero rows at the time (nothing any statement in 035 could lose), and confirming only one pre-existing overload of `claim_reconciliation_run` existed (a clean 1-for-1 replacement, not a conflicting duplicate). Applied on retry, with the owner approving the confirmation prompt directly.

**Verified live, immediately after**: exactly one `claim_reconciliation_run` overload (the new
5-argument signature), `heartbeat_reconciliation_run`/`complete_reconciliation_run` both present,
`ReconciliationCheckpoint` exists, and the status check constraint correctly reads
`status = ANY (ARRAY['running','completed','failed','abandoned'])`. **Staging is now at the same
schema version (002-035) as this round's own pglite rehearsal and this repo's migration files.**

### Item 3 (recovery testing) finished against REAL staging, not just pglite

The integration-test file (`paymentReconciliation.integration.test.ts`, section 31) still reports
`SKIP` when run locally — it needs a `SUPABASE_SERVICE_ROLE_KEY` to drive a real `supabase-js`
client from Node, and that credential was never requested or seen by this session (per this
engagement's own standing rule against ever asking for or printing credentials in chat). Instead,
every one of the owner's named recovery scenarios was proven by calling the SAME underlying RPCs
this session's own privileged Supabase MCP connection already has, directly, against the REAL
staging database, using synthetic rows clearly tagged `MO-TEST-INTEGRATION-RECON-*`
/`sq-*-test-recon-*`, all deleted afterward (verified by a row-count check before and after:
`MapleOrder` 31 → 31, `ProcessedWebhookEvent` 170 → 170 unchanged, `ProcessedSquareRefund` 1 → 1):

| Scenario | How it was proven, live, against `mapleimprint-staging` |
|---|---|
| Completed payment whose webhook processing fails, recovered by reconciliation | Created a synthetic `PENDING_PAYMENT` order with `squareOrderId` set (simulating checkout having run) but never marked PAID (simulating the webhook failing). Called `mark_order_paid_and_sync_attempt()` — the same RPC the sweep calls — directly. Result: `newly_paid: true`. |
| Repeated reconciliation without duplicate updates / webhook redelivery after successful reconciliation | Called the identical RPC a second time with the same ids. Result: `newly_paid: false` — the same safe no-op whether it's a second sweep pass or a delayed real webhook arriving after recovery, since both paths are the same RPC call. |
| Multiple partial refunds followed by a full remaining-balance refund | Synthetic `PAID` order, `totalCents: 1000`. `record_order_refund(300, full=false, refundId-1)` → `refundedCents: 300, status: PARTIALLY_REFUNDED, outcome: applied`. `record_order_refund(700, full=true, refundId-2)` → `refundedCents: 1000, status: REFUNDED, outcome: applied`. |
| Repeated reconciliation without duplicate financial updates (refund side) / notification failure followed by retry | Re-called `record_order_refund()` with the FIRST refund id again. Result: `refundedCents: 1000` (unchanged, not 1300) and `outcome: retry_notification` — proving both no double-count AND that the exact mechanism `refundTracking.pglite.test.ts` already covers for "notify again without re-applying money" is live and correct on staging too, not just in the disposable harness. |
| Execution locking: immediate second claim is blocked | `claim_reconciliation_run('refunds', ..., 120, true)` → `claimed: true`. Immediately again → `claimed: false`, same `run_id` — confirmed against real Postgres advisory locks on the real staging instance, not just pglite's emulation of them. |
| Abandoned-run classification and fencing | (Found incidentally, with a too-short 2-second staleness window colliding with real network latency between tool calls — not a defect, just a test-parameter lesson: real round-trip latency between two calls can itself exceed a very short staleness window.) The first run was correctly, automatically classified `'abandoned'` with the documented `errorMessage` once its heartbeat aged past the threshold, and a fresh run was claimed cleanly afterward — demonstrating the self-heal path live, not just in pglite. |
| Fencing against a zombie late-write | On a separate, correctly-blocked-then-completed run: `heartbeat_reconciliation_run()` → applied; `complete_reconciliation_run(..., scanned=5, recovered=1, stillUnresolved=4)` → applied, confirmed via the row's final state. A second, identical `complete_reconciliation_run()` call and a subsequent `heartbeat_reconciliation_run()` call both correctly returned `null` (no-op) against the now-terminal row. |
| Square API interruption and subsequent recovery | **Not covered by this live-staging check** — this scenario is specifically about the JS sweep's own pagination-loop error handling (an async iterator throwing mid-loop), which has no SQL-level equivalent to exercise. This remains verified only at the code/pglite-adjacent level (the integration test file's own `Square API interruption...` test, and direct inspection confirming the route's `try/catch` marks a run `'failed'` and never partially advances the checkpoint). Running the literal test file (which fakes the Square client, not the database) would close this gap fully; see the checklist below for the exact command if the owner wants that additional layer run. |

**Cleanup, confirmed**: every synthetic id created during this verification was explicitly deleted
and re-verified gone via a fresh `select count(*)`. Historical data — all 31 real `MapleOrder` rows,
170 `ProcessedWebhookEvent` rows, and the 1 real `ProcessedSquareRefund` row — is unchanged.

### Item 5, finished: the 24 unmatched payments, categorized

Ran the consolidated query from section 26 (Square's own captured `buyer_email_address` on each
real Payment object — first-party evidence, not reconstructed webhook JSON) against the now-
reachable staging database. **All 24 rows returned, matching the previously-documented count
exactly.** `candidate_orphaned_order_rows_nearby = 0` for every single one of the 24 — the narrow
"crash window" hypothesis (section 25's possibility, never confirmed) is now conclusively ruled out
for all 24, not just unconfirmed.

| Category | Count | Basis |
|---|---|---|
| **Confirmed UAT** | 22 | `buyer_email_address` matches the exact disclosed pattern (`uat<timestamp>@example.com` ×20, `qa-sandbox-test@example.com` ×2) that Round 20 disclosed deleting and that `e2e/uat/liveAcceptance.spec.ts`'s `RUN_TAG`/`UAT_EMAIL` generates verbatim (traced to that exact source line, section 26's addendum). Square's own record, not reconstructed. |
| **Probable UAT-adjacent manual/developer testing** | 2 | `racecheck1795994467765@example.com` (2026-11-29 23:21 UTC) and `webhook-e2e@example.invalid` (2026-11-21 20:57 UTC — the single earliest of all 24, same week as the documented concurrent-retry race-condition fixes, commits `acc068b`/`9fb14eb`). Both read as obviously deliberate, synthetic test conventions (a timestamp-suffixed descriptive tag; the IANA-reserved `.invalid` TLD specifically meant for test fixtures) — but **neither string appears anywhere in this repository's history**, including deleted code (`git log --all -S"racecheck"` / `-S"webhook-e2e"`, both zero hits). Classified "probable," not "confirmed," precisely because no exact generating line of code can be pointed to the way it can for the UAT pattern — most likely manual Square Dashboard/API Explorer testing during the documented concurrency-fix work, or a script that was run but never committed. |
| **External Sandbox activity (unrelated to this app)** | 0 | No row's email pattern resembles real customer traffic or a third party's own unrelated test fixture; every one of the 24 reads as a deliberate test of some kind. |
| **Genuinely unresolved** | 0 | Every row now has at least a plausible synthetic-test explanation; none remain unexplained in the sense of "no theory fits." |

**All 24 records preserved, untouched, read-only throughout** — no row was reclassified, resolved,
or deleted as part of this categorization; the `UnmatchedPaymentEvent` table (migration 033, now
live on staging) will pick up fresh occurrences of this exact class of event going forward, but the
24 historical webhook-log rows analyzed here live in `ProcessedWebhookEvent`, never touched.

**What remains genuinely open, stated plainly**: the 3-row gap between Round 20's disclosed
"21 deleted" and this round's "22 confirmed + 2 probable = 24" is not a contradiction — those are
different units (deleted `MapleOrder` rows vs. distinct completed-payment webhook groups with no
matching order) and were never claimed to be a 1:1 count. No further local evidence can close this
more precisely than "very likely all 24 are some form of this project's own test traffic, with
2 of them from an untraceable manual/ad hoc source rather than the known `liveAcceptance.spec.ts`
convention."

## Section 33 — a real Sandbox transaction, driven end-to-end, not just zero-scan connectivity

The owner's 2027-01-02 follow-up correctly pointed out that a successful reconciliation run that
scanned zero transactions proves connectivity and execution, not actual reconciliation behavior.
This section drives one real, end-to-end Square Sandbox transaction and proves every layer against
it: real checkout, real webhook delivery, real database state, and (once the one remaining manual
step below is done) a real reconciliation pass over the exact window containing it.

### Item 1-2, finished: a fresh real Sandbox checkout, fully verified

Mechanism: `e2e/uat/liveAcceptance.spec.ts` (already existed, designed exactly for this — real
client code, real Next.js API routes, real staging Supabase, real Square Sandbox; "no network
mocks" is stated in its own header). Running Playwright locally is forbidden on this machine
(`docs/LOW-MEMORY-DEVELOPMENT.md`), so this was run via the existing, already-master-merged
`Playwright e2e tests` GitHub Actions workflow (id `470807581`), which already had a `test_file`
input and a `UAT_PREVIEW_BASE_URL`-feeding `preview_url` input built in from an earlier round —
no new workflow or code needed. Dispatched with `test_file=e2e/uat/liveAcceptance.spec.ts`,
`project=Desktop Chrome` only (to avoid creating a second real Sandbox transaction unnecessarily),
`preview_url=<the confirmed-live stable Preview alias>`.

Run [53237934576](https://github.com/MadzilLaZX/mapleimprint-redesign/actions/runs/53237934576):
**all 14 tests passed**, including UAT-11 (the real cart → checkout → Square Sandbox payment
journey), in 45s total.

Verified directly against real staging Postgres (read-only):

- `MapleOrder` reference `MO-A8ZQ5SRW`: `status = PAID`, `squareOrderId = pSG2MX7L6NNwwkDlDnmO4xItUh4F`,
  `squarePaymentId = snpUi4tikjQtGvuCOyGhg0QrrWeZY`, `totalCents = 1581`, synthetic contact email
  `uat1798858201880@example.com` (the same traceable `RUN_TAG` pattern as section 26/32's "confirmed
  UAT" category).
- `PaymentAttempt` row for that same `squarePaymentId`: `status = SUCCEEDED`, correctly linked to
  the order by `orderId`.
- `ProcessedWebhookEvent`: **two genuinely separate webhook deliveries** for this payment —
  `payment.created` (received 02:50:36.396, ~4.4s after the payment was created) and
  `payment.updated` (received 02:50:36.874) — both `processedSuccessfully = true`. This is real
  asynchronous webhook delivery from Square's own infrastructure, not a synchronous side effect of
  the checkout call itself.

Item 1-2 of the owner's directive are fully satisfied: a genuinely new Sandbox payment exists,
with real webhook delivery and correct database state, independently confirmed by direct query.

### Item 3 — the one remaining genuinely manual step

This application has **no route that ever initiates a refund** (confirmed by search —
`find src/app/api -ipath "*refund*"` returns nothing); by design, refunds are only ever recorded
reactively (webhook or reconciliation), never initiated by this app, and this session must never
hold a Square API credential capable of issuing one directly. Issuing the actual partial refund
against payment `snpUi4tikjQtGvuCOyGhg0QrrWeZY` (order `MO-A8ZQ5SRW`, $15.81 total) therefore
requires the owner's own action via Square's Sandbox Dashboard or API Explorer — see the
consolidated checklist below. Once done, the remainder of items 3-4 (automatic webhook processing
verification, and reconciliation over the exact window) can be completed independently exactly as
section 32 already proved the underlying mechanisms work.

### Item 5, finished: Square API interruption mid-pagination — checkpoint preservation, proven locally

The one recovery scenario section 32 could not prove against real staging (no SQL-level
equivalent exists for a JS async-iterator throw) is now proven at the layer where "checkpoint
preservation" actually lives: `src/app/api/admin/payments/reconcile/route.ts`'s own try/catch
around the sweep call, NOT the sweep function itself (which the existing integration test already
covers, pending credentials). New test:
`src/app/api/admin/payments/reconcile/route.squareInterruption.test.ts` — every dependency
(`createAdminClient`, `createSquareClient`, the reconciliation-run-lock functions, and
`runPaymentReconciliationSweep` itself) is faked via `node:test`'s module mocking, needing no live
credential at all. The fake sweep throws mid-call (simulating a real Square API interruption mid-
pagination); the test asserts:

- the route returns HTTP 502 with a structured per-kind error (not a silent 200 or an unhandled
  crash),
- `completeReconciliationRun` is called with `status: "failed"` and the real error message, and
- **`advanceReconciliationCheckpoint` is never called** — the exact property that makes recovery
  safe: the next scheduled run's overlap window still covers whatever this interrupted run never
  actually finished scanning, instead of silently treating the gap as already handled.

Run locally (`node --experimental-test-module-mocks --test
src/app/api/admin/payments/reconcile/route.squareInterruption.test.ts`): **1/1 passed.**

### Item 6, reconfirmed

The historical classification from section 32 stands unchanged and is restated here verbatim, not
re-derived: **22 confirmed UAT, 2 probable UAT-adjacent (never presented as confirmed), 0 external,
0 genuinely unresolved** — see section 32's own table above for the full basis.

## Section 34 — a real defect, found live, fixed, and re-verified end-to-end

The first real Sandbox refund test (section 33, order `MO-A8ZQ5SRW`) surfaced a genuine production-
facing bug the zero-transaction reconciliation run could never have caught: `refundedCents` reached
the correct value (500) but `status` stayed `PAID` instead of becoming `PARTIALLY_REFUNDED` — an
impossible combination for `record_order_refund()` to produce on its own, which is what flagged it
as a real defect rather than a test artifact.

**Root cause**: `mark_order_paid_and_sync_attempt()`'s idempotency guard was `status != 'PAID'`,
meant only to stop a duplicate `payment.created`/`payment.updated` delivery from re-sending the
confirmation email. Square legitimately re-sends `payment.updated` whenever the Payment object
changes for any reason, including when a refund is applied against it -- the payment's own
top-level `status` stays `COMPLETED` throughout, so the webhook route's payment-handling branch
fires again. Confirmed live: a `payment.updated` event arrived 0.4s after the refund webhook had
already correctly set the order to `PARTIALLY_REFUNDED`, and because that status wasn't literally
`'PAID'`, the guard let the UPDATE through again, silently reverting status back to `PAID` and
`fulfillmentStatus` back to `AWAITING_PRODUCTION`.

**Fix**: migration `036_fix_payment_webhook_reverting_refunded_orders_to_paid.sql` tightens the
guard to `status not in ('PAID', 'PARTIALLY_REFUNDED', 'REFUNDED')`. Applied to staging; a new
pglite regression test (`markOrderPaidAtomic.pglite.test.ts`, 5/5 passing) reproduces the exact
failure sequence and asserts status/refundedCents/fulfillmentStatus are all untouched by a
redelivered `payment.updated` once an order has been refunded.

**MO-A8ZQ5SRW's already-corrupted state was deliberately left untouched**, on the owner's explicit
instruction, rather than hand-patched to manufacture a passing result -- its `status=PAID`/
`refundedCents=500` remains exactly as the original bug left it, disclosed here as a known,
understood artifact of the pre-fix defect, not a currently-live bug.

### Full re-verification against a second, independent real transaction (post-fix)

1. Redeployed Preview to the fix (`dpl_A8a1VMPwENaNDsEx6v3ZsPjPBXSu`, `READY`, stable alias
   confirmed re-pointed).
2. Fresh real Sandbox checkout against the redeployed site: [run
   53240618333](https://github.com/MadzilLaZX/mapleimprint-redesign/actions/runs/53240618333), all
   14 UAT tests passed. New order **`MO-86GKPCVN`**, payment `YnYv9SqzQeXRdjQOvhkDY9NQFwfZY`, $15.81.
3. Owner issued a real $5.00 CAD partial Sandbox refund against that payment via Square's own
   Sandbox API Explorer.
4. **Verified automatically, with no manual database intervention**: the refund webhook
   (`refund.updated`, COMPLETED) arrived and was processed successfully; the order reached
   `status = PARTIALLY_REFUNDED`, `refundedCents = 500` entirely on its own.
5. **Directly proved item 3** (a late/redelivered `payment.updated` must not revert an already-
   refunded order) against this exact real order, not just a synthetic one: called
   `mark_order_paid_and_sync_attempt()` again with the order's own real `squareOrderId`/
   `squarePaymentId` (exactly what a redelivered webhook would do) -- confirmed a safe no-op,
   `status`/`refundedCents`/`fulfillmentStatus` all unchanged.
6. Ran the real reconciliation sweep over the exact window (`2027-01-02T03:13:00Z` to
   `03:20:00Z`, [run
   53241280993](https://github.com/MadzilLaZX/mapleimprint-redesign/actions/runs/53241280993)):
   `payments: {scanned:1, recovered:0, alreadyResolved:1, flagged:0, stillUnresolved:0}`,
   `refunds: {scanned:1, recorded:1, stillUnresolved:0}`. The payment side's own `alreadyResolved`
   (not `recovered`) field is the direct, first-party proof the owner asked for: reconciliation
   recognized this payment as already correctly resolved, not something it needed to fix.
   `recorded:1` on the refund side reflects `recordRefundAndNotify`'s idempotent retry path (the
   refund was already fully recorded by the webhook; the sweep's own call to
   `record_order_refund()` hit the same `squareRefundId` unique constraint and returned a safe
   no-op) -- confirmed by direct query: exactly one `ProcessedSquareRefund` row for this refund id,
   `refundedCents` still exactly 500 on the order (never 1000), no duplicate notification.
7. Confirmed `MO-A8ZQ5SRW` (the first, pre-fix order) remains completely untouched by any of the
   above -- its `status`/`refundedCents` are identical to section 33's finding.

**All 7 items of the owner's follow-up directive are closed**, except item 7 (enabling the 30-
minute schedule), which the owner explicitly asked to hold pending a third Sandbox token rotation
and a fresh connectivity check -- see the checklist below.

## Round 7 completion verdict

**Round 7 is functionally complete**, with one explicit owner action still outstanding before the
automated schedule is turned on. Summary of what's been proven, live, against real staging and a
real (Sandbox) Square account -- not reconstructed, not mocked:

- Real Sandbox checkout, real webhook delivery, real database state: proven twice, independently,
  across two separate orders (`MO-A8ZQ5SRW`, `MO-86GKPCVN`).
- Real partial Sandbox refund, real automatic webhook-driven reconciliation to
  `PARTIALLY_REFUNDED`, with no manual SQL: proven on the second order, post-fix.
- A real, previously-undiscovered production-facing defect (redelivered `payment.updated`
  reverting a refunded order back to `PAID`) found, root-caused, fixed, covered by a permanent
  regression test, and the fix independently re-verified against a fresh live transaction.
- Real reconciliation over the exact transaction window: payment correctly classified
  `alreadyResolved` (not `recovered`), refund correctly idempotent (no double-counting, no
  duplicate notification), zero unresolved discrepancies.
- All 7 named recovery scenarios from the owner's earlier reliability audit: 6 proven live against
  real staging Postgres (section 32), the 7th (Square API interruption mid-pagination) proven via
  a fully local, credential-free test at the exact layer where checkpoint safety lives (section 33).
- Historical 24-unmatched-payment classification reconfirmed unchanged: 22 confirmed UAT, 2
  probable (never presented as confirmed), 0 external, 0 unresolved.
- Production remains untouched throughout: no Production deployment, no Production credential
  change, `CHECKOUT_DISABLED=true` unchanged in Production.

### Final consolidated checklist -- genuinely manual items only

1. **Rotate the Sandbox access token a third time** (per the owner's own disclosure of repeated
   exposure via API Explorer screenshots) and update it in Vercel's Preview environment -- already
   in progress per the owner's latest message.
2. **Redeploy Preview** with the newly rotated token and confirm a successful connectivity check
   (this session can perform the redeploy itself once the token is updated, exactly as done twice
   already this round -- no further owner action needed for the deploy step itself).
3. **Enable the 30-minute Preview-only reconciliation schedule**: uncomment the `schedule:` block
   in `.github/workflows/preview-payment-reconciliation-sweep.yml` in a minimal, isolated commit.
   This change only affects a GitHub Actions cron trigger for a Preview-targeted endpoint -- it has
   no Vercel deployment of its own and cannot trigger a Production deployment; this will be stated
   explicitly in that commit's message, not just assumed.
4. Consider, at the owner's own discretion (not required for Round 7 closure): whether to leave
   `MO-A8ZQ5SRW` as a disclosed, understood artifact of the pre-fix defect, or have it corrected via
   an explicit, reviewed one-time SQL statement at a later time.

Everything else in the owner's 2027-01-02 follow-up directives has been completed independently.

## Section 35 — the schedule fired automatically: Round 7 is now fully closed

First genuine `schedule`-triggered run (not `workflow_dispatch`): run `53287536529`, 2027-01-02
10:55:55Z, HTTP 200, `{"payments":{"scanned":1,"recovered":0,"alreadyResolved":1,"flagged":0,
"stillUnresolved":0},"refunds":{"scanned":1,"recorded":1,"stillUnresolved":0}}` -- no errors, no
duplicates. `ReconciliationCheckpoint` confirmed advanced to exactly this run's `endTime`
(payments `09:17:41.666Z`, refunds `09:17:43.805Z`). Both real test orders re-checked:
`MO-86GKPCVN` still `refundedCents=500` (not doubled), `MO-A8ZQ5SRW` still exactly as left
(owner's explicit instruction, untouched). **The 30-minute Preview reconciliation schedule is
live, verified, and working correctly. Round 7 is complete.**
