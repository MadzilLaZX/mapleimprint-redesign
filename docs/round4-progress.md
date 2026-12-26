# Round 4 — persistent progress tracker

**Branch:** `feature/wall-art-unit-pricing-universal-studio` (based on `checkout-recovery-round3` @ `6b37fbb`)
**Started:** 2026-12-27. This file is the resumption anchor if the session is interrupted —
keep it current after every meaningful step, not just at the end.

## Current phase
Phase 0 (discovery) complete. Starting Phase 7 (individual retail pricing engine) in parallel
with backgrounded research forks for Phases 1, 6, 10.

## Phase 0 — discovery (done)
- Confirmed `checkout-recovery-round3` is already a strict superset of `master`,
  `storefront-review-round1`/`round2`, `fix/studio-pricing-integrity`,
  `fix/studio-review-mockup-load-gating`, `chore/repo-hygiene-and-footer-logo`,
  `fix/apparel-image-regression-and-homepage-merchandising`, both `ci/*` branches,
  `release/storefront-candidate`, `checkout-square-payments` — zero unmerged commits on any of
  those relative to it. No separate integration work needed for them.
- Three branches had unmerged, non-overlapping doc/script commits, now merged into this branch:
  `feature/image-inventory` (image inventory tool + supplier research notes), 
  `feature/image-import-pipeline-docs` (image-import pipeline docs + watch-folder script),
  `docs/master-directive-tracking` (an earlier, independent "Round 2" master-directive line —
  its own `docs/PROJECT-CONTINUITY.md` conflicted with the current Round 3 one on an add/add
  basis; resolved by keeping the current Round 3 doc live and archiving the other under
  `docs/PROJECT-CONTINUITY-2026-12-23-general-reference.md`).
- No pre-existing Round 4 branch existed. Created `feature/wall-art-unit-pricing-universal-studio`
  fresh from `checkout-recovery-round3`.
- `npx tsc --noEmit` clean immediately after all three merges.
- Read `PROJECT_NOTES.md` (partial — 1046 lines total, read lines 1-678; the rest is older
  Studio-V3/V4 changelog detail, grep it for specifics rather than reading serially if needed).
- Read and understood the current pricing/catalogue architecture (see "Architecture notes" below).

## Architecture notes (for my own and future reference)

**Two catalogues merge in `src/lib/products.ts`:** `SUPPLIER_PRODUCTS` (from
`src/lib/generated/products.json`, S&S Activewear/SanMar apparel, auto-exported by
`catalogue-engine`) and `HOUSE_PRODUCTS` (`src/lib/houseProducts/catalogue.ts`, Maple's own
hand-curated/Joto-sourced lines: drinkware, gifts, engraving, imported). **All of Phase 6-9's
wholesale-pack work is scoped to `HOUSE_PRODUCTS` only** — the supplier apparel catalogue is
already sold individually (one shirt, one hoodie, etc.), confirmed by reading `products.ts` and
`CatalogueProduct`'s own field comments.

**`CatalogueProduct.bundlePricing?: SupplierBundlePricing[]`** is the wholesale-pack pricing
shape (`src/lib/houseProducts/pricing/bundles.ts` + the type in `products.ts`). One entry per
option value (or one universal entry via `appliesTo: undefined`). `sellUnit: "case"|"pack"|"unit"`,
`itemsPerBundle`, and a `tiers: {bundleCount, totalItems, perItemCad, totalCad}[]` ladder where
`totalCad / bundleCount` is the real per-bundle price at that quantity break. **Important:**
`src/lib/houseProducts/jotoImportedCatalog.ts` (and likely siblings) is marked
"AUTO-GENERATED ... do not edit by hand" (regenerated from `scripts/joto-import/manifest.json`)
— confirms a runtime-derivation approach (never mutating stored bundlePricing data in place) is
the only approach that survives a re-import, per the directive's own explicit requirement.

**`src/lib/studio/pricing.ts`** is the apparel/headwear/mug chart-based pricing (CLAUDE.md's
`catalogueDisplayPrice()` lives here) — a *different* pricing system from bundlePricing, used by
supplier apparel and the three house "drinkware-*"/chart-based kinds. Bundle products are priced
entirely through `bundles.ts` instead; the two systems don't overlap on the same product.

**Confirmed real data for all 6 of the directive's reference products** (exact matches, not
invented):
| Product | File | slug | sellUnit | itemsPerBundle | tiers (bundleCount→totalCad) |
|---|---|---|---|---|---|
| 11oz Sublimation White Mug | jotoDrinkwareCatalogDraft.ts | `sublimation-mug-11oz-white-case-36` | case | 36 | 1→77.22, 60→3931.2 |
| 20oz Tumbler w/ Straw & Lid | jotoDrinkwareCatalogDraft.ts | `sublimation-skinny-tumbler-20oz-straw-pack-5` | pack | 5 | 1→77.8, 2→149.4, 5→342.25, 15→979.5 |
| Sublimation Canvas Tote Bag | jotoImportedCatalog.ts | `sublimation-tote-bagwhite-navy-blue` | pack | 10 | 1→185.4 |
| Engravable Leatherette Passport Holder | jotoGiftsCatalog.ts | (passport holder, ~line 339) | pack | 5 | 1→54.75 |
| Large Bottle-Shaped Ceramic Pot Coaster | jotoGiftsCatalog.ts | `sublimation-pot-coaster-bottle-shaped-pack-6` | pack | 6 | 1→25.38, 4→98.4, 16→381.12, 32→712.32 |
| Engravable Bamboo Cutting Board 8x6 | jotoGiftsCatalog.ts | `engraving-bamboo-cutting-board-8x6-pack-5` | pack | 5 | 1→38.35 |

**Individual-retail rounding rule, verified algebraically against all 6 directive examples plus
every multi-tier row above** (all match): given a tier's `totalCad` and real item count
`itemCount = bundleCount * itemsPerBundle`, compute `totalCents = round(totalCad*100)`, then find
the SMALLEST cents value `c` of the form `10k+9` (k=0,1,2,...) such that `c * itemCount >=
totalCents`. This is pure integer arithmetic (no float rounding risk) and correctly handles the
"$4.29 stays $4.29" exact-match case and the "$4.291 becomes $4.39" over-the-exact-value case.

## Phase-by-phase status

### Phase 1 — VistaPrint/competitor research
**Status: backgrounded, fork launched, not yet returned.** Fork name/id not persisted here (not
needed — I'll get a notification). If resuming cold, just check: did a message/notification about
VistaPrint research ever arrive? If not, it may need relaunching.

### Phase 2-5 — Wall Arts category + Canvas Studio + visualization
**Status: not started.** Depends on Phase 1's findings landing first (informs the configurator
design) and on understanding the existing Studio architecture more deeply
(`CanvasStage.tsx`, `productDecorationProfile.ts`, `printAreas.ts`) before extending it for a
non-garment, multi-photo, collage-capable product type. This is the largest unstarted body of
work in the whole directive — expect it to need its own dedicated, deep pass.

### Phase 6 — wholesale pack/case catalogue audit
**Status: backgrounded, fork launched, not yet returned.** Will produce the full GROUP A/B/C/D
classification across all of `src/lib/houseProducts/*.ts`. The 6 directive reference products are
already independently confirmed above (GROUP A, by inspection) regardless of what the fork finds
for the rest of the catalogue.

### Phase 7 — individual retail pricing engine
**Status: starting now.** Plan: a new pure module (`src/lib/houseProducts/pricing/
individualRetailPricing.ts`) with `roundUpToX9Cents()` and a `convertBundleEntryToIndividualUnits()`
that derives a `sellUnit: "unit"` version of any case/pack `SupplierBundlePricing` entry, built and
tested against the 6 confirmed reference products first, then wired into `BundleConfigurator.tsx`/
checkout once the Phase 6 fork confirms which products should actually use it (GROUP A only).

### Phase 8 — bulk pricing and inventory integrity
**Status: not started.** Depends on Phase 7's conversion function existing first.

### Phase 9 — site-wide retail pricing rollout + before/after report
**Status: not started.** The `docs/reports/retail-pricing-changes.xlsx`/`.csv` deliverable depends
on Phase 6's fork completing (needs the full before/after table, not just the 6 examples).

### Phase 10 — universal customization audit
**Status: backgrounded, fork launched, not yet returned.**

### Phase 11-12 — three Studio modes + engraving Studio
**Status: not started.** Depends on Phase 10's findings.

### Phase 13-14 — image coverage + missing-image spreadsheet
**Status: not started.**

### Phase 15-17 — testing, visual QA, final validation/Preview
**Status: not started.**

## Files changed so far
- `.gitignore` — merge conflict resolution only (kept both branches' additions).
- `docs/PROJECT-CONTINUITY.md` — merge conflict resolution, kept current, unchanged content.
- `docs/PROJECT-CONTINUITY-2026-12-23-general-reference.md` — new, archived from
  `docs/master-directive-tracking` branch.
- `docs/round4-progress.md` — this file.
- (merged, not authored this round) `docs/image-inventory-2026-12-23.md`,
  `docs/supplier-image-resources-2026-12-23.md`, `scripts/catalog-image-inventory.mjs`,
  `catalogue-engine/OUTREACH_DRAFTS.md`, `scripts/image-import/README.md`,
  `scripts/image-import/watch-and-import.mjs`, `docs/catalogue-pricing-audit-2026-12-23b.md`,
  `docs/maple-imprint-master-readiness-report.md`, `docs/master-directive-progress-2026-12-23.md`,
  `docs/migration-status-reconciliation-2026-12-23.md`.

## Commits this round
- `fdc3b0e` and two other merge commits (image-inventory, image-import-pipeline-docs,
  master-directive-tracking) folding in the three non-overlapping branches.
- (none yet for actual Round 4 feature work — next commit will be the pricing module.)

## External dependencies / things only the owner can resolve
- Everything already flagged in `docs/round-3c-production-readiness-package.md` (Production
  backup, webhook subscription verification, Square/env dashboard confirmation) is unchanged and
  still outstanding — not re-litigated this round.
- Phase 13's supplier-photo access (S&S Canada vs. Bangladesh-test Cloudflare 1009; SanMar Canada
  embedded-image restrictions) — do not re-investigate from scratch; read
  `docs/supplier-image-resources-2026-12-23.md` (just merged in) first.

## Next action
Build `individualRetailPricing.ts`, write tests against the 6 confirmed reference products
(including multi-tier correctness, not just tier 1), then check on the three background forks.
