# Shipping configuration

The single entry point for everything needed to activate real Chit Chats shipping in Production.
It is an index — detailed procedures live in the documents it links to, not duplicated here.

**Current state**: the full Chit Chats integration (rate-fetching, caching, concurrency-safe
quote coordination, packaging-profile resolution, the $300 free-shipping policy, checkout UI) is
already built and activated in **Preview only** — see `docs/chit-chats-production-readiness.md`
for the complete evidence trail. Production still uses `FreeShippingProvider` (ships everything
free, no threshold) until a separate, deliberate decision activates the real policy there too.
**No real postage has ever been purchased, and no real shipment has ever been created** in any
round of this engagement.

## 1. Chit Chats credentials required

| Variable | Status | Notes |
|---|---|---|
| `CHIT_CHATS_API_ACCESS_TOKEN` | Present locally and in Preview | Real production credential — no sandbox exists for Chit Chats at all |
| `CHIT_CHATS_CLIENT_ID` | Present locally and in Preview | Client ID `208241` (confirmed, see `chit-chats-production-readiness.md`) |
| `CHIT_CHATS_ENVIRONMENT` | Present, must be `"production"` | `staging.chitchats.com` is confirmed unreachable (404) for this account — this is correct, not a bug |

**For Production**: these three variables are deliberately absent from Production's Vercel
config today (confirmed in `docs/environment-variable-matrix.md`) — `resolveShippingProvider`
keeps Production on `FreeShippingProvider` regardless, so adding them early would do nothing and
risks confusion. Add them only alongside the deliberate code change in section 9 below.

## 2. Origin address

**Unresolved business question, not something this codebase will silently reconcile**: the Chit
Chats account's on-file Settings → Returns address differs from `BUSINESS.addressLine1`/
`addressLine2` in `src/lib/constants.ts` (the address this website publishes for Ottawa pickup).
Owner-reported 2026-11-15, still unresolved. **Owner action needed**: confirm which address is
correct for (a) customer-facing Ottawa pickup and (b) Chit Chats ship-from/returns — they may or
may not be the same address. See `pickupLocation.ts`'s header for where this is flagged in code.

## 3. Packaging weight and dimensions

**Zero packaging profiles exist today** (`packagingProfiles.ts`'s `PACKAGING_PROFILES` is empty).
`size_x`/`size_y`/`size_z` are confirmed **required** fields on Chit Chats' own `POST /shipments`
schema — this means **no real rate can succeed for any product** until at least one real,
owner-measured profile exists. Full measurement procedure:
`docs/packaging-measurement-worksheet.md`. Once added, `ChitChatsShippingProvider.getOptions()`
picks it up automatically — no further code change needed for that specific product.

## 4. Supported destination countries

Confirmed in code (`ShippingAddressInput`, `canadianTaxRates.ts`): this checkout is
**Canada-only** today — province/postal code validation (`validatePostalCode`) and the tax
provider both assume a Canadian address. **No US or international shipping support exists in this
codebase.** Building it would mean: a non-Canadian address-validation path, customs fields (see
section 6), and confirming Chit Chats' own supported destinations for this account — none of
which this round invented, per the standing "never fabricate business scope" rule. Treat
international shipping as a separate, future feature request, not a gap in what exists today.

## 5. Free-shipping geographic eligibility

**Preserved exactly as documented, not changed this round**: free shipping applies to Canadian
orders with a merchandise subtotal of $300.00 CAD or more (before tax and shipping), **and only
after a real Chit Chats rate request confirms the destination is actually serviceable** —
`ChitChatsShippingProvider` never grants free shipping on an unserviceable/unreachable
destination; a failure always surfaces as "request a shipping quote," never a fabricated $0 rate.
This is narrower than "free shipping is free, period" — Maple still pays Chit Chats' real rate for
every order under $300, and the *business* absorbs the cost of orders $300+, the carrier does not
ship for free. No change to this policy's geographic scope (Canada-only, matching section 4) was
made or considered this round.

## 6. Customs information

**Not applicable today** — this checkout is Canada-only domestic shipping (section 4); customs
descriptions, declared values, country-of-origin, and harmonized tariff codes only become
relevant if/when international shipping is built as a separate feature. Nothing here was invented
in anticipation of that.

## 7. Label purchasing permissions

**Implemented against Chit Chats' confirmed API contract this round, but kept unreachable.**
`chitChatsPostagePurchase.ts`'s real network call (`PATCH /shipments/{id}/buy`) is now a real
implementation — auth, timeout, non-2xx handling, response parsing, and a distinct "ambiguous
outcome" error for a timeout/network failure/unparseable 2xx during the buy call itself (which
must never be read as a confirmed failure or auto-retried) — but it stays behind
`CHIT_CHATS_POSTAGE_PURCHASE_ENABLED`, an explicit env var gate that defaults to disabled
(`chitChatsPostagePurchaseGate.ts`) and has never been set to `true` in any environment this
engagement has access to. **Why it's still gated, not activated**: Chit Chats has no sandbox; the
real credentials in `.env.local`/Preview are production credentials; flipping the gate creates a
route that could spend real money the instant it's reachable. See section 9 for the exact
activation sequence once explicitly approved.

**Duplicate-purchase protection** (admin path, `purchasePostageForOrder`): before every purchase
attempt, the code calls the real, read-only `GET /shipments/{id}` and inspects Chit Chats' own
`status` field (confirmed values: `unpaid`, `pending`, `ready`, `postage_requested`,
`postage_purchase_failed`) — a shipment already `ready` (or carrying a non-null `purchase_amount`)
is reported as already purchased and never bought again; one showing `postage_requested` (a
purchase actively processing) is reported as needing reconciliation and is also never bought
again. This is durable and migration-free: Chit Chats' own record is the source of truth,
consulted fresh every time, not a local cache that could be stale or never written.
`MapleOrderShippingQuote` (migration 015) has no `purchasedAt` column of its own — adding one was
considered and deferred (would need a migration, and Supabase staging access was unavailable this
round to test one against). A same-process, (orderId, shipment) — scoped in-memory lock closes the
realistic remaining gap (a double-click/retry landing on the same warm instance); it is not a
claim of cross-instance durability.

**Round 12 update**: the GET-status preflight above is real, durable, cross-instance protection
for "was this already purchased" (Chit Chats' own record), but reviewed critically this round, it
does NOT close the narrow window where two requests on two DIFFERENT Vercel instances both observe
a safe-to-buy status before either has called buy — Chit Chats' own docs are silent on whether a
second concurrent buy call for the same shipment is itself safe, and that can't be tested without
risking a real double purchase. `supabase/migrations/019_postage_purchase_claim.sql` +
`chitChatsPostagePurchaseClaim.ts` design and implement a durable, Postgres-level claim
(PURCHASE_IN_PROGRESS / PURCHASED / RECONCILIATION_REQUIRED, with CAS claim/release/resolve
operations) that closes this specific gap — fully unit-tested against an in-memory fake (13 tests)
plus 8 composite multi-instance scenario tests. **Round 13**: the underlying SQL is now also
verified against genuine PostgreSQL (`@electric-sql/pglite`, a real disposable local instance —
see `docs/technical-release-certificate.md` row 37), including a real concurrent-claim test
proving exactly one of two simultaneous requests wins. **Round 14**: NOW WIRED into
`purchasePostageForOrder`, behind a new, separate, default-OFF gate
(`POSTAGE_PURCHASE_DURABLE_CLAIM_ENABLED` — distinct from the real-purchase gate above, which
stays off regardless). Safe to have wired in before migration 019 is applied anywhere real: the
claim store throws a distinct `ChitChatsPostagePurchaseClaimSchemaError` on any database error
(e.g. the columns don't exist yet), which `purchasePostageForOrder` catches explicitly rather than
crashing or misreporting "already purchased." **Round 15 fail-closed fix**: that catch only
degrades to the non-durable path while the real-purchase gate is OFF (the only state this
engagement has ever run it in) — if real purchasing is ever ALSO on, the same error instead throws
a hard `ChitChatsPostagePurchaseCoordinationRequiredError` and refuses to purchase. The same
applies to the claim gate being off at all, and to losing a concurrent claim race: once real
purchasing is on, durable coordination is mandatory, not a best-effort nicety. Still
**NOT applied to Supabase staging** (no staging access exists this round either) — see
`docs/staging-migration-runbook-017-020.md` for the exact activation sequence, and
`docs/staging-acceptance-checklist.md` items 15-17 for how to verify it once applied. Moot in
practice today regardless: the real-purchase gate above remains disabled. The admin UI
(`PostagePurchaseControl.tsx`) requires an explicit confirm step before calling this route at all,
and the route itself (`/api/admin/orders/[reference]/purchase-postage`) separately rejects any
request missing `confirm: true` — a client bypassing the UI entirely still can't skip
confirmation.

## 8. Tracking setup

- **No webhook support exists in the Chit Chats API at all** (confirmed against the live spec —
  searched for every mention of "webhook," found none). Any general automated tracking-status sync
  would require polling `GET /shipments/{id}`, not a push mechanism.
- **General polling was investigated again this round and is still NOT justified**: no real
  shipment has ever been purchased in any environment this engagement has access to (section 7's
  gate has never been enabled), so there is nothing real yet to poll the status of, and building a
  general poller against shipments that don't exist would be speculative, not real coverage. The
  current staff-managed model is preserved.
- **One narrow, already-justified use of polling DOES exist now**: `purchasePostageForOrder`'s
  duplicate-purchase preflight (section 7) re-checks `GET /shipments/{id}` every time it's called
  — including when staff retry after an "ambiguous outcome" error. This is safe specifically
  because it's read-only, bounded (one check per button click, not a timer), and resolves a real,
  named problem (confirming whether an uncertain purchase actually happened) rather than
  speculative tracking-status sync.
- **Today's real tracking mechanism is 100% staff-managed**: staff manually enter a carrier name
  and tracking number when marking an order "Shipped" (`OrderFulfillmentControl.tsx`), displayed
  to the customer on `/order/[reference]/confirmation`. This is accurate and sufficient for the
  current fully-manual fulfillment workflow.
- A real, documented Chit Chats public tracking link (`https://chitchats.com/tracking/{id}`,
  confirmed against the live spec) is now shown to **staff only** next to the stored quote's
  draft shipment id — not customers, since that id is the checkout-time rate-quote draft, not
  necessarily what was actually shipped (postage purchasing was never activated).

## 9. Notification setup

- `shipmentConfirmationEmail()` and `deliveryConfirmationEmail()` (`templates.ts`) fire
  automatically when staff mark a delivery order `SHIPPED`/`COMPLETED`, using the existing Resend
  infrastructure (`sendEmail()`) — never throws (confirmed/fixed round 12: it used to be possible
  for a genuine Resend network failure to propagate as an uncaught exception, turning a
  *successful* fulfillment transition into what looked like a failed staff request); fails
  gracefully (logs, returns `false`) if `RESEND_API_KEY`/`RESEND_FROM_EMAIL` aren't configured or
  the send genuinely fails, same posture as every other email in this codebase. Duplicate-send
  protected: only fires on a genuine new transition, not a repeat.
- **Round 12 finding, fixed**: the order-confirmation email (`fulfillOrder.ts`, a separate flow
  from the two above — fires once, right after payment) used to mark `emailSentAt` even when the
  send had actually failed, which permanently blocked the one-and-only retry opportunity
  (`already_emailed`) for that customer's confirmation email — a real "lost notification, never
  retried" bug. `emailSentAt` is now only set on a confirmed-successful send.
- `018_fulfillment_notification_outbox.sql` + `fulfillmentNotificationOutbox.ts` design and
  implement a durable, claimable, retryable outbox for the SHIPPED/COMPLETED emails specifically
  (built on `MapleOrderFulfillmentEvent`'s existing one-row-per-genuine-transition guarantee),
  fully unit-tested (12 tests) against an in-memory fake plus composite multi-instance scenarios.
  **Round 13**: the real SQL behind this (migration 017's `event_id` + 018's claim columns) is
  also verified against genuine PostgreSQL (`@electric-sql/pglite`, a real disposable local
  instance), including real concurrent-claim behavior. **Round 14**: NOW WIRED into the
  fulfillment route, behind a new, default-OFF gate (`FULFILLMENT_NOTIFICATION_OUTBOX_ENABLED`),
  with a structural self-check (`"transitioned" in result`, present only once migration 017 is
  actually applied) before ever trusting the new path — so enabling the gate before the migration
  lands safely falls back to the original, currently-deployed behavior instead of breaking it.
  Still **NOT applied to Supabase staging** (no access exists this round either) — see
  `docs/staging-migration-runbook-017-020.md` for the exact activation sequence and
  `docs/staging-acceptance-checklist.md` item 14 for how to verify the gated path once applied.
- `OWNER_NOTIFICATION_EMAIL` remains unset in both Preview and Production — not a shipping-specific
  gap, tracked separately in `docs/OWNER-GO-LIVE-ACTIONS.md`.

## 10. Environment variables — full reference

See `docs/environment-variable-matrix.md`'s "Chit Chats" section for the complete table (which
variables, which environment, required vs. optional, safe validation method). Not duplicated here.

## 11. Production activation procedure

In dependency order — each step assumes the previous ones are done. **None of this has been
executed; this is the plan, not a log of completed work.**

1. **Owner resolves section 2** (origin address discrepancy).
2. **Owner measures and provides at least one real packaging profile** (section 3,
   `docs/packaging-measurement-worksheet.md`).
3. **Owner confirms geographic scope stays Canada-only for launch**, or explicitly requests
   international support as a separate, scoped feature (section 4).
4. **Run `scripts/chit-chats-production-rate-check.mjs`** (dry run first) against the now-real
   values from steps 1–2 to confirm the request shape is accepted as-is.
5. **Flip `resolveShippingProvider`'s Production branch** (`shippingProvider.ts`) from
   `FreeShippingProvider` to the real `ChitChatsShippingProvider` — a one-line, reviewed code
   change, the same pattern `resolveTaxProvider` already follows for tax.
6. **Add the three Chit Chats env vars to Production's Vercel config** (section 1) — only after
   step 5's code is already deployed, never before (adding credentials Production doesn't use
   yet accomplishes nothing and risks confusion).
7. **Separately, only when the owner explicitly wants real label purchasing**: the real
   `PATCH /shipments/{id}/buy` call is already implemented in `chitChatsPostagePurchase.ts` (not a
   stub anymore) — this step is now just setting `CHIT_CHATS_POSTAGE_PURCHASE_ENABLED=true` in the
   target environment, a deliberately separate, later decision from steps 1–6 (which only activate
   real *rate quoting*, not purchasing). Requires explicit, in-the-moment owner approval for the
   first real purchase, mirroring the real-card-payment approval pattern already established for
   Square — and, before flipping it anywhere real postage would actually be bought, a real
   end-to-end test against Chit Chats' real account for ONE low-cost shipment, watched manually,
   since no sandbox exists to rehearse this safely first.
8. **Run the full GO/NO-GO checklist** (`docs/production-launch-runbook.md`) before announcing
   real shipping rates are live.

## 12. Safe rollback procedure

- **Rolling back real rate quoting** (step 5 above): revert `resolveShippingProvider`'s
  Production branch back to `FreeShippingProvider` — a one-line code revert + redeploy, no data
  migration involved. Orders already placed under the real policy are unaffected (the rate was
  already charged and recorded; reverting only changes behavior for *future* orders).
- **Rolling back label purchasing** (step 7, if ever activated): set
  `CHIT_CHATS_POSTAGE_PURCHASE_ENABLED` back to unset/false (a config change, not a code revert —
  the gate was deliberately designed this way so a rollback never requires a redeploy) — any
  already-purchased postage is unaffected (Chit Chats' own dashboard is the source of truth for
  real purchased shipments, not this codebase).
- **No Production migration is required for anything in this document** — the Chit Chats-related
  tables (migration 010) are additive and already applied to staging; nothing here proposes a new
  schema change for Production specifically.
