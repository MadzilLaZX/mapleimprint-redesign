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
first (`-che-`) URL, it is not calling the branch this round's real Sandbox orders were created
on — a genuine, fixable mismatch.

**However, this mismatch alone does not fully explain the zero-delivery result below** — even a
request to the stale `-che-` URL would still show up in this project's own runtime logs (checked
project-wide, not scoped to one deployment), since Vercel's branch aliases keep resolving to that
branch's last-ever deployment rather than going dead. Zero log entries at all (not even a
signature-failure entry, which Square arriving at the wrong-but-still-live URL would still
produce) points to the subscription itself not firing for these event types, not being enabled at
all, or being pointed somewhere that isn't any live deployment of this Vercel project.

**Recommended fix, once the owner is in the Dashboard**: point the webhook subscription at the
`-rou-03bbc8-` URL above for continued testing on this branch, confirm `payment.created`/
`payment.updated`/`refund.created`/`refund.updated` are all enabled, and check Square's own
webhook delivery log for the two real test payments (`MO-LFDUBELX`, `MO-D7CPMLYF`, created
2027-01-01 ~00:23 UTC) to see whether Square even attempted delivery and to what URL. That last
detail — what Square's own log shows it tried — is the one piece of evidence this session
genuinely cannot obtain without Dashboard access, and would settle this precisely either way.

**Not fixed automatically this round**: updating `SQUARE_WEBHOOK_NOTIFICATION_URL` itself wasn't
changed, since the owner is inspecting the Dashboard side separately and the correct long-term
value depends on what's actually configured there — changing this env var without knowing the
Dashboard's current state risks trading one mismatch for another.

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

## 9. What's keeping `CHECKOUT_DISABLED` on (unchanged, correctly, this round)

Per the owner's own explicit instruction: live payments stay disabled until production
dependencies (section 7) and critical payment verification (section 3's webhook question, plus a
real refund test per section 4) are complete. Nothing in this document changes that flag; it was
only read, never written, this round.
