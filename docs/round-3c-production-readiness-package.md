# Round 3C — final production-readiness package
**2026-12-27, written against `checkout-recovery-round3` after this round's own audit and the new
work it produced (payment-amount reconciliation, a genuine Sandbox browser checkout, fulfillment-
guard hardening, order notes). No new Production access performed. This is a consolidation and
extension of existing docs, not a replacement — each section below cites the detailed source
rather than re-deriving it, except where this round found something new.**

## 1. Migration dependency chain — 009 through 028, not just 011–014/021/023/024

`docs/migration-and-backup-readiness-2026-12-27.md` already gives the authoritative 009→027
runbook (built from `migrationBatch009to027.pglite.test.ts`'s real rehearsal) and correctly
identifies 011→014 as the hard checkout-activation blocker and 021+023 as a must-deploy-together
pair. That table is still accurate and is not repeated here. This round adds exactly one migration
on top, confirmed this round by direct rehearsal (not assumed):

- **028 (`028_order_notes.sql`)** — additive only: one nullable `orderNotes` text column on
  `MapleOrder` with a 500-character check constraint, mirroring the app-level
  `validateOrderNotes()` cap. No function signature change, no grant change, idempotent
  (`add column if not exists`, confirmed by applying it twice in
  `migrationBatch009to027.pglite.test.ts`'s new "028" test). Depends on nothing but the base
  `MapleOrder` table (001/002) — can be applied any time after 027, in any order relative to the
  009–027 batch's own internal dependencies, since it touches no function or constraint any other
  migration in the chain reads.
- **No new migration was needed for the per-line supplier SKU half of Phase 7's request** — see
  §6 below for why that's a genuine, separate, out-of-repo gap, not a deferred schema change.

**Updated full ordered chain:** 009, 010, 011, 012, 013, 014, 015, 016, 017, 018, 019, 020, 021,
023 *(together with 021)*, 022, 024, 025, 026, 027, 028. (022's position relative to 021/023 is
unchanged from the existing runbook — it's independent, index-only.)

## 2. Backup readiness — unchanged conclusion, re-confirmed

`docs/migration-and-backup-readiness-2026-12-27.md` §2's conclusion stands exactly as written: **a
real encrypted backup of real Production data has never been completed and verified.** Nothing
this round touched Production or the backup tooling, so there is nothing new to report here — this
remains the single hard precondition before any migration (009–028) is applied to Production.

## 3. Square Production configuration checklist

From `docs/environment-variable-matrix.md`'s Square table, cross-checked against this round's own
findings:

- [ ] `NEXT_PUBLIC_SQUARE_ENVIRONMENT=production`, `SQUARE_ACCESS_TOKEN`, `NEXT_PUBLIC_SQUARE_APPLICATION_ID`,
      `NEXT_PUBLIC_SQUARE_LOCATION_ID` all set to real Production values (present but not
      independently value-confirmed per the matrix — still true, needs the owner's own dashboard
      check since no credential can be read here).
- [ ] `SQUARE_WEBHOOK_SIGNATURE_KEY` set to the real Production webhook's signing key.
- [ ] This round's new `externalDispatchGuard.ts` order-location provenance check (§5 below) means
      Production's `NEXT_PUBLIC_SQUARE_LOCATION_ID` must be the **exact** location every real
      Production order's `MapleOrder.squareLocationId` was stamped with at creation — if this value
      is ever rotated in Vercel without a clear reason, every already-PAID order's fulfillment
      dispatch (Sheets logging, n8n handoff) would start being silently simulated instead of real,
      not because deployment identity changed but because the stored vs. current location id now
      disagree. Not a bug — exactly the intended fail-safe — but worth knowing before rotating it.

## 4. Webhook configuration checklist — Phase 4, still genuinely blocked

This round built `src/app/api/admin/dev/webhook-subscription-check/route.ts`, a read-only,
admin-session-gated route that calls `square.webhooks.subscriptions.list({ includeDisabled: true })`
and returns sanitized subscription metadata (id, name, enabled, eventTypes, notificationUrl,
apiVersion, createdAt/updatedAt, notificationUrlMatchesConfigured, missingEventTypes) —
`signatureKey` deliberately never included. **It could not be exercised this round**: there is no
way for this session to authenticate as admin without the real `ADMIN_PASSWORD` secret, which must
never be read, decrypted, or guessed. To close this gap, the owner needs to either:

1. Log into `/admin` on the deployed Preview themselves, then visit
   `/api/admin/dev/webhook-subscription-check` directly in that same browser session, and share
   (or just confirm) the `enabled`/`eventTypes`/`notificationUrlMatchesConfigured` fields back; or
2. Grant a future session genuine admin access for this one read-only check.

Until one of those happens, "does a Sandbox webhook subscription genuinely exist, with the right
URL and event types, and has at least one real payment's webhook been confirmed delivered and
processed" remains **unconfirmed** — the synchronous `/api/checkout/pay` success path (confirmed
working end-to-end this round, see the main report) does not, by itself, prove webhook delivery
ever happens at all.

## 5. Fulfillment environment controls — hardened this round

`src/lib/server/externalDispatchGuard.ts`'s `canDispatchRealFulfillmentSideEffect()` previously
checked only deployment identity (`VERCEL_ENV === "production" && NEXT_PUBLIC_SQUARE_ENVIRONMENT
=== "production"`) — sound, but, per this round's own audit, not sufficient against a Sandbox-
origin order row somehow present in the Production database (a manual data-migration mistake,
staff reprocessing of an old/synthetic row, a background job pointed at the wrong table). It now
also accepts an optional `orderSquareLocationId`, threaded through from every call site that has a
specific order row in hand (`markOrderPaidAndNotify`'s Sheets/n8n dispatch, `recordRefundAndNotify`'s
Sheets dispatch) — Sandbox and Production are entirely separate Square accounts with their own
location ids, so a genuine Production order's stored `squareLocationId` can only match the current
deployment's own configured location id if it was truly created under this same Production Square
account. Callers with no specific order in hand (the admin diagnostic routes,
`chitChatsPostagePurchaseGate.ts`'s purchase flag) are unaffected — they keep the plain deployment-
level check, unchanged. Covered by 4 new unit tests in `externalDispatchGuard.test.ts`; full suite
green (831/831) after the change.

No other item from this round's explicit checklist (delayed outbox processing, scheduled retry
jobs, manual staff reprocessing, background tasks, incorrectly inherited env vars, missing/mixed
configuration) was found to have its own separate, distinct gap beyond what the above closes —
every dispatch call site in this codebase already routes through
`canDispatchRealFulfillmentSideEffect()`, confirmed by grepping every call site this round (see
main report).

## 6. Supplier SKU — confirmed out of scope for this repo, not deferred

Phase 7 asked for per-line supplier SKU support. Confirmed this round by reading
`src/lib/products.ts` and `src/lib/productCapability.ts`: **this frontend has no per-SKU catalogue
at all** — a subcategory *is* the product here, with no supplier style/color/size code ingested
anywhere in this repo's own data model. Supplier SKUs exist only in the separate `catalogue-engine`
repo's ingestion pipeline (`SSActivewearConnector.ts` and similar). Adding a `supplierSku` column
to `MapleOrderLine` with nothing to populate it would be a schema change with no real data behind
it. Closing this properly requires catalogue-engine to start capturing and exposing a per-variant
supplier code, which this repo's product pages/cart/checkout could then read and pass through —
real but out-of-repo work, not something to fake here.

## 7. Shipping measurement requirements

Unchanged from `docs/packaging-measurement-worksheet.md` / `docs/shipping-configuration.md` — not
re-audited this round; nothing in this round's work touched packaging/weight data.

## 8. Tax-registration confirmation

Unchanged — `src/lib/checkout/taxProvider.ts`'s Ontario HST calculation was re-verified this round
(four independent ways, see main report) to be arithmetically and structurally correct wherever it
runs, but **whether Maple Imprint is actually HST-registered for real Production charges is a
business/legal fact only the owner can confirm**, not something any code reading can establish.
Preserved exactly as a deliberate, owner-dependent configuration point, same as prior rounds.

## 9. Deployment order, smoke test, rollback

`docs/deployment-and-rollback-procedure-2026-12-22.md` is still structurally accurate (merge
command, post-deploy curl checks, rollback paths) — re-read in full this round, nothing in it
contradicts anything found this round. Two updates for this round's own changes:

- Its pre-deployment checklist item 2 ("migrations 009–027 applied") should now read **009–028**.
- Its item 3 (full regression suite count) is stale (`769/769`) — this round's actual current count
  is **831/831** (`npm test`), with `npx tsc --noEmit` and lint both clean, confirmed moments before
  this doc was written.

No other change to that document's deployment steps, verification steps, or rollback procedure is
needed — they remain correct and are not duplicated here.
