# Launch readiness — consolidated status (2026-12-23)

**Purpose**: one authoritative, current snapshot of every launch area, explicitly marked live /
Preview-only / implemented-but-unverified / blocked. Supersedes the env-var-missing framing in
`docs/final-production-launch-package.md` and `docs/owner-final-launch-checklist.md` (both written
before `docs/controlled-production-recovery-2026-12-20.md` executed the Supabase credential and
bucket-privacy changes below) — those documents' detailed procedures are still valid, just read
their "what's missing" framing as of their own date, not today's. This document does not repeat
investigations already on record; it cites them.

**Nothing in this round changed Production.** Every status below is either a read-only
confirmation (Vercel build logs, Vercel env-var metadata, git diffs) or work completed on isolated
branches never merged to `master`.

---

## 1. Storefront & product catalogue

**Live in Production**, unaffected by this round. `release/storefront-candidate` (below) adds
on top, not instead of, what's already live. 1,908 active products; catalogue structural integrity
last swept clean (`scripts/check-catalog-coverage.mjs`, see `docs/owner-final-launch-checklist.md`
§A).

## 2. Supplier photographs

**Live in Production**, unaffected by this round. No new supplier-image work this round.

## 3. Pricing

**Live in Production** for every existing surface. `catalogueDisplayPrice()` governs every listing
surface (protected by `shopOrdering.test.ts`'s "FULL CATALOGUE AUDIT"). **New this round, isolated,
not merged**: `fix/studio-pricing-integrity` (§8 below) closes a real CUSTOM-checkout pricing-
integrity gap for apparel/headwear Studio designs — see that section for scope and status.

## 4. Design Studio

**Live in Production** for ordinary design/save/export. **Gap found and fixed on an isolated
branch this round** (§8): a Studio design for an unknown or unpublished (draft) product was
accepted with no catalogue validation at all. Not yet merged anywhere.

## 5. Customer artwork privacy

**Live in Production, corrected**. The `design-uploads` bucket was flipped to private and its
unrestricted public-read storage policy dropped on 2026-12-20 (`docs/controlled-production-
recovery-2026-12-20.md` §1.1) — verified directly: an unauthenticated fetch of a real stored file
now returns `400` (was `200`). This supersedes `docs/private-bucket-cutover.md`'s "still public"
framing, which predates that execution. Staging/Preview have run on a private bucket since
creation.

## 6. Cart

**Live in Production**, unaffected by this round. Pure localStorage, no server state.

## 7. Checkout

**Reachable but deliberately disabled.** `CHECKOUT_DISABLED=true` in Vercel Production (re-confirmed
today via `filter_project_envs`), with a customer-facing `CheckoutDisabledPanel` (quote fallback +
contact line) shipped in `0d66046`. All three Supabase credentials and every Square credential are
confirmed **live** in Production (directly read from the `0d66046` build log's own
`check-production-env-gate.mjs` output — every required var reports `OK ... SET`, not inferred).
This means checkout is held back by the flag and the unapplied migration batch (§11), not by
missing credentials — the flag is the only thing standing between today's code and real charges.

## 8. Studio pricing-integrity fix (NEW this round — isolated, unmerged)

Investigated the three unique commits on the stale `origin/price-list-checkout` branch (236 commits
behind, never merged anywhere):

| Commit | Problem it solved | Equivalent today? | Genuine gap today? | Old code reusable? | Affects storefront while checkout is disabled? | Needed before payments? |
|---|---|---|---|---|---|---|
| `c990bf0` — refuse unknown/draft products | `/api/studio` and `priceCartItem.ts` accepted any product slug, charging whatever was stored | No | **Yes** | No (same files, but 236 commits of drift) | No | **Yes** |
| `5e815e3` — sign Studio pricing server-side | CUSTOM checkout trusted a browser/RLS-writable `pricingSnapshot` directly | No | **Yes** | No (HMAC infra doesn't exist today; current architecture makes recompute simpler) | No | **Yes** |
| `1ed0f02` — price-listed products designable in Studio | Let 41 price-list print products be designed+paid in Studio | No trace in current code (`PriceListConfigurator`, `printCatalogue.ts` confirmed no "Design & Order Online" path) | No — those 41 products remain quote-only today, by design | N/A | No | No — never adopted, no urgency |

Never merged the stale branch. Instead, prepared **`fix/studio-pricing-integrity`** (branched from
`origin/master`, pushed, not merged anywhere) with a modern implementation:

- `POST /api/studio` and `priceCartItem.ts`'s CUSTOM branch now reject any product that doesn't
  resolve via `getProduct()` or is `status: "draft"` — same rule the BLANK branch already enforced.
- `priceCartItem.ts` recomputes the charged total from `calculateCustomizePrice()` (real product +
  quantity + decorated-location count) for every apparel/headwear chart-priced design — the
  dominant case (~1,769 of ~1,830 Studio-capable products) — instead of trusting the stored
  `pricingSnapshot`. No HMAC signing needed: the inputs are already independently known
  server-side, so recomputing from scratch is simpler and strictly stronger than verifying a
  signature over a value that could just be recomputed instead.
- **Named, not silently covered**: non-apparel/headwear decorated house-product kinds (stickers,
  banners, labels, posters, signs, promo, packaging — each with its own pricing module under
  `src/lib/houseProducts/pricing/`) still trust the stored `pricingSnapshot`, unchanged. Closing
  this for good requires auditing each of those ~9 pricing formulas individually — scoped out of
  this round, flagged as the next piece of this same work, not implied to be covered.
- Verified: 740/740 unit tests (4 new regression tests proving tamper-resistance, draft rejection,
  and the documented fallback), 0 lint errors, clean production build, 3 new e2e tests against a
  real local dev server (unknown product, draft product, valid-product non-regression), and the
  existing apparel/headwear/paper-product/drinkware Studio e2e journeys all pass unchanged.
- **Recommendation**: merge this branch (or an equivalently-reviewed fix) before `CHECKOUT_DISABLED`
  is ever lifted. Since credentials are already live (§7), this is the single highest-priority
  engineering item before payment activation — not a deferred nice-to-have.

## 9. Square

**Credentials live in Production** (§7). Sandbox payment flow fully verified end-to-end against the
live Preview this round (UAT-11, UAT-13, UAT-14 — 28/28 across Desktop + Mobile Chrome). **Not yet
verified**: one real Canadian-card payment + refund against Production (owner-only, `docs/
production-launch-runbook.md` §8); Square's own dashboard confirmed in `production` mode with a
matching, enabled webhook subscription (owner-only, cannot be checked via API — the value is
encrypted).

## 10. GST/HST

**Unchanged — owner-dependent.** 13% Ontario HST is correctly coded and live-verified
(`docs/chit-chats-production-readiness.md`), but Production stays at $0 tax until registration is
confirmed with an accountant (QST too, if selling to Quebec). Not re-investigated this round —
nothing new to add.

## 11. Supabase migrations

**Not applied to Production.** Per `docs/controlled-production-recovery-2026-12-20.md` §3 (the most
recent direct schema diff against Production):
- Already compatible, no action needed: `001`–`006`, `008`.
- Confirmed missing, additive-only, low risk (can run as one batch): `010`, `015`, `018`, `019`,
  `022`, `024`, `025`.
- Confirmed missing, requires strict sequential application (redefines payment/fulfillment
  functions across several signature changes): `007`, `009`, `012`, `013`, `014`, `016`, `017`,
  `020`, `021`, `023`, `026`, `027`.
- Production Supabase backup/recency **still unconfirmed** — genuinely blocking before any
  migration batch runs, per that same report.
- This is exactly what `CHECKOUT_DISABLED`'s own stored comment names as the reason it's still on.

## 12. Backup and restore

**Unconfirmed, owner action required.** Supabase's Settings → Database → Backups is a dashboard-only
view; no API confirms it. Named as a standing blocker on §11 since 2026-12-20, unchanged.

## 13. Rate limiting

**Code exists, not live.** `RateLimitBucket` table + `check_rate_limit()` function are migration
`024` — confirmed absent from Production (§11). Part of the low-risk batch once backups are
confirmed.

## 14. n8n automation

**Preview-only.** `N8N_ORDER_CONFIRMATION_WEBHOOK_URL` is set for Vercel's `preview` target only —
confirmed via today's `filter_project_envs` read (no Production-scoped entry exists for this key).
Fires on paid order to build a Drive handoff folder; genuinely untestable against real order flow
until checkout itself is live.

## 15. Order fulfillment

**Code verified, Production schema missing the tables.** `transition_order_fulfillment_status()` was
REAL-DB-DIRECT verified against staging Postgres for every branch in an earlier round (unpaid
rejection, illegal skips, wrong method, missing tracking, idempotency, both full chains). Production
itself has no `MapleOrderFulfillmentEvent`/`MapleOrderShippingQuote` tables yet (§11) — not usable
until the migration batch runs.

## 16. Remaining supplier communications

**Unchanged — owner-dependent**, not re-investigated this round. See
`docs/supplier-pricing-recovery.md` and the earlier-round SanMar/S&S outreach notes for the standing
items; nothing new surfaced here.

## 17. Release candidate itself

`release/storefront-candidate` (49 files, +2527/−428, 8 real commits since `origin/master`'s tip
`0d66046`) — zero payment/checkout/API-route/migration files touched except one pre-existing test's
stale mock fix. Pushed to Preview, deployment `dpl_9eHH7WdMjifEYba7srKL2DxUSisg` READY. Full UAT
suite (28/28, Desktop + Mobile Chrome) re-run directly against that exact deployment and passed,
including the just-fixed UAT-13 (no flake on either browser project). See the Final Output message
for the exact deploy/rollback procedure.

---

*Earlier investigations not repeated here (SanMar/S&S CDN block diagnosis, accessibility audit,
admin authorization sweep, Chit Chats API research, performance/LCP work, Instagram/www-domain
fixes) remain as recorded in `docs/autonomous-work-checkpoint.md`, `docs/owner-final-launch-
checklist.md` §A, and `docs/chit-chats-production-readiness.md` — still accurate, not re-verified
this round since nothing changed them.*
