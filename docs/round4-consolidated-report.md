# Round 4 — consolidated report

**Branch:** `feature/wall-art-unit-pricing-universal-studio` (based on `checkout-recovery-round3` @ `6b37fbb`)
**HEAD at time of writing:** `5e5475e`
**Live Preview (this exact commit):** https://mapleimprint-redesign-2m0t2lhw7-zaberali855-2993s-projects.vercel.app
(stable alias, always points at this branch's latest Preview: `mapleimprint-redesign-git-fea-09792a-zaberali855-2993s-projects.vercel.app`)

Production safety held throughout: no Production deploy, no merge into `master`, `CHECKOUT_DISABLED`
untouched in Production, no Production DB writes, no real payments/refunds, no fabricated pricing or
specs, no invented photography. Every claim below is backed by a real commit, a real test run, or a
real HTTP check against the live Preview — called out per item.

## 1. Individual retail pricing (the critical business requirement)

**Complete, confirmed, regression-protected.** Phases 6–9 converted `HOUSE_PRODUCTS` wholesale-pack
pricing to real individual-retail pricing (round-up-to-$X.99 rule, margin applied once, bundle math
never re-divided). Re-verified this session:

- `catalogueDisplayPrice()`'s own "FULL CATALOGUE AUDIT" test: **1,909 products inspected, 0
  failures** — every listing price matches the function, never a raw `startingPrice`.
- `docs/reports/retail-pricing-changes.xlsx`/`.csv` — the owner-facing before/after spreadsheet,
  committed `72476d4`.

## 2. Canvas Prints — real Studio photo editor (Phase 3)

**Done, committed (`a674ed7`), live-verified.** A real position/zoom/crop editor for customer photos,
quote-only (no automated production cost exists for any canvas configuration — never fabricated).
New this session: `e2e/studioCanvasPrintJourney.spec.ts` proves the full path — product page (no
fabricated price shown) → Studio → Review → "Approve & Request a Quote" → quote wizard — passing on
both Desktop Chrome and Mobile Chrome.

**Not done — advanced editing / room visualization (Phase 4/5).** Beyond the Phase 3 baseline
(contain-fit editor), true room-scene visualization and deeper canvas-specific editing tools were not
built this round. This is new procedural work (3D room rendering), not a gap in what shipped — flagged
honestly rather than claimed.

**Real security gap found and fixed this session**, while verifying Canvas Prints' checkout path end
to end: unlike drinkware (which already had one), canvas-print `CUSTOM` cart lines had **no dedicated
checkout guard**. Since canvas prints have no `quoteX()` pricing function and never match
`calculateCustomizePrice()` (apparel/headwear only), a line would have fallen through to
`priceCartItem.ts`'s final trust-the-client fallback — and since Supabase RLS lets a session `PATCH`
its own `DesignProject.pricingSnapshot` directly, a customer could have fabricated an arbitrarily low
price for a real product. Fixed with the same explicit reject-to-quote guard drinkware already has;
proven with a new regression test (`priceCartItem.test.ts`) using a deliberately fraudulent
`unitBasePrice: 0.01` snapshot. 873/873 unit tests passing after the fix.

## 3. Dedicated Engraving Studio (Phase 12)

**Done — "architecture ready," zero live behavioral change, three commits (`8939a3b`, `4c8dad5`,
`2ba6041`).** Full pipeline: a mini-DSL parser for the 28 real products' `customerInputs` strings
(`parseCustomerInputs()`), a form-based `EngravingConfigurator`, a new `engraving` product family with
its own Studio print location/geometry, flat owner-set pricing (`calculateEngravingTotalCents()`), and
a dedicated checkout guard mirroring canvas-print's (rejects any tampered `pricingSnapshot`, charges
only the catalogue's own `startingPrice`).

**Found and fixed a real data-collision bug**: `categorySlug: "personalized-engraving"` is shared with
several already-live Joto sublimation gift products (same category *and* subcategory). A naive
category-based family mapping would have silently hijacked those working products' Studio routing.
Fixed by checking the real 28 engraving slugs first, by `productSlug`, before any category branch —
mirroring the exact precedent `preview3d.ts`'s `accessoryKindFor()` already set for an identical
problem. Regression tests prove both directions.

**Genuinely owner-blocked, by design**: every one of the 28 products stays `status: "draft"` —
triple-gated unreachable (product page 404s, `/api/studio` POST rejects it, checkout rejects it) —
because the source brief's own `templateStatus` says "Pending physical blank measurement and sample
approval" for all 28. Publishing any of them requires the owner's physical sample sign-off; this is
not a technicality this session could close.

## 4. Product photography

- **Phase 14 (missing-photo report) — done.** `docs/reports/missing-product-photography.xlsx`/`.csv`,
  committed `dd11bc3`: 74 real rows (36 live apparel SKUs with no photo, 38 draft engraving products —
  the latter deliberately `images: []` per their own source header).
- **Phase 13 (actually closing those gaps) — not attempted.** Needs either new real photography or
  supplier-side image access; genuinely outside what a coding session can produce without fabricating
  images, which is explicitly forbidden.

## 5. Blank Studio functionality

**Verified correct this session** (code-read, not assumed): `priceCartItem.ts`'s `BLANK` branch is
fully generic across every product kind including this round's new engraving family — rejects drafts,
validates bundle options against the real tier ladder, and recomputes price server-side off the
trusted catalogue, never the client. No gap found.

## 6. Universal product customization

Phase 10's audit (closed in an earlier session) stands; re-confirmed this session that every
house-product kind reaches a real pricing path (only bags/aprons/some accessories are genuinely
quote-only, by catalogue design, not a bug).

## 7. All 20 customer journeys

**The literal "20 journeys" enumeration from the original directive could not be recovered.** Searched
every candidate doc in `docs/` (`full-customer-journey-recovery.md`,
`customer-journey-review-2026-12-22.md`, `PROJECT-CONTINUITY-2026-12-23-general-reference.md`,
`autonomous-work-checkpoint.md`, `round4-progress.md`) for a `Journey [A-T]` pattern or an explicit
"20 journeys" list — zero matches anywhere. This is the same class of loss as Phase 11's "three Studio
modes" (lost to an earlier context compaction, not fabricated or guessed at here).

**What's real instead of the lost list**: this repo already has substantial, passing e2e coverage —
named lettered journeys A/E/G/I (`customerJourneysA_I.spec.ts`) plus ~30 other spec files covering
apparel, headwear, drinkware, business cards, flyers, packaging, QR codes, multi-product carts, free
shipping, saved designs, order tracking, admin auth, accessibility, and keyboard navigation. This
session added the one genuinely new, round-4-specific journey that didn't exist yet: **Canvas Prints**
(`studioCanvasPrintJourney.spec.ts`), passing on Desktop Chrome and Mobile Chrome.

**Full local Playwright run this session** (Desktop Chrome, before this round's fixes): 97 passed, 4
failed, 5 skipped, 11 did not run (the 11 were later-queued live-Preview UAT tests in a shared-browser
serial suite that stopped once an earlier test in that same file hit a transient issue — not a code
defect). Of the 4 failures, investigated each rather than assuming flakiness:

- **3 were genuine, pre-existing, scan-timing-sensitive flakiness** (`browsing.spec.ts`,
  `homepageImageResilience.spec.ts`) — reproduced with a *different* failure identity across repeat
  runs, the same non-deterministic pattern this codebase's own test history already documents
  extensively. Not caused by anything this round touched.
- **1 was a real, 100%-reproducible failure** (`studioReviewMockupLoadGating.spec.ts`, the "retry
  recovers" case) — investigated to a definitive root cause (next section), fixed, and now passing
  3/3 on both Desktop Chrome and Mobile Chrome.

## 8. A second real, reproducible bug found and fixed this session

While chasing the one deterministic Playwright failure above, traced it past three wrong theories
(browser image caching, component remount timing) to the actual cause: the test's "photo recovers
after retry" case used `route.continue()` to let the retried request hit the **real**
`cdn.ssactivewear.com` — and that live third-party CDN currently returns a genuine `403` for this
exact legacy fixture URL, confirmed directly with `curl` against the real endpoint, independent of
anything in this app or test. The test was unwinnable regardless of app correctness.

Fixed by making the test hermetic — fulfilling a real, valid 1×1 JPEG instead of touching the live CDN
— matching every other Studio test's existing convention of never depending on live third-party
infrastructure. While tracing this, also found and fixed a smaller, genuine latent issue: `ReviewPanel`'s
own mockup-photo preview had no cache-busting of its own (unlike the main editor's Retry button), so a
mockup that failed once during Review could in principle keep showing a stale browser-cached failure on
a later Review visit even after the real problem cleared. Fixed with the same per-mount cache-bust
nonce convention the editor's own Retry already uses (skipped for `data:` URI placement-previews,
which never need it).

## 9. Round 3C checkout continuity

Re-confirmed via direct doc comparison this session. One open item from an earlier window, now
reconciled rather than left contradictory: a memory file claimed full Square-sandbox webhook
verification from 2026-11-22, while `docs/round-3c-production-readiness-package.md` (2026-12-27)
called webhook-subscription status "unconfirmed." Investigated and found this is most likely the same
Supabase org access-scope limitation this session also hit directly (the staging project lives under
an org this session's connector isn't scoped to), not a confirmed regression — but a full month passed
between the two dates, so this is recorded as "previously verified, not re-confirmed since," not as
either fully proven or known-broken. **Owner action needed**: a 2-minute check next time they're in the
Square dashboard or `/admin`.

## 10. Desktop and mobile visual verification

Every new spec this round (Canvas Prints journey, the fixed mockup-load-gating spec) was run and
passed explicitly on **both** `Desktop Chrome` and `Mobile Chrome` Playwright projects, not just one.
Full regression after all fixes:

- **Unit tests**: 873/873 passing.
- **TypeScript**: clean (`tsc --noEmit`).
- **ESLint**: 0 errors.
- **Production build**: succeeds.
- **Targeted e2e** (both breakpoints): canvas-print journey — pass/pass; mockup-load-gating (all 3
  cases) — pass/pass.

## 11. Final deployed Vercel Preview

**Live now**, reflecting every change in this report:

- URL: https://mapleimprint-redesign-2m0t2lhw7-zaberali855-2993s-projects.vercel.app
- Deployment `dpl_4WWMUdTktwVo6xJVcdJD3oa7VHPh`, state `READY`, `target: null` (Preview — never
  Production), commit `5e5475e` (this report's own HEAD).
- `get_runtime_errors` (past hour): **no runtime errors found**.
- Direct HTTP check: Canvas Prints product page returns `200 OK` with the real rendered page.

## External / owner-dependent blockers (nothing further is independently actionable here)

1. **28 engraving products' physical sample approval** — required before any can leave `draft`.
2. **36 live apparel SKUs with no product photo** (listed by name in the Phase 14 spreadsheet) — needs
   either new photography or supplier image access.
3. **"Three Studio modes" (Phase 11) and the literal "20 customer journeys" list** — both lost to an
   earlier context compaction with no surviving definition anywhere in this repo's docs. Not guessed
   at or fabricated; real, substantial equivalent coverage exists instead (documented above).
4. **Square sandbox webhook delivery** — last directly verified 2026-11-22; needs a 2-minute owner
   re-check, not a code fix.
5. **Admin fulfillment transition (authenticated path)** — needs a real `ADMIN_PASSWORD` in whatever
   environment next exercises it; this has been a standing, disclosed gap across this engagement's
   history, not new.
