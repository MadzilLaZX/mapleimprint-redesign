# Round 5 — Master Execution Checklist

Persistent, living document. Update as each phase moves. Recover from this file plus actual
repository state if a context compaction occurs — this is the authority on what's genuinely done.

**Branch:** `round5/functional-completion-and-pricing-integrity`, created from
`feature/wall-art-unit-pricing-universal-studio` at commit `e28ccfe` (the latest reported
documentation commit named in the Round 5 directive). Pushed to origin.

**Standing constraints (unchanged from every prior round, still binding):** no merge to `master`,
no Production deployment, no Production DB writes/migrations, `CHECKOUT_DISABLED` stays true in
Production, no real payments/refunds/fulfillment/shipping purchases, no external communications,
no supplier access circumvention, no fabricated pricing/specs/photography, no destructive git
operations. Laptop protection: no local `next dev`/production build/Playwright/full regression —
all heavy verification goes through GitHub Actions / Vercel Preview.

---

## Phase 0 — Continuity and branch reconciliation — DONE

Read `docs/PROJECT-CONTINUITY.md`, `docs/round4b-consolidated-report.md`,
`docs/round4b-whole-project-inventory-2026-12-28.md`, `docs/round4b-acceptance-requirements.md`,
`docs/OWNER-GO-LIVE-ACTIONS.md`, `docs/LOW-MEMORY-DEVELOPMENT.md`. No moved/renamed equivalents
needed — all exist at the paths the directive named.

Checked the 6 named branches against current `HEAD` via `git merge-base --is-ancestor`:

| Branch | Status |
|---|---|
| `master` | Ancestor of HEAD (already merged in; HEAD is 132 commits ahead, 0 behind) |
| `checkout-recovery-round3` | Ancestor of HEAD (72 ahead, 0 behind) |
| `fix/studio-pricing-integrity` | Ancestor of HEAD (143 ahead, 0 behind) |
| `fix/studio-review-mockup-load-gating` | Ancestor of HEAD (133 ahead, 0 behind) |
| `storefront-review-round1` | Ancestor of HEAD (122 ahead, 0 behind) |
| `chore/repo-hygiene-and-footer-logo` | Ancestor of HEAD (132 ahead, 0 behind) |

All 6 are fully integrated into the current branch already — nothing isolated to reconcile. This
confirms (not merely assumes) what prior docs claimed. New branch created from this state; no
uncommitted work existed to preserve.

---

## Phase 1 — Correct the Round 4B acceptance gaps — IN PROGRESS

Re-verifying each of the 10 journeys the directive named, against actual current behavior (not
just re-reading old acceptance docs). Status per item:

| # | Journey | Status | Notes |
|---|---|---|---|
| 1 | Two customized tumblers, qty survives Studio→review→quote | Not yet re-verified this round | |
| 2 | Passport holder engraving, full workflow | Not yet re-verified this round | |
| 3 | Bamboo cutting board engraving, beyond opening the editor | Not yet re-verified this round | |
| 4 | Canvas resizing AFTER upload | Not yet re-verified this round | |
| 5 | Canvas orientation AFTER placing artwork | Not yet re-verified this round | |
| 6 | Cart quantity change without destroying design | Not yet re-verified this round | |
| 7 | Volume discounts, real numeric prices at thresholds | **Fixed real bug** — see Phase 3 | bundle (case/pack) tier cliff found and fixed |
| 8 | Design-only quotes, persistent + staff-retrievable | Not yet re-verified this round | |
| 9 | Multi-photo layouts, real uploaded images | Not yet re-verified this round | |
| 10 | Frame changes preserve artwork, survive reload | Not yet re-verified this round | |

---

## Phase 2 — Universal product customization — IN PROGRESS

**Fixed (commit `778d7cd`):** the specific product ChatGPT flagged
(`/products/hats-accessories/bags/q-tees-34-6l-large-canvas-deluxe-tote`) and, by the same root
cause, **every** apparel-capability product with no print-cost chart (all of
`hats-accessories/bags`, `hats-accessories/aprons`, `hats-accessories/accessories` — the
permanently-uncharted subcategories — plus any `price_pending` apparel SKU currently out of
stock). Root cause: `ApparelCustomizer`'s `quoteOnly` branch (triggered whenever
`blankUnitPrice()` returns null) rendered only a plain "Request a quote" text link with **no**
Studio entry point at all, even though:
- `resolveProductCapability()` already correctly classifies these as `"apparel"`
  (`canCustomizeOnline: true`) — real colour/size/variant data exists.
- `POST /api/studio` never required a non-null `pricingSnapshot` to begin with.
- The exact same "no automated price, real Studio editor, exits through Request a Quote" pattern
  already existed for canvas prints (`CanvasPrintConfigurator`) and drinkware.

Fix: `ApparelCustomizer` now sends `pricingSnapshot: null` and offers a real Studio entry
("Design This Product →") plus a secondary "skip the editor" fallback. `StudioClient`'s
`requiresQuote` generalized from a drinkware/canvas-print-only check to `!project.pricingSnapshot`
as a fallback, so Approve & Request a Quote works correctly for this path. Mode A/B/C
classification (`studioModes.ts`) was already independent of pricing — the tote bag gets real Mode
A (genuine SSActivewear front/back photography already exists for it).

**Not yet done:**
- The 92-bag-product catalogue-wide count — not yet independently re-counted against live data.
- `QuoteOnlyConfigurator` (VistaPrint sign/packaging/roll-label products) still has the identical
  "no Studio at all" gap — deliberately NOT touched yet, since those product types have no
  `standardLocationsFor`/decoration-profile mapping the way apparel does, and extending Studio to
  them safely needs its own investigation (real dimensions/materials per product), not a copy of
  this fix. Flagged as a Phase 2 follow-up, not forgotten.
- Full A/B/C/D catalogue-wide classification deliverable not yet produced.
- Exception list of eligible-but-still-uncustomizable products not yet produced.

---

## Phase 3 — Commercial pricing integrity — SUBSTANTIAL PROGRESS

**Fixed (commit `778d7cd`):** the exact bug ChatGPT reported. `bundleUnitPrice()` implements
"all-units" tiered pricing with no check that a new tier's total is actually larger than the
previous tier's. Real data: the 11oz Sublimation White Mug
(`sublimation-mug-11oz-white-case-36`) has tiers `{1 case=36 units, $77.22}` →
individually $2.19/unit, and `{60 cases=2160 units, $3,931.20}` → individually $1.89/unit. Before
the fix: 2,159 units cost $4,728.21; 2,160 units cost $4,082.40 — ordering one more unit saved
$645.81, exactly as reported.

This is a genuine calculation bug (no business intends a bigger order to cost less), not a
commercial policy choice — fixed, not merely flagged. Added `bundleTotalPrice()`, which computes
the real charged/displayed total directly with a monotonic floor checked against every earlier
tier boundary. Verified **empirically**, not just reasoned about, that naively rounding a per-unit
price to the cent and multiplying it back out by a large/varying quantity reopens the identical
paradox a few hundred units later (tested up to 10,000 units; found real violations with both
`round()` and `ceil()`-based reconstructions before landing on the total-first approach). Updated
`priceCartItem.ts` (the real checkout charge) and `BundleConfigurator.tsx` (the product-page
display) to call `bundleTotalPrice()` directly. Extended the existing catalogue-wide monotonicity
test suite (which only ever sampled quantities up to 1,000 — exactly why this shipped undetected)
to exhaustively scan every integer up to 3x each real product's largest tier threshold.

**Owner-facing commercial recommendation (not a code decision):** the underlying wholesale gap
between a single case (36 units) and a 60-case pallet (2,160 units) is wide enough that, even with
the monotonicity fix applied, an order of 2,160–2,501 mugs is charged a flat $4,728.21 (the same
total regardless of exactly how many units in that range) rather than a smoothly decreasing
per-unit price. This is safe (never worse than a smaller order) but not an attractive volume
curve. If this quantity range is realistic for a real customer, consider asking the supplier for
one or two intermediate pallet tiers (e.g. 10/20/40 cases) to smooth the curve — a genuine
commercial decision, not something this fix should invent numbers for.

**Still outstanding (catalogue-wide, beyond the bundle/case-pack products already covered above):**
- `APPAREL_CHART`/`HEADWEAR_CHART`/`MUG_CHART` (`src/lib/studio/pricing.ts`) use the same
  "all-units" shape but with much smaller tier-boundary/rate-drop ratios (max $3/unit drop at
  boundaries no higher than qty 100) — not yet exhaustively scanned the way bundle pricing now is.
  Spot-check by hand (tier boundaries 2→3, 10→11, 35→36, 70→71, 99→100) shows no plausible
  reversal at these small quantities (blank price is constant per unit regardless of quantity, so
  only the printing surcharge can vary — the ratios involved are too small to ever flip the sign).
  Not yet converted into an automated exhaustive test the way bundle pricing was; worth doing in
  a follow-up pass for parity, but lower priority given the math margin is much wider.
- `individualRetailPricing.ts`'s rounding rule itself (round up to nearest X9 cents) — not
  re-audited this round for other distortions; only the monotonicity property was in scope here.
- Setup fees, decoration charges, minimum orders, retail-to-wholesale conversions outside the
  bundle-pricing and apparel-chart systems — not yet separately audited.

---

## Phase 4 — Canvas Studio completion — NOT YET STARTED

## Phase 5 — Cart and design editing — NOT YET STARTED

## Phase 6 — Design-to-quote and artwork handoff — NOT YET STARTED

## Phase 7 — Admin and order management — NOT YET STARTED

## Phase 8 — Fulfillment and automation simulation — NOT YET STARTED

## Phase 9 — Supplier and inventory readiness — NOT YET STARTED

## Phase 10 — Shipping and pickup — NOT YET STARTED

## Phase 11 — Payment and database readiness — NOT YET STARTED

## Phase 12 — Responsive design and visual polish — NOT YET STARTED

## Phase 13 — Performance, SEO and accessibility — NOT YET STARTED

## Phase 14 — Final remote validation — NOT YET STARTED

CI triggered manually against this branch (workflows are currently hardcoded to the old branch
name only — `validation.yml` run `52205884857`, `e2e-playwright.yml` run `52205894661`) to confirm
the Phase 2/3 fixes don't regress anything, while work on later phases continues.

## Phase 15 — Final handover — NOT YET STARTED
