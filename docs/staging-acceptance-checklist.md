# Staging acceptance checklist — migrations 017–020 + dormant module activation

**Status update, 2026-12-09**: items 1–13, 15, 16 below are now CONFIRMED PASS against real
`mapleimprint-staging` (not pglite/local) — re-verified directly via `mcp__supabase__execute_sql`
this round using synthetic `MO-TEST-%` orders, deleted after (0 rows left, confirmed). Item 17
is last-confirmed unset via a prior round's Vercel API check, not re-verified this round (Vercel
MCP disconnected). Items 14, 18–23 remain Manual and unverified — they need a person watching the
real `/admin` UI and Resend's own dashboard, which this session cannot substitute for. See
`docs/autonomous-work-checkpoint.md`'s latest round for the exact queries run.

Companion to `docs/staging-migration-runbook-017-020.md` (which covers *how* to apply the
migrations safely) — this document is the acceptance test plan for confirming the result is
correct once applied. Written at `checkout-square-payments` HEAD `2027468`. Uses synthetic
staging data only (`MO-TEST-*` / `MI-TEST-*` reference prefixes, same convention as every other
test in this engagement), deleted after. **No real customer emails, no real postage purchases, no
real financial transactions anywhere in this checklist.**

Each item states whether it's **Automated** (a SQL query or script with a pass/fail answer, no
human judgment required) or **Manual** (requires a person to look at a screen and confirm
something looks right). Automated items are listed first within each group since they're cheaper
to run and should be done first — a manual check is only worth doing once the automated checks
for that area already pass.

## A. Migration application

1. **Migration 017 applied** — *Automated*. Run runbook §6/§7's query:
   `select pg_get_function_result(oid) from pg_proc where proname =
   'transition_order_fulfillment_status'`. Pass: returns `TABLE(success boolean, error text,
   new_status text, transitioned boolean, event_id uuid)`.
2. **Migration 018 applied** — *Automated*. Runbook §6's column-existence query for
   `MapleOrderFulfillmentEvent`. Pass: exactly 4 matching columns plus the partial index.
3. **Migration 019 applied** — *Automated*. Runbook §6's column-existence query for
   `MapleOrderShippingQuote`. Pass: exactly 5 matching `postage*` columns.
4. **Migration 020 applied** — *Automated*. `select proname, proconfig from pg_proc where proname
   in ('mark_order_paid_and_sync_attempt', 'claim_square_order_creation',
   'transition_order_fulfillment_status')`. Pass: all three show a `search_path=public, pg_temp`
   entry in `proconfig`.
5. **Grants unchanged/correct** — *Automated*. Runbook §8's `routine_privileges` query. Pass:
   only `service_role` (and the owning role) has `EXECUTE` on `transition_order_fulfillment_status`
   — never `anon`/`authenticated`.
6. **RLS unchanged** — *Automated*. Runbook §9's `pg_policies` query. Pass: zero policies on
   `MapleOrderFulfillmentEvent`/`MapleOrderShippingQuote` (deny-all, service-role-only, matching
   every other table in this schema).

## B. Fulfillment transition persistence

7. **A genuine transition is recorded correctly** — *Automated*. Insert one synthetic PAID
   delivery order, call `transition_order_fulfillment_status(id, 'SHIPPED', 'UPS', 'TEST-TRACK')`.
   Pass: `success=true`, `transitioned=true`, `event_id` is a real uuid; a matching row exists in
   `MapleOrderFulfillmentEvent` with `fromStatus='IN_PRODUCTION'`, `toStatus='SHIPPED'`.
8. **An idempotent repeat is detected correctly** — *Automated*. Call the same RPC again with the
   same arguments. Pass: `transitioned=false`, `event_id=null`, no second event row inserted.
9. **Concurrent transitions resolve correctly** — *Automated*. Runbook §10 step 2: two truly
   concurrent calls (parallel tool invocations, same method already used for
   `claim_square_order_creation` per `docs/payment-idempotency-design.md`) against one synthetic
   order. Pass: exactly one `transitioned=true`; exactly one event row exists afterward.

## C. Notification event creation, outbox claims, retry, crash recovery

10. **Notification event creation** — *Automated*. Subsumed by item 7 — the event row itself IS
    the "notification-eligible event." No separate creation step exists; confirming item 7 passed
    confirms this.
11. **Concurrent outbox claims** — *Automated*. Runbook §10 step 4, using
    `fulfillmentNotificationOutbox.pglite.test.ts`'s exact `claimFresh` SQL against the real event
    row from item 7. Pass: exactly one of two concurrent claim attempts returns a row.
12. **Notification retry (a failed send doesn't lose the event)** — *Automated*. Claim the event,
    do NOT call the markSent-equivalent UPDATE, wait past the lease window (or back-date
    `notificationClaimedAt`), then re-claim. Pass: the second claim succeeds — this is
    `fulfillmentNotificationOutbox.pglite.test.ts`'s stale-claim test, re-run against staging's
    real instance instead of the local disposable one.
13. **Crash recovery (a claimant that never reports back doesn't permanently block the event)** —
    *Automated*. Same as item 12 — a "crash" and a "slow retry" look identical from the outbox's
    point of view (no markSent, no release, lease expires) — this single test covers both framings.
14. **Notification outbox gate, enabled against real staging** — *Manual*. With
    `FULFILLMENT_NOTIFICATION_OUTBOX_ENABLED=true` set in Preview's environment (staging only, not
    Production), mark a synthetic delivery order "Shipped" through the real `/admin` UI. Confirm:
    (a) the status updates correctly in the UI, (b) exactly one email send attempt appears in
    Resend's dashboard/logs, (c) clicking "Mark Shipped" again (already shipped) produces no
    second email. This is the one item in this checklist that actually exercises the gated code
    path end-to-end, as opposed to its individual pieces.

## D. Postage-purchase claim concurrency and reconciliation

15. **Postage claim concurrency** — *Automated*. Runbook §10 step 4's equivalent for
    `MapleOrderShippingQuote`, using `chitChatsPostagePurchaseClaim.pglite.test.ts`'s exact
    `claimFresh` SQL against a synthetic quote row. Pass: exactly one of two concurrent claims
    succeeds.
16. **Ambiguous purchase reconciliation** — *Automated*. Mark a synthetic claim
    `RECONCILIATION_REQUIRED` (the SQL `markReconciliationRequired` issues), then attempt a plain
    claim and a stale-reclaim attempt. Pass: both fail — `RECONCILIATION_REQUIRED` blocks every
    claim path, with no timeout that makes it retryable on its own. Then call the
    `resolveReconciliation` SQL with `confirmedPurchased=false`. Pass: a plain claim now succeeds.
    **At no point in this item does a real Chit Chats API call occur** — this tests the local
    claim-state SQL only, exactly matching `chitChatsPostagePurchaseClaim.pglite.test.ts`'s own
    tests, just against real staging Postgres instead of the local disposable instance.
17. **Postage-purchase gate stays OFF** — *Automated, and the single most important check in this
    entire document*. `echo $CHIT_CHATS_POSTAGE_PURCHASE_ENABLED` (or check Vercel's Preview env
    vars directly) — confirm this is unset/not `"true"` in every environment, independent of
    whether `POSTAGE_PURCHASE_DURABLE_CLAIM_ENABLED` (a different, unrelated gate) is ever turned
    on for testing item 15/16. Enabling the durable-claim gate never implies enabling real
    purchasing — confirm both gates independently.

## E. Existing functionality must continue working (regression)

18. **Existing order functionality** — *Manual*. Through the real `/admin` UI: open an existing
    (pre-this-batch) synthetic order, confirm its detail page, line items, and file downloads
    still render correctly.
19. **Existing quote functionality** — *Manual*. Submit a new quote request through the real
    public form; confirm it appears in `/admin/quotes`, status transitions work, the 48-hour
    unanswered banner still computes correctly.
20. **Shipping-rate calculation** — *Manual*. Add a product to cart, proceed to checkout with a
    real Canadian delivery address; confirm a real Chit Chats rate still quotes correctly (this
    path is untouched by 017–020, but regressions in shared code are exactly what a release gate
    should catch).
21. **Square Sandbox checkout** — *Automated (already exists)*. Re-run `liveAcceptance.spec.ts`'s
    UAT-11 (`npx playwright test e2e/uat/liveAcceptance.spec.ts -g "UAT-11"`) against the Preview
    pointed at staging. Pass: real Sandbox payment + order creation succeeds, exactly as it does
    today (confirmed again this round, 71/76 full-suite baseline preserved).
22. **Customer tracking display** — *Manual*. On `/order/[reference]/confirmation` for the
    synthetic shipped order from item 14, confirm the carrier/tracking number display correctly
    and the page makes no claim beyond what staff actually entered.
23. **Admin fulfillment behavior** — *Manual*. Walk the full fulfillment state machine for one
    synthetic delivery order and one synthetic pickup order through the real `/admin` UI
    (Awaiting production → In production → Shipped/Ready for pickup → Completed), confirming the
    UI's available-actions list matches `orderFulfillment.ts`'s state machine at every step, and
    that the confirm-before-Completed step still appears.

## Cleanup

After every item above: delete all synthetic rows created (`MapleOrder` cascades to
`MapleOrderLine`/`MapleOrderFulfillmentEvent`/`MapleOrderShippingQuote`/`PaymentAttempt` via their
existing foreign keys — confirmed in 002/014/015's own `on delete cascade` clauses). Confirm zero
`MO-TEST-%`/`MI-TEST-%` rows remain in any of the five affected tables before closing out this
checklist.

## What this checklist does NOT cover (by design)

- A real Chit Chats purchase (any environment) — never in scope anywhere in this engagement.
- A real customer-facing email — item 14 checks Resend's own send log/dashboard, never a real
  customer inbox.
- Production — this entire document is staging-only; nothing here is written to apply to
  `maple-imprint-catalogue` (`ovqkwedpwmuusnijbxro`).
