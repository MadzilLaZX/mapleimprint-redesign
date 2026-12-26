# Project Continuity — Round 3 (Checkout, Payments, Cart, Order Processing)

Last updated: 2026-12-27, late in Round 3B (Phases 1–3, 5, 7 (partial), 8, 9 now complete; see
immediately below for the latest status — the "Round 3B update" sections further down are kept for
history but are now superseded by this one).

## Round 3B update (2026-12-27, continued) — Phases 2/3/5/8/9 complete, real bug found and fixed

Since the update below (Phase 1 fix only), this session additionally completed:

- **Phase 2 (Preview isolation preflight):** `src/lib/server/previewIsolationPreflight.ts` —
  `runPreviewIsolationPreflight()` checks VERCEL_ENV, Square environment, Square application-id
  shape, Supabase-project-is-not-Production, and that the dispatch guard actually blocks for this
  deployment shape. Exposed read-only via `GET /api/admin/dev/preview-isolation-preflight`
  (staff-session-gated, Production-refusing). 6 new tests.
- **Phase 3 (test fulfillment receiver):** `GET/DELETE /api/admin/dev/fulfillment-capture` exposes
  the in-process simulated-dispatch log. Audited `buildN8nOrderConfirmationPayload()` against the
  directive's required-field list (no written n8n contract doc exists anywhere in the repo) and
  closed every gap possible without a migration: added `status`/`paymentStatus`, `amountBreakdown`,
  `fulfillment`, and per-line `unitPriceCents`/`lineTotalCents`/`customizationType`. Two fields
  remain genuinely absent and are documented as such in `fulfillOrder.ts`'s header comment: a
  per-line supplier SKU (no such column exists) and free-text special/customer instructions
  (checkout collects no such field anywhere in this codebase).
- **A real, previously-unknown production-breaking bug was found and fixed**: the order-confirmation
  page and `/quote/[reference]/status` both 500'd on every real request
  ("TypeError: b.get is not a function"). Root cause: Next.js 16.2.12's `HeadersAdapter` internal
  class gives every instance its own `.headers` property as an implementation detail, which
  collided with `getClientIp()`'s old `"headers" in headerSource` duck-typing check in
  `src/lib/server/rateLimit.ts`. Fixed by checking `typeof headerSource.get === "function"` first.
  Found only because a genuine Sandbox payment was actually placed and its confirmation page
  checked — no existing test caught this. Fixed with a regression test (commit `a2a5e1f`).
- **Phase 5 — six genuine Square Sandbox transactions executed against the deployed Preview**,
  using official Sandbox test nonces (`cnon:card-nonce-ok` / `-declined` / `-rejected-cvv`) sent
  directly as `source_id` to the server's own `/api/checkout/pay` (confirmed via Square's own docs
  that this is valid without a browser/Web Payments SDK):
  - **A** — blank T-shirt, pickup: `MO-RMBNTN5C`, $15.81 total.
  - **B** — the exact previously-failed design (Gildan hoodie, Aquatic, L, qty 1, front+back QR
    via Studio): `MO-8V3U2S5G` then, after discovering the first run's fake pricingSnapshot
    numbers were accidentally chosen to coincide with $52.99 either way, a cleaner re-run with
    deliberately absurd fake snapshot values (`MO-FPFS9JCP`) — the charged price was still exactly
    $52.99, proving the server independently recomputed it via `calculateCustomizePrice()` from
    today's real catalogue data (blank $47.99 − $20 chart cost + 2×printing) rather than trusting
    either the browser's real or deliberately-fake snapshot.
  - **C** — mixed cart (blank T-shirt + CUSTOM qty-2 T-shirt with QR + blank beanie ×3):
    `MO-NUD8C5TE`, three correctly-priced independent lines, one combined tax calculation.
  - **D** — declined (`cnon:card-nonce-declined`), declined again differently
    (`-rejected-cvv`), then a successful retry on the same `checkoutAttemptId`: `MO-WERG2U6P`.
    A further retry after success returned the SAME order reference, not a new charge.
  - **E** — simulated interrupted checkout (client-aborted connection), then retry on the same
    `checkoutAttemptId`: `MO-7Y4UQ7UW`, exactly one order; a second retry returned the same
    reference.
  - **F** — three concurrent duplicate submissions with the identical `idempotencyKey` +
    `checkoutAttemptId`: exactly one (`MO-2KM6SEQT`) succeeded, the other two failed cleanly
    (502, no false success) — duplicate-payment prevention held under genuine concurrency.
  - All seven resulting confirmation pages (A–F plus B's two runs) verified live, 200, surviving
    refresh.
- **Phase 6 (webhook delivery) — partially verified, one piece externally unconfirmable**: the
  webhook route (`src/app/api/webhooks/square/route.ts`) correctly verifies Square's HMAC
  signature against raw bytes, dedups via a unique constraint on `squareEventId`, links
  `payment.*`/`refund.*` events to the right order, and reuses the same idempotent
  `markOrderPaidAndNotify` path the synchronous `/api/checkout/pay` handler already uses (so a
  late/duplicate webhook for an already-PAID order is safe, confirmed by Phase 1's tests). Preview
  has both `SQUARE_WEBHOOK_SIGNATURE_KEY` and `SQUARE_WEBHOOK_NOTIFICATION_URL` configured
  (confirmed present, values never read). What could **not** be independently confirmed this
  session: whether Square's own Sandbox Developer Dashboard webhook subscription is actually
  pointed at this specific branch Preview's current alias, and whether a real webhook delivery
  landed in `ProcessedWebhookEvent` for any of the six test orders above (would require either DB
  read access, not authenticated this session, or the owner checking Square's dashboard directly).
- **Phase 8 (pricing integrity) — fully traced with code-level evidence**, directly answering the
  owner's pushback that "doesn't trust client prices" alone was insufficient:
  `computeQuote.ts`/`pay/route.ts` both derive `totalCents` only from server-side
  `priceCartItem()` (never a client-sent total), and the SAME value is what's charged to Square.
  `priceCartItem`'s CUSTOM branch resolves the underlying product server-side from the client's
  slug alone (a lookup key, not a price) and calls `calculateCustomizePrice()`, which takes only
  `(product, quantity, printLocationsCount)` — never a browser-supplied price. Test Order B above
  is now a genuine, executed proof of this, not just a code-reading argument.
- **Phase 9 (migration + backup readiness)** — delegated to a fork agent;
  `docs/migration-and-backup-readiness-2026-12-27.md` (commit `56dec05`) confirms 021+023 must
  deploy together, 011→014 remains the hard checkout-activation blocker, 024's rate-limiting
  fail-open is unchanged, and definitively answers that **no real encrypted backup of real
  Production data has ever been completed and verified** — tooling exists but has only been
  tested against synthetic data.
- **Final validation (this pass):** `tsc --noEmit` clean, `eslint` clean, **822/822 unit tests
  passing**, production build succeeds. Playwright/desktop-mobile visual review (Phase 10/11's
  remaining UX items) was **not** run this session — see the final report for what that leaves
  open.

Still outstanding: Phase 10 (loading states, payment-button behavior, accessibility/mobile pass —
not started this session), the unresolved half of Phase 6 above, and confirming Square's Sandbox
dashboard webhook subscription target with the owner.

## Round 3B update (2026-12-27) — the n8n/fulfillment safety finding below is now FIXED

The "IMPORTANT — unresolved safety finding" section below is **resolved as of commit `6ebf111`**
("Phase 1: centralized, environment-aware fulfillment side-effect guard"). Summary of the fix (full
detail in that commit message and in `src/lib/server/externalDispatchGuard.ts`'s own header
comment):

- New `canDispatchRealFulfillmentSideEffect()` — true only when `VERCEL_ENV==="production"` AND
  the configured Square environment is also `"production"` (reuses `squareEnvironmentGuard.ts`'s
  existing pairing rather than inventing a second notion of "is this really Production").
- `fulfillOrder.ts`'s n8n webhook call and Google Sheets order/refund row logging, and
  `chitChatsPostagePurchaseGate.ts`'s `isChitChatsPostagePurchaseEnabled()`, all now require this
  check in addition to their existing feature flag/credential checks.
- Every blocked dispatch is captured in-process with its full would-be payload
  (`captureSimulatedDispatch`/`getSimulatedDispatchLog`) instead of silently no-op'd, readable via
  a new staff-session-gated, Production-refusing route: `GET /api/admin/dev/fulfillment-capture`.
- Regression coverage: `externalDispatchGuard.test.ts` (the guard function itself),
  `fulfillOrderExternalDispatchGuard.test.ts` (end-to-end through `markOrderPaidAndNotify` with a
  fake Supabase client — confirms `fetch` is never called outside genuine Production, confirms it
  IS called when genuinely Production, confirms the full n8n payload is captured when blocked), and
  updated `chitChatsPostagePurchaseGate.test.ts`/`chitChatsPostagePurchase.test.ts` to cover "flag
  on, but not Production" as a distinct refused case. 812/812 unit tests passing, `tsc --noEmit`
  and lint clean.

**This means option (a)/(b) from the original note below is no longer needed before Sandbox
payment testing against the deployed Preview** — real Sandbox payments against Preview can now
safely proceed without triggering live n8n automation, regardless of whether
`N8N_ORDER_CONFIRMATION_WEBHOOK_URL` stays configured there.

Still outstanding from Round 3B's own directive (not yet done, picking up here): Phase 2 (a real
automated preflight-verification mechanism for Preview isolation, beyond this round's one-time
manual confirmation), Phase 4 (push + verify the new Preview build), Phase 5 (the six genuine
Square Sandbox test orders A–F), Phase 6 (real Sandbox webhook delivery verification), Phase 7
(per-order DB record verification), Phase 8 (the user's explicit pricing-integrity pushback —
trace every price source, not just "doesn't trust client prices"), Phase 9 (migration runbook +
backup verification), Phase 10 (remaining UX review items), Phase 11 (final validation pass).

## Current branch state

- **Active branch:** `checkout-recovery-round3`, pushed to origin, tracked.
- **Base:** created from `storefront-review-round2`, then merged `origin/checkout-square-payments`
  (17 commits: migration rehearsal, security fixes, Square webhook tests) and
  `origin/fix/studio-pricing-integrity` (server-authoritative CUSTOM pricing recompute).
- **Mid-session, the owner independently merged PR #12** (`fix/studio-product-loading-and-cart-recovery`)
  directly into `master` — this contained the real, confirmed-via-Production-logs root cause and
  fix for the "Approve & add to cart" failure (PATCH /api/studio/[id] re-adding a stale `qrLogoUrl`
  field that no longer exists as a DB column) plus a Studio mockup-photo false-failure fix. That
  line of work diverged independently from `storefront-review-round2` all the way back to a shared
  ancestor (`0d66046`) and includes ~50 files of separate apparel-merchandising/image-recovery/
  homepage work this round never touched. **Merged into `checkout-recovery-round3`** (commit
  `7b6af82`) — only `package.json`'s test-script file list conflicted (same pattern as the earlier
  merge: union of both file lists, watch for a trailing-comma JSON bug when editing the last
  `scripts` entry). Re-verified after merging: `tsc --noEmit` clean, 801/801 unit tests, production
  build clean.
- **Preview deployment:** `dpl_ArPoptYvAdEuD8GkXcXwBULLg57r`, READY, built from the merge commit.
  Verified directly (fetched `/checkout`, confirmed 200, confirmed the CSP fix's `img-src` header
  is live, confirmed `checkoutDisabled:false` as expected for Preview).

## What this round added (on top of the above merges)

1. **Phase 1** — investigated the reported hoodie/QR cart-add failure before the owner's PR #12 fix
   landed; could not reliably reproduce it locally (one `net::ERR_ABORTED` anomaly traced to the
   investigation's own heavy response-body-reading instrumentation, not the app). PR #12's fix,
   now merged in, is the real, Production-log-confirmed root cause — this round's own investigation
   is superseded by it, not contradicted.
2. **Phase 2** — added `e2e/cartMultipleProducts.spec.ts` (distinct products coexist, survive
   reload, independent removal) — the one gap not already covered by `mergeCartItem.test.ts` +
   Round 1's journeys.
3. **Phase 3** — added an explicit "subtotal has been updated" disclosure in `OrderSummary.tsx`
   when the server's authoritative quote disagrees with the cart's own stored price (closes the
   one gap `priceCartItem.test.ts`'s 30 tests didn't cover: disclosure, not just correctness). Added
   a regression test confirming unresolved/quote-only cart items genuinely block the Payment
   section (`#square-card-container` never mounts), not just the server-side 422.
4. **Phase 4** — found and fixed a real bug via a live dev-server + browser console check (not
   assumed): the checkout-only CSP (`next.config.ts`, added for Square's Web Payments SDK) had no
   `img-src`, so `default-src 'self'` silently blocked every Order Summary product thumbnail on
   this page only. Added `img-src 'self' https://cdn.ssactivewear.com https://media.sanmarcanada.com`.
   Verified live on the deployed Preview (see above). Rest of the checkout UI (autofill attributes,
   accessible touched-based validation, mobile layout, progress indicator, guest checkout) was
   already solid from prior rounds.
5. **Phase 5 (tax)** — independently re-verified: all provincial rates current (NS's 2025-04-01 cut
   to 14% HST correctly reflected), progressive resolution behavior matches spec exactly,
   registration/collection obligations correctly kept separate from rate accuracy and gated behind
   an explicit, non-flippable code path (Production always zero-tax regardless of config). No
   defects found.
6. **Phase 6 (shipping)** — independently re-verified: packaging data is still genuinely missing
   (by design, not an oversight), `fetchChitChatsRates` fails closed before any network call rather
   than guessing dimensions, local pickup is fully independent of the carrier, the "Request a
   Shipping Quote" fallback works and never substitutes free/$0 shipping,
   `docs/packaging-measurement-worksheet.md` is still accurate and ready to hand to the owner
   as-is. No defects found.
7. **Phase 7 (DB)** — built a migration→code-path→consequence-if-missing matrix for 009-027
   (docs/migration-execution-plan.md already covers apply-safety; this round's addition is the
   "what's the actual blast radius of NOT applying it yet" angle). Flagged migration 024
   (RateLimitBucket) as the most important outstanding one: `checkRateLimit()` already fails open
   by design when it's missing, meaning rate limiting has been silently inert in Production since
   deployment on every route it's wired into — not a new finding, but worth restating as the
   highest-leverage single migration to prioritize.
8. **Phase 13 (security)** — found and fixed a real, significant gap: `/api/checkout/pay` and
   `/api/checkout/quote` had **zero rate limiting**, unlike every other abuse-sensitive route in
   this codebase — `/pay` is the one route that calls Square's Payments API with a customer-
   supplied `sourceId`, making it the highest-value target for scripted card-testing/carding. Added
   `PAYMENT_ATTEMPT` (10/10min) and `CHECKOUT_QUOTE` (60/10min) to the existing `RATE_LIMITS`
   pattern and wired both routes. Also fixed a minor gap: `/pay` only truthy-checked
   `contact.email`/`contact.phone` server-side (trusting client-side format validation, bypassable
   by calling the endpoint directly) — now reuses `validateEmail`/`validatePhone`. Everything else
   reviewed (server-authoritative pricing, guest-order privacy, signed artwork URLs, webhook
   signature validation + idempotency, safe error messages, log redaction, CHECKOUT_DISABLED
   enforced server-side) was already solid.
10. **Phase 10 (order confirmation)** — reviewed, no changes needed: rate-limited, high-entropy
    non-sequential reference as the only access control, honest real-fulfillment-status-driven
    "what happens next" steps (never a fabricated timeline), pending/failed-payment states clearly
    distinct from PAID, signed short-lived preview/asset URLs. Already excellent.

## IMPORTANT — unresolved safety finding for whoever does live Preview payment testing next

The Preview environment has a **real, live `N8N_ORDER_CONFIRMATION_WEBHOOK_URL`** configured, and
`fulfillOrder.ts`'s `markOrderPaidAndNotify()` fires it **unconditionally** the moment any order
reaches PAID — unlike `CHECKOUT_DISABLED`, there is no feature flag or environment guard on this
call. **Completing a real Square Sandbox payment against the live deployed Preview URL will trigger
a real n8n automation run** — this directly conflicts with the standing "no live automation"
restriction. This round deliberately did NOT complete any real payment on the deployed Preview for
this reason; all Square Sandbox verification this round was done via local isolated test harnesses
with `fetch`/Supabase mocked (same pattern as the existing Square webhook signature tests).

**Before anyone does real Sandbox payment testing against the deployed Preview URL**, either:
(a) temporarily unset `N8N_ORDER_CONFIRMATION_WEBHOOK_URL` on the Preview environment for the
duration of that testing, or (b) add an explicit guard (e.g. an `N8N_HANDOFF_ENABLED` flag,
defaulting off, mirroring how `FULFILLMENT_NOTIFICATION_OUTBOX_ENABLED` /
`POSTAGE_PURCHASE_DURABLE_CLAIM_ENABLED` already gate their own Preview-only features) before
`fulfillOrder.ts` fires that webhook. This is a genuine owner decision, not something to silently
patch.

## Not yet done this round (pick up here)

- Phase 8/9/12: real Square Sandbox payment-flow testing (success/decline/retry/duplicate-
  submission/refresh-during-payment) and the 10 webhook-reliability scenarios — blocked on the n8n
  finding above for anything that needs a *real deployed Preview* payment; local isolated testing
  of the payment code paths (idempotency, signature validation) was spot-checked and is already
  solid, but the full live-Sandbox walkthrough hasn't been executed this round.
- Phase 11: n8n/Drive handoff payload — `fulfillOrderN8nPayload.test.ts` already covers the payload
  shape with mocks; live-ish verification against the real n8n URL is exactly the thing Phase 8's
  blocker above also blocks.
- Phase 12 scenarios A/C/D/E/F/G/H/I/J (full checkout→Sandbox-payment→confirmation walkthroughs) —
  not yet executed for the same reason.
