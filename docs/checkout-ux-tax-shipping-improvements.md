# Checkout UX, tax and shipping improvements

Written for the "MAPLE IMPRINT | CHECKOUT UX, TAX AND SHIPPING IMPROVEMENTS" directive. Builds on,
and does not repeat, `docs/inventory-safety-before-launch.md`'s checkout-safety work from the same
session. No Production deployment, live Square transaction, Production migration, or real Chit
Chats shipment/postage purchase was made anywhere below.

## 1. What the screenshot actually showed, reconciled against the real code

Investigated before writing anything (per the directive's own Phase 1 instruction). The attached
screenshot shows an **empty** form (no address typed, validation errors already visible) displaying
concrete numbers: `Subtotal $31.33`, `Free Shipping / Free`, `Tax $0.00`, `Total $31.33`.

Tracing the code as it stood before this round: the quote fetch never even fires until
`delivery.province` is set (`CheckoutClient.tsx`'s old effect), so an empty form should show a
loading skeleton, not real numbers — meaning the screenshot doesn't match that exact code path
byte-for-byte. But the underlying complaint is real and reproducible in the states that DO show
concrete zeros:

- **Production** uses `ZeroTaxProvider` (always $0 tax) and `FreeShippingProvider` (always free,
  no cap) — both **deliberate, documented placeholders**, not bugs: tax is withheld until GST/HST
  registration is separately confirmed, and free shipping was never Production's approved real
  policy (see `taxProvider.ts`/`shippingProvider.ts`'s own headers, predating this round).
- **Non-Production** (Preview/dev) already runs the REAL `CanadianSalesTaxProvider` and
  `ChitChatsShippingProvider` — confirmed by this round's own research into the existing code,
  not assumed — but neither surfaces a clear "not known yet" state once a quote attempt fails or
  hasn't started, which is the actual, fixable gap this round closes.

**Conclusion**: the three literal problems named in the directive are real, just not for the reason
the screenshot alone would suggest — the fix needed was distinguishing "genuinely zero" from "not
known yet," end to end, not building tax/shipping calculation from scratch (that already existed).

## 2. Phase 1 — Tax: what changed

**Verified current, not assumed**: researched CRA/Revenu Québec rates live this round (see
Sources). Every rate in `canadianTaxRates.ts` (ON 13% HST, QC 5%+9.975% QST, BC/SK/MB GST+PST/RST,
AB/territories GST-only, NS/NB/NL/PE HST) was confirmed unchanged since the file's last 2026-11-01
check — only the "last checked" comment was updated, no rate values changed.

**`/api/checkout/quote` was restructured for progressive resolution** (`route.ts`) — the real
engineering change this phase needed:

- Subtotal is now computed and returned the instant the cart is priceable, with no address at all.
- Tax becomes a real, computed number the moment a **province** is known (even before a full street
  address) — using `shippingCents: 0` for that preview, never guessing shipping's own tax. The
  response marks this `taxProvisional: true` so the UI can label it "(estimated)".
- Once a real shipping rate resolves (or Ottawa pickup is selected), tax is recomputed **in full**
  (subtotal + shipping, both taxed together) and `taxProvisional` flips to `false` — never an
  increment on top of the provisional figure, always a fresh, correct recompute.
- `totalCents` (the real, final, payable number) is `null` until shipping is actually resolved —
  per the directive's own "do not include an unconfirmed shipping amount in a final payable total."
  Before that, the UI shows `estimatedTotalBeforeShippingCents` labelled "Estimated total before
  shipping," reproducing the directive's own worked example exactly (Subtotal → HST (13%) → Total
  before shipping).
- Tax name + exact percentage is now shown per line (`taxBreakdownWithPercent()`,
  `canadianTaxRates.ts`) — "HST (13%)", "GST (5%)" + "QST (9.975%)" rather than a flat "Tax" label.
  Built as a **display-only enrichment outside `taxProvider.ts`** specifically so that module's own
  `breakdown: {label, cents}[]` shape — and its full existing `deepEqual`-based test suite — never
  had to change.
- Before any jurisdiction is known at all: `taxCents: null` → the UI shows literally "Calculated at
  checkout", the directive's own requested copy.

Production activation is unchanged and untouched — `resolveTaxProvider`'s Production branch still
returns `ZeroTaxProvider` unconditionally; this round did not flip that gate, per the directive's
own explicit instruction not to activate Production tax collection without separate registration
confirmation.

## 3. Phase 2/3 — Required fields, progress indicator, payment visibility

- `FieldLabel` (`Field.tsx`) gained a `required` prop rendering a small `aria-hidden` maple-red
  asterisk; the input itself carries the real `required`/`aria-required="true"` attributes, so
  screen readers get the semantic signal from the form control, not just the glyph. A one-line
  legend ("* Required fields") sits once at the top of the form. Apartment/Unit and Country (fixed
  to Canada today) are marked appropriately — Country is still genuinely required, just not
  user-editable yet.
- Validation timing is unchanged from the existing (already-correct) pattern: an error only renders
  once a field has been `touched` (blurred) — confirmed by browser testing that an untouched empty
  field stays quiet.
- A three-step `ProgressIndicator` (Contact → Delivery → Payment) renders real-time status from the
  SAME validity booleans that already gate payment — not a second source of truth that could drift.
- The Payment section is now always visible, never conditionally mounted. Before every requirement
  is satisfied, a premium placeholder shows a lock icon, "Secure payment," and ONE dynamic sentence
  naming exactly what's left (`statusMessage`): contact → delivery address → shipping confirmation
  → "Ready for payment." A "Continue to payment" button scrolls to and focuses the first invalid
  required field (verified in-browser: clicking it on an empty form lands on Full name and reveals
  its error, plus Email's).
- Once genuinely ready (`contactValid && deliveryValid && shippingConfirmed && quote.totalCents !=
  null`), the real Square form reveals via the same `AnimatePresence` cross-fade that was already
  there — layout stays stable, no remount, no lost input (confirmed: Square's own section receives
  the same payload shape as before).

## 4. Phase 4 — Removing false "Free Shipping" messaging

- `OrderSummary.tsx`'s shipping row now reads `quote.shippingResolved`: unresolved → "To be
  confirmed", literally, never a number or "Free". Only once a REAL rate (or pickup) resolves does
  the row show the real label/amount — including a genuinely free $300+ Chit Chats rate, which
  still correctly says "Free Shipping" because it IS confirmed, not a placeholder.
- The Ottawa/Gatineau provisional small-parcel estimate was built as a real, gated feature
  (`localDeliveryEstimate.ts`) — eligibility correctly excludes pickup, bundle/case lines, bulk
  quantities, and unknown/heavy weight — but **the actual dollar range is intentionally left
  unset** (`LOCAL_DELIVERY_ESTIMATE = null`). Chit Chats has never returned a single real rate in
  this environment (see §5) — there is no "available legitimate rate information" to validate a
  $5–$15 (or any) figure against, and the directive explicitly required validating before
  publishing one. Fabricating a plausible-looking range would be exactly the "do not fabricate
  shipping prices" violation the directive also explicitly forbids. The feature activates itself
  the moment a real range is set — same pattern as `packagingProfiles.ts`'s empty profile table.
- "Estimated total before shipping" (not "Total") is shown whenever shipping isn't resolved yet,
  per §2 above — this is also where Phase 4's own requirement ("do not include an unconfirmed
  shipping amount in a final payable total") is enforced.

## 5. Phase 5 — Chit Chats investigation: root cause confirmed, not a code defect

Traced the full path end to end (shipping architecture, env var **names** only, auth, origin
address, postal code formatting, weight/dimensions, unit conversions, rate request construction,
response parsing, error handling, timeouts, feature flags):

- **Credentials exist and are wired correctly.** `CHIT_CHATS_CLIENT_ID`, `CHIT_CHATS_API_ACCESS_TOKEN`,
  `CHIT_CHATS_ENVIRONMENT` are all present in `.env.local` (names confirmed, values never read or
  printed). `chitChatsClient.ts`'s URL/header construction matches the real API's documented shape.
- **The provider itself is correct and already activated** in non-Production
  (`resolveShippingProvider`) — real address validation, real rate-fetch-before-free-shipping-
  decision (no fabricated $0 for an unconfirmed destination), real $300 threshold logic, correct
  request field types (confirmed against the live OpenAPI spec in prior-round comments, re-verified
  by reading this round).
- **The actual, sole blocker**: `packagingProfiles.ts`'s `PACKAGING_PROFILES` and
  `PRODUCT_PACKAGING_ASSIGNMENTS` are **both still empty objects**. Chit Chats' real API requires
  `size_x`/`size_y`/`size_z` on every rate request (confirmed against the live spec); no product in
  the catalogue carries a measured shipping-box dimension anywhere in this codebase. `
  fetchChitChatsRates` correctly refuses to even attempt the network call when this is missing
  (`"We don't have package dimensions for this order yet"`) — a deliberate fail-closed guard, not a
  defect, confirmed by reading its own code and header comments.
- **This means, today, EVERY delivery quote attempt in Preview/dev hits this same refusal**,
  regardless of destination or cart contents — not a bug to fix in this round, a physical
  measurement task: someone needs to measure at least one real shipping box Maple Imprint actually
  uses and fill in one `PackagingProfile` (see that file's own step-by-step header). The moment one
  real profile exists, real Chit Chats rate requests start flowing automatically for that product —
  no further code change needed.
- **No code defect was found or fixed in the Chit Chats integration this round.** The existing
  automated test suite already covers this provider thoroughly (`chitChatsShippingProvider.test.ts`,
  `chitChatsRateFetcher.test.ts`, `chitChatsShipmentReconciler.test.ts`, `packagingProfiles.test.ts`)
  — all still passing, unchanged.
- **Customer-facing fallback, confirmed working**: a refused/failed rate never silently becomes
  $0 shipping — it surfaces as `shippingUnavailable` with a clear message and a "Request a Shipping
  Quote" link to the existing quote workflow (`CheckoutClient.tsx`), which preserves the cart,
  uploaded artwork, and customized designs exactly as before (no change to that path this round).

**Owner action needed, not a development task**: physically measure one real shipping box and fill
in `packagingProfiles.ts` — see that file's own header for the exact three steps.

## 6. Phase 7 — Independent UX opinion

Researched Baymard Institute's current published checkout findings (see Sources) to ground this,
rather than relying on general impressions:

- **Baymard's own data validates the core architectural choice made here**: roughly 48% of
  checkout abandoners leave specifically because shipping/tax/fees appear for the first time at the
  last step. Showing a real, if provisional, subtotal+tax figure from the first screen (this
  round's progressive-resolution design) directly targets that — it is the highest-leverage change
  in this whole directive, more so than the visual polish.
- **Where I'd push back slightly on the brief's own suggestions**: the brief asks for a literal
  "01 Contact → 02 Delivery → 03 Payment" progress indicator. Baymard's research generally favors
  a **single-page, non-wizarded checkout** (what this site already has) over multi-step wizards —
  multi-step flows add a click-to-advance tax that measurably increases abandonment. I implemented
  the progress indicator as a **status display only** (no step is ever "locked" behind the others —
  every field is visible and editable from the start, exactly as before), which keeps the
  single-page structure's real advantage while still giving the "where am I" orientation the brief
  wants. I'd recommend keeping it this way rather than ever gating sections behind each other.
- **Apple Store / Stripe Checkout's biggest lesson applied here**: never let the total "jump" —
  every number shown is either real or explicitly labeled provisional, never a silent placeholder.
  Stripe Checkout in particular never shows a dollar amount it isn't prepared to charge; this
  round's `totalCents: null` (never a final total until shipping is confirmed) is the direct
  equivalent.
- **Mobile**: the existing collapsible Order Summary bar (built in an earlier round) already
  matches Baymard's "keep shipping/cost info visible without forcing a scroll past it" guidance —
  confirmed still correct in the new progressive states via browser screenshots at 390px width.
- **One thing I would NOT build without a separate decision**: an estimated delivery DATE per
  Baymard's own suggestion. Today's data has no confirmed carrier transit-time source for Chit
  Chats routes — inventing a delivery-date estimate would be the same category of fabrication this
  whole directive explicitly warns against for shipping cost, just applied to a date instead of a
  price. Flagging it as a good idea for later, once real transit-time data exists.

## What was actually checked this round (for the record)

Read/traced: `taxProvider.ts`, `canadianTaxRates.ts`, `shippingProvider.ts`,
`chitChatsShippingProvider.ts`, `canadaPostShippingProvider.ts`, `packagingProfiles.ts`,
`chitChatsClient.ts`, `pickupLocation.ts`, `validation.ts`, `Field.tsx`, `CheckoutClient.tsx`,
`OrderSummary.tsx`, both checkout API routes, `priceCartItem.ts`. Two live web searches (CRA/Revenu
Québec current rates; Baymard Institute current checkout research). One local verification script
exercising the new quote-route orchestration logic directly (bypassing `createAdminClient()`, which
needs a real `SUPABASE_SERVICE_ROLE_KEY` not present in this sandbox's `.env.local` — a pre-existing
environment limitation, not something this round introduced or could fix) across 6 jurisdiction/
shipping states, deleted after use. Real browser screenshots (desktop 1440px, mobile 390px) via
Playwright against a local `next dev` server, covering: empty form, untouched-field quiet state,
"Continue to payment" scroll-to-first-error, full Ontario address, and the mobile collapsible
summary — all deleted after review, not committed (ad-hoc verification only).

## Sources

- [CRA GST/HST rates by province](https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/gst-hst-businesses/charge-collect-gst-hst-rates.html)
- [Baymard Institute — Ecommerce Checkout UX Guide](https://baymard.com/blog/checkout-flow-ux-optimization)
- [Baymard Institute — How to Reduce Cart Abandonment](https://baymard.com/blog/reduce-cart-abandonment)
