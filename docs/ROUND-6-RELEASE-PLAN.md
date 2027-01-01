# Round 6 Phase 10 — Corrected Production Release Sequence

Satisfies Phase 10 ("Correct the launch sequence") and doubles as the `docs/ROUND-6-RELEASE-PLAN.md`
deliverable Phase 12 requires. See `docs/ROUND-6-REQUIREMENTS.md` for this phase's exact directive.

## The bug this corrects

`docs/ROUND-5C-FINAL-REPORT.md` §18's own 5-step sequence puts **"turn off `CHECKOUT_DISABLED`"
(its step 4) before "merge this branch to `master`" (its step 5)**. Followed literally, that flips
the live Production checkout flag on while Production is still running whatever code is currently
deployed on `master` — not the tested, reviewed branch the rest of that report is about. Checkout
would go live against unreviewed code, or against code that doesn't yet have the migrations the
flag's own flip was supposed to be gated on. This is corrected below by making deployment and
payment activation two separate, explicitly ordered decisions, with real verification between them
— never a single flip.

## Current real state (verified this session, not assumed)

- **`CHECKOUT_DISABLED=true` in Vercel Production right now** — confirmed live via Vercel's own
  API, not a doc. Its own stored comment: "Temporary safety measure authorized 2026-12-20 --
  checkout is now reachable (all 3 Supabase credentials live) but required migration objects
  (checkoutAttemptId column, refund/fulfillment/rate-limit tables) aren't applied yet. Remove only
  after the migration plan is applied and verified."
- **Production Supabase migration status** (confirmed live this session via `list_migrations`
  against `ovqkwedpwmuusnijbxro`, cross-checked against each migration file's own header, and in
  two cases — `007`/`009` — independently re-verified against the live function's actual grants,
  not just trusted from a comment):
  - **Already live on Production, genuinely no action needed**: `001`, `002`, `003`, `004`, `004b`,
    `005`, `006`, `007`, `008`, `009`. **Correction to carry forward**: `docs/
    migration-status-reconciliation-2026-12-23.md`'s 2026-12-30 addendum, and
    `ROUND-5C-FINAL-REPORT.md` before it, both list `007` (and, by the same logic, `009`) as
    "confirmed missing." That conflated "no tracked migration-history row literally named `007`"
    with "the change isn't live." It IS live: `mark_order_paid_and_sync_attempt()` (007's function)
    is called successfully today by `src/lib/checkout/fulfillOrder.ts`, and a direct query against
    `information_schema.routine_privileges` this session shows only `service_role`/`postgres` can
    execute it — exactly `009`'s prescribed restriction, already in effect. Both files' own headers
    independently say "APPLIED... out-of-band, 2026-11-10/11" — this was simply never cross-checked
    against the live grants before now. **Do not assume a missing migration-history name means the
    change was never made — check the actual live object first**, exactly as this phase's directive
    warns.
  - **Correction (Round 7, 2027-01-01)**: `011` and `028` were both listed below as "never applied
    anywhere in any form" — both corrected, by direct live evidence, not assumption. `011` is
    confirmed live on **staging**: a real Vercel runtime-error log shows its own partial unique
    index (`MapleOrder_checkoutAttemptId_key`) firing a genuine constraint violation, which can
    only happen against an index that exists. `028` was genuinely NOT applied (the owner's own
    direct Supabase dashboard query against staging returned zero rows) — then was applied and
    schema-cache-reloaded by the owner directly 2027-01-01, and is now confirmed live on
    **staging**. Both remain outstanding on **Production**; neither correction changes that.
  - **Confirmed still genuinely outstanding on staging or Production** (never applied anywhere in
    any form, as far as this round's evidence shows): `012` through `027` (excluding `011`, see
    correction above) and this round's new `029`. `010` and `011` are confirmed applied to
    **staging** only — ready to promote, not yet on Production. `028` is now also confirmed applied
    to staging only, per the correction above. `027` is prepared but explicitly flagged in its own
    header as needing its own separate go-ahead, distinct from the already-authorized `021`-`026`
    batch — treat it as its own decision point, not part of the routine migration run.
  - Several of the outstanding migrations redefine the same payment/fulfillment functions in
    sequence and must be applied in file order, not in parallel or re-ordered: `011`→`012`→`013`
    (checkout-attempt retry model, then two race-condition fixes against it), `014`→`017`→`018`
    (fulfillment status, then its own notification-race fix, then the outbox built on top of it),
    `015`→`019` (shipping quote, then its postage-purchase claim state), `021`→`023`→`026` (refund
    tracking, then its idempotency fix, then its own notification-retry fix), `020` last within this
    set (pins `search_path` on whichever payment/fulfillment functions exist by that point).
- **GST/HST**: unchanged, owner-dependent. 13% Ontario HST is correctly coded and already
  live-verified, but Production stays at $0 tax until the owner confirms registration
  (`docs/launch-readiness-2026-12-23.md` §10) — not re-litigated this session, no new evidence
  either way.
- **Encrypted backup/recovery readiness**: still unconfirmed, owner action required — Supabase's
  Settings → Database → Backups is a dashboard-only setting with no MCP/API read path, so this
  cannot be verified remotely by anyone. Carried forward from `docs/launch-readiness-2026-12-23.md`
  §12, not newly discovered.
- **Square/Chit Chats sandbox verification**: last directly confirmed working 2026-11-22 (per this
  session's own memory of that work and Preview env-var comments naming that date); webhook
  delivery specifically was not re-confirmed after that date as of this writing. Phase 9 of this
  same round is independently re-exercising the isolated checkout/fulfillment rehearsal — see
  `docs/ROUND-6-PROGRESS.md`'s Phase 9 section for its own up-to-date result before trusting this
  line in isolation.

## The corrected sequence

Two separate, explicitly-gated decisions — **deploy the code**, then, only later and separately,
**turn payments on** — never one flip that does both at once.

1. **Verify encrypted backup and recovery readiness.** Owner-only (dashboard access). Blocks
   everything after it — don't proceed on an unconfirmed backup.
2. **Confirm tax and business configuration.** Owner-only (GST/HST registration status). Does not
   block storefront deployment; does block enabling real paid checkout, since $0 tax would be
   collected incorrectly on a real sale otherwise.
3. **Migration compatibility review and staging rehearsal.** Apply the genuinely outstanding
   migrations (`010`–`028`, `029`, in the file-order dependency chains above) to the **staging**
   project (`mapleimprint-staging`, not Production) first, in order, and verify each against real
   data there before touching Production. `027` needs its own separate explicit go-ahead first (see
   above) — don't bundle it into the routine run without that.
4. **Sandbox payment, refund and webhook verification.** Re-confirm Square Sandbox
   payment/refund/webhook delivery end-to-end against staging with the migrations from step 3
   applied — this is Phase 9 of this same round; use its result, don't re-derive it here.
5. **Configuration and fulfillment readiness.** Confirm Resend (email), Chit Chats, and any other
   external service credentials intended for Production are genuinely production-ready (not just
   Preview-scoped) — per the existing tracked items in `docs/ROUND-5B-OWNER-ACTIONS.md`.
6. **Explicit owner authorization for Production changes.** A real go/no-go from the owner,
   specifically naming the migration batch about to run — not implied by an earlier, unrelated
   approval.
7. **Apply the approved database migrations to Production, in the same file order verified on
   staging in step 3.** Nothing here should differ from what staging already proved.
8. **Deploy the reviewed application branch to Production with `CHECKOUT_DISABLED` still `true`.**
   This is the step `ROUND-5C-FINAL-REPORT.md` §18 omitted as a distinct step — the branch goes live
   on Production *before* checkout is ever considered, so nothing downstream of here runs against
   stale code.
9. **Production smoke test with checkout still disabled.** Browse, search, product pages, Studio,
   cart, quote wizard — everything that doesn't require a real payment — against the real deployed
   Production app.
10. **A second, separate, explicit owner authorization specifically to enable checkout.** Not the
    same approval as step 6 — step 6 authorized migrations; this authorizes real customer payments.
11. **Controlled payment activation**: flip `CHECKOUT_DISABLED` to `false` (or remove it) in
    Production only now, once 1-10 are all genuinely satisfied.
12. **Monitoring and rollback readiness.** `docs/deployment-and-rollback-procedure-2026-12-22.md`
    already exists and was not rewritten this round (confirmed current — still the active
    procedure) — follow it; have it open before step 11, not referenced for the first time after
    something goes wrong.

This is a sequence, not a schedule — no dates are implied here, matching
`ROUND-5C-FINAL-REPORT.md`'s own disclaimer on its version of this list.

## What this phase did NOT do

No migration was applied anywhere (staging or Production). No Production environment variable was
changed (`CHECKOUT_DISABLED` was only read, never written, via Vercel's API). This is a corrected
plan and a live-state verification only, per this phase's own scope and this round's standing
"no Production actions" constraint.
