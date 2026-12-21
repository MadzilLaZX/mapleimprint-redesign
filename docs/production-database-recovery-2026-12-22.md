# Maple Imprint — Production Database Recovery Report
**2026-12-22 — consolidated report per the Production Database Recovery directive**

All work below stayed inside the directive's authorization boundaries: no Production migration was applied, no Production data was exported or touched, no live payment or refund was made, checkout was not reactivated, and no credential value was ever displayed. Project identity confirmed throughout: `maple-imprint-catalogue`, ref `ovqkwedpwmuusnijbxro`, region `ca-central-1`, status `ACTIVE_HEALTHY`.

---

## 1. Checkout is safely disabled — confirmed

- `CHECKOUT_DISABLED=true` is live in Vercel Production (added today, requires-redeploy caveat already documented in the var's own code comment).
- The route it gates (`/api/checkout/pay`) was verified live via direct `curl`: returns `503` with the new customer-facing message. Homepage and shop remain `200` — nothing else was touched.
- `CheckoutClient` now reads the flag server-side and renders `CheckoutDisabledPanel` **before** the Square SDK/card iframe ever loads — not just on a failed Pay click. Verified with a real scripted browser run against a live local server with the flag set: disabled panel visible, Pay button never rendered, no Square iframe requested, "Request a Quote" correctly prefills the real cart and navigates to `/contact?type=quote`, plus a phone/email fallback.
- Preserved and unaffected: carts, Studio, browsing, quote requests, order persistence/webhooks for already-created orders, and all previously-paid orders.
- Shipped in commit `0d66046`, already on `master` and deployed to Production.

## 2. Exact Production migration status (queried directly, not assumed)

`list_migrations` against `ovqkwedpwmuusnijbxro` right now shows the last applied migration is **`008_supplier_product_weight`**. Reading the full history back further confirms migrations 001–008 (under Supabase's own auto-generated names/timestamps from the out-of-band SQL-editor process used for every migration here) are all present, with a few extra ad-hoc patches to the migration-007 function visible as separate history entries. **Nothing newer than 008 has ever been applied to Production.** `supabase/migrations/` on disk has 27 files, 001–027, confirmed via a fresh directory listing — no file newer than 027 exists.

**Outstanding: 19 migrations, 009 through 027.**

## 3. Exact proposed migration batch

Read in full, in file order, directly from disk (not from memory of earlier docs). Must be applied strictly in this order — later migrations alter or depend on functions/columns earlier ones create.

**Tier 1 — purely additive or pure permission-hardening, zero behavior change for anything already working:**

| # | File | What it does | Risk |
|---|---|---|---|
| 009 | restrict_payment_function_permissions | Revokes PUBLIC/anon/authenticated EXECUTE on `mark_order_paid_and_sync_attempt`, grants service_role only | Low — tightens a permission that RLS already made inert |
| 010 | chit_chats_shipping_quotes | New table `ChitChatsShippingQuote`, deny-all RLS | Low — new table, dormant (current shipping provider doesn't instantiate the coordinator that would use it) |
| 012 | scope_payment_reconciliation_to_in_flight_attempt | In-place fix to `mark_order_paid_and_sync_attempt` (same signature, grants preserved) | Low — bug fix, no schema change |
| 015 | order_shipping_quote | New table `MapleOrderShippingQuote`, deny-all RLS | Low — new table |
| 018 | fulfillment_notification_outbox | Adds nullable columns + partial index to `MapleOrderFulfillmentEvent` | Low — additive, dormant until `FULFILLMENT_NOTIFICATION_OUTBOX_ENABLED` is set |
| 019 | postage_purchase_claim | Adds nullable columns to `MapleOrderShippingQuote` | Low — additive, dormant until `CHIT_CHATS_POSTAGE_PURCHASE_ENABLED` is set |
| 020 | pin_function_search_path | `ALTER FUNCTION ... SET search_path` on 3 existing functions | Minimal — config-only, idempotent |
| 022 | maple_order_square_id_indexes | 2 new indexes on `MapleOrder` | Low — brief write-lock during index build, table is small today |
| 024 | rate_limit_bucket | New table `RateLimitBucket` + function `check_rate_limit` | Low — new table/function. **Signature confirmed to match the real app's call site** (`src/lib/server/rateLimit.ts`) in the local rehearsal below |
| 025 | form_submission_idempotency | New table `FormSubmissionIdempotency` | Low — new table |
| 026 | refund_notification_retry | Adds columns to `ProcessedSquareRefund`; replaces `record_order_refund` in place (same 4-arg signature, grants preserved) | Low — additive + correctly-handled in-place replace |
| 027 | revoke_public_rls_auto_enable | Revokes EXECUTE on `rls_auto_enable()` from anon/authenticated/public | Low — confirmed this function is an event-trigger function anon/authenticated could never actually invoke; purely defensive |

**Tier 2 — additive, but changes a function signature or adds real new surface (each correctly re-asserts grants on the new overload — verified in the rehearsal):**

| # | File | What it does | Risk |
|---|---|---|---|
| 011 | checkout_attempt_id | Adds nullable `checkoutAttemptId` to `MapleOrder` + partial unique index | Low-medium — **the deployed app's `/api/checkout/pay` code already references `checkoutAttemptId`**; this column doesn't exist on Production yet. Not a live problem only because checkout is currently disabled — this is a hard prerequisite before checkout can ever be reactivated |
| 013 | scope_payment_reconciliation_by_idempotency_key | New 5-arg overload of `mark_order_paid_and_sync_attempt` (old 4-arg dropped, new grants set) | Medium — signature change, handled correctly |
| 014 | order_fulfillment_status | Adds nullable fulfillment columns to `MapleOrder`; new table `MapleOrderFulfillmentEvent`; new function `transition_order_fulfillment_status`; re-creates `mark_order_paid_and_sync_attempt` (same 5-arg signature, grants preserved) | Medium — real new feature surface, but additive only |
| 016 | square_order_creation_claim | Adds nullable `squareOrderCreationClaimedAt` to `MapleOrder` + new function `claim_square_order_creation` | Low-medium — additive |
| 017 | fulfillment_transition_flag | DROP+CREATE of `transition_order_fulfillment_status` adding 2 return columns (new grants set) | Medium — return-shape change; existing caller destructures named fields so it tolerates the extra columns without an application change |
| 023 | refund_idempotency_by_square_refund_id | New table `ProcessedSquareRefund`; new 4-arg overload of `record_order_refund` (old 3-arg dropped, new grants set) | Medium — signature change, handled correctly |

**Tier 3 — the one non-purely-additive change:**

| # | File | What it does | Risk |
|---|---|---|---|
| 021 | refund_tracking | Drops and re-adds `MapleOrder`'s status CHECK constraint, widening it from 4 allowed values to 6 (adds `PARTIALLY_REFUNDED`, `REFUNDED`); adds `refundedCents` column; new function `record_order_refund` | Low-medium, not high — the new constraint is a strict superset of the old one, so every existing row's current status remains valid with zero data change. The constraint swap does trigger a full validation scan of `MapleOrder`, taking a brief lock proportional to table size (expected sub-second at current order volume, not a large table). Recovery if ever needed: rollback script is in the file's own header |

No migration in the batch drops a column, drops a table, or deletes/overwrites existing row data anywhere in 009–027.

## 4. Backup and recovery readiness

- The organization is on Supabase's **Free tier** (confirmed via `get_organization`: `plan: free`) — this is a hard plan limitation, not a setting: **zero automatic backups exist or can exist** on this tier. Daily backups require Pro ($25/mo); Point-in-Time Recovery requires a paid add-on on top of Pro. This fully explains the "No backups" the dashboard shows.
- I am not authorized to upgrade the plan myself (billing change, outside this engagement's authorization). **Recommendation: upgrade to Pro before applying the migration batch**, specifically for the daily backup — this is the single highest-leverage risk reduction available for the actual migration step.
- Safe, no-cost partial backup already captured this engagement (schema-only, no customer data): full current RLS policy list, full function definitions, confirmed trigger inventory (zero), extension list, and the exact migration history shown in section 2 above.
- I have **not** exported any customer data, order data, or Storage artwork anywhere, per the explicit instruction. If a full data + artwork backup is wanted without a plan upgrade, that requires the owner to run `pg_dump` (or Supabase's dashboard export) and a Storage bucket sync themselves — I can write the exact commands on request, but will not run or receive the output of that export myself.

## 5. Migration rehearsal results

Rehearsed the full batch against an isolated, disposable local Postgres (`@electric-sql/pglite`, a real embedded Postgres engine — confirmed `PostgreSQL 19.0 (PGlite 0.6.1)` — no Docker, no network, nothing resembling Production touched). Reconstructed Production's actual pre-migration schema from `list_tables`, loaded synthetic orders/designs/customers, then applied every real migration file 001–027 in order (008 and 027 each have one documented, honest local-only limitation, both unrelated to migration correctness — see below).

Result: **all 25 directly-applicable migrations applied cleanly with zero errors.** Verified directly:
- `check_rate_limit`'s deployed signature matches the real app's RPC call in `rateLimit.ts` exactly.
- Every function across the full 001–027 evolution chain ends with exactly one overload and the correct grant (service_role only) — no stray PUBLIC-executable overload survives anywhere in the chain.
- All expected indexes exist.
- A full synthetic order lifecycle passed end to end: create → mark paid → transition fulfillment (AWAITING_PRODUCTION only as the valid first step) → refund recorded → refund correctly deduplicated on a simulated duplicate webhook delivery (`refundedCents` unchanged on retry) → fulfillment transition correctly blocked once refunded → form-submission idempotency correctly rejecting a duplicate key.

Two honest local-only limitations, neither a defect in the migrations themselves:
- Migration 008 (`SupplierProduct`) and the underlying `DesignProject`/`MapleOrder` base tables were created directly against Production outside any repo migration file, so the rehearsal reconstructs their current real columns from a live `list_tables` query rather than replaying a file — already separately confirmed schema-compatible.
- Migration 027 revokes grants on `rls_auto_enable()`, a Supabase-platform-provided function that doesn't exist in a bare PGlite instance — this is a real gap in what local testing can prove, not a risk in the migration itself (027 only revokes a grant on a function that genuinely exists on every real Supabase project).

## 6. Remaining technical risks

1. **Migration 011's `checkoutAttemptId` column is a live code/schema mismatch today**, masked only by checkout being disabled — must be applied before any checkout reactivation, not treated as optional.
2. No automatic backup exists at all until the Supabase plan is upgraded (section 4) — applying the migration batch today carries real, un-mitigated risk of being unrecoverable if something unexpected happens mid-batch.
3. `/api/webhooks/square/route.ts` (idempotency insert, payment/refund dispatch) had zero test coverage until today (see section 7) — the dispatch logic itself is still unverified against a real Supabase instance in CI.
4. The only tests exercising duplicate-webhook / concurrent-callback safety (`fulfillOrder.integration.test.ts`) are gated behind manual credentials and an explicit env flag — they do not run in CI.
5. Chit Chats real shipping rates are fully blocked today: `packagingProfiles.ts`'s box-dimension registry is empty by design (no box has been physically measured yet) — a data-entry prerequisite for launch, not a code defect.
6. `N8N_ORDER_CONFIRMATION_WEBHOOK_URL` (drives the design/asset-file Drive handoff on paid orders) exists in Vercel Preview but is **missing from Production** — a real order today would log correctly to the Orders sheet but silently skip the n8n Drive handoff.
7. No error-monitoring/APM service (Sentry or equivalent) is configured anywhere in this repo — current visibility is reactive-only, via Vercel's own runtime-log tools.
8. iOS Safari's keyboard-resize behavior in the Studio is explicitly untested beyond Playwright's `setViewportSize` simulation — flagged in the test file's own header as needing a physical device.

## 7. Independently completed development work

- Added route-level test coverage for the Square webhook's signature-verification and input-validation gate (`src/app/api/webhooks/square/route.test.ts`, 6 tests, all passing): missing config → 503, missing/invalid/wrong-key signature → 400/401/401, valid signature with malformed JSON or missing `event_id` → 400. Computed real HMAC-SHA256 signatures matching Square's own algorithm rather than mocking it.
- Fixed the test loader (`scripts/test-alias-loader.mjs`) to resolve bare `next/server` imports under plain `node --test` — Next's package has no `exports` map, so Node's ESM resolver can't auto-append `.js` the way Next's own bundler does. This is what made a route-level test possible at all; no other route had one before. Narrow, same pattern as the loader's existing `server-only` stub.
- Full local test suite re-run after both changes: **744/744 passing**, no regressions.
- Both changes are complete and verified locally but **not committed** — left for your review before deciding whether to commit alongside or separately from the migration work.
- Surveyed (not modified) shipping tests, Square sandbox coverage, Google Sheets/Drive integration, notification reliability, and mobile Studio code — findings folded into section 6 above; most of this area is already solid and didn't need new work this round.

## 8. Consolidated approval request

Everything above is prepared, rehearsed, and documented. The one remaining decision is yours:

**Do you want to apply the migration batch (009–027, in order) to Production now, or upgrade to Supabase Pro first for a daily backup before that happens?**

I recommend the Pro upgrade first, specifically because of risk #2 above — it's the only step in this whole plan that meaningfully changes what "something goes wrong" costs you. Once you decide, I can apply the batch directly (Tier 1 first, then Tier 2, then Tier 3, each checked after it runs).

---

## Appendix: checkout reactivation checklist

No action taken against any of these — classification only, per the directive. `CHECKOUT_DISABLED` should stay `true` until every row below is either satisfied or explicitly accepted by you.

| Requirement | Status | Notes |
|---|---|---|
| DB migration success | Not yet done | Rehearsed clean locally (section 5); needs the real Production apply (section 8) |
| Square mode/account config | Present, one value unverified | `SQUARE_ACCESS_TOKEN`, app id, location id, environment all set in Production. I did not decrypt `NEXT_PUBLIC_SQUARE_ENVIRONMENT` — **please visually confirm in the Vercel dashboard that it reads `production`, not `sandbox`** |
| Webhook config | Present, subscription unverified | `SQUARE_WEBHOOK_NOTIFICATION_URL`/`SQUARE_WEBHOOK_SIGNATURE_KEY` set in Production. Owner decision: confirm in the Square Developer Dashboard that `payment.created`, `payment.updated`, `refund.created`, `refund.updated` are all subscribed for this webhook |
| Payment idempotency | Satisfied | Built, rehearsed end-to-end; activates once migrations 011–013 are applied |
| Order persistence | Satisfied | Rehearsed end-to-end |
| Customer artwork association | Satisfied | Confirmed via schema + rehearsal |
| Customer confirmation emails | Satisfied | Resend configured in Production, with retry logic already built |
| Owner notifications (Sheets) | Satisfied | `GOOGLE_SHEET_ID` configured in Production, fully implemented |
| Owner notifications (Drive handoff) | Gap — owner action needed | `N8N_ORDER_CONFIRMATION_WEBHOOK_URL` is missing from Production (section 6, risk #6) — needs a real production n8n workflow URL added |
| GST/HST config | Satisfied, re-check at go-live | Rates last verified against CRA 2026-12-18; these do drift (NS dropped 15%→14% in 2025) so a fresh check right before reactivation is cheap insurance |
| Shipping/pickup functionality | Pickup satisfied; delivery rates blocked | Chit Chats real rates are blocked until `packagingProfiles.ts` has real box measurements (section 6, risk #5) — owner/staff task, not a code task |
| Refund handling | Satisfied | Rehearsed, dedup confirmed |
| Shipping rate failure fallback | Satisfied, but always triggered today | Falls back to a manual quote whenever packaging can't resolve — which today is every request, until the row above is resolved |
| Production error monitoring | Not implemented | No Sentry/APM configured — owner decision (likely a paid service) |
