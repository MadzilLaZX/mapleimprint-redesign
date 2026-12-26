# Round 4 — persistent progress tracker

**Branch:** `feature/wall-art-unit-pricing-universal-studio` (based on `checkout-recovery-round3` @ `6b37fbb`)
**Started:** 2026-12-27. This file is the resumption anchor if the session is interrupted —
keep it current after every meaningful step, not just at the end.

## Current phase
Phases 0, 2, 3, 6, 7, 8, 9, 10, 12, 14 done. Phase 15's deliverable is
`docs/round4-consolidated-report.md` — the full consolidated report with evidence, the live
Preview link, and the remaining owner-dependent blockers. Remaining, in order of value: Phase 4/5
(advanced canvas editing + real room visualization — new procedural 3D work, not started), Phase
13 (closing the 36-SKU/28-engraving photo gap — needs real photography or supplier access, not
independently actionable). Phase 11 ("three Studio modes") and the literal "20 customer journeys"
enumeration are both confirmed lost to an earlier context compaction with no surviving definition
anywhere in `docs/` — disclosed in the consolidated report rather than guessed at.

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
**Status: done (research only).** Key findings (full detail in the fork's returned report, not
re-saved verbatim here — re-run the same research fork prompt if the detail is needed again):
- VistaPrint canvas sizes: 8x8, 8x12, 12x12, 12x16, 16x20, 16x24, 24x36in. Two depths (0.75in,
  1.5in "Recommended"/bolder). Frame colour choice (black/white/walnut/unframed) **only available
  on the 0.75in depth** — 1.5in has no frame option. No literal "gallery wrap" wording, just
  "wrapped on a wooden frame." No visible bulk-discount ladder past qty 50 (routes to a quote).
- Pricing itself is JS-rendered, not visible to a static fetch — only "starting at under $10"
  confirmed from page copy.
- Resolution warnings are keyed to 300 PPI at output size, with explicit guidance against
  upscaling and against social-media-sourced images — no literal pixel-minimum table published.
- No evidence of a true dynamic/interactive room-visualizer — the "room preview" in VistaPrint's
  own marketing appears to be static photography, not a live feature. This matters: Maple can
  ship an honest, simpler wrap/edge preview and be at parity with (or ahead of) the actual
  functional bar, while still being transparent that any room-context image is illustrative.
- Other retailers (Posterjack/CanvasPop/Shutterfly) scanned briefly — nothing contradicts the
  above; Shutterfly ships a printed paper placement template instead of a digital room preview.
- **Actionable for Phase 3 design**: depth-gates-frame-choice is a real, testable competitor
  pattern — don't invent a frame+1.5in-depth combo unless Maple's own supplier can actually
  produce it. Prioritize a genuine, accurate wrap/edge preview over a fancy 3D room render.

### Phase 2-5 — Wall Arts category + Canvas Studio + visualization
**Status: Phase 2 done (commit `a2f1815`). Phase 3's minimal safe version done this session (not
yet committed as of writing this) — a real interactive Studio editor for Canvas Prints, still
quote-only throughout, no fabricated price or specs. Phase 4 (deeper Konva editing extensions
beyond what Studio already does generically) and Phase 5 (realistic room/wrap visualization beyond
the generic Flat3DPreview every flat print piece already gets) not separately built — see below
for why the generic 3D preview already covers most of what Phase 5 asked for.**

**Phase 3 work** — researched via a dedicated investigation fork (traced `productDecorationProfile.ts`,
`printAreas.ts`, `CanvasStage.tsx`, `StudioClient.tsx`, `drinkwareCustomization.ts` end-to-end) before
writing any code, then implemented the smallest safe version it identified: a real Studio photo
editor behind Canvas Prints' product page, not just a static info card, while never fabricating a
price (no automated cost exists for any canvas-print configuration, unlike drinkware which at
least has a real blank price).
- New `houseProductKind: "canvas-print"` (distinct from plain `"quote-only"`, which never reaches
  Studio at all) — `wallArtsCatalog.ts`'s product now uses it. New `canvasPrintOptions?: {
  depths, frames }` field on `CatalogueProduct` (`products.ts`) for the two independent picker
  choices (depth and frame aren't the same choice, unlike `quoteOnlyInfo.materials`' flat list).
- New `src/components/products/CanvasPrintConfigurator.tsx`: size/orientation/depth/frame pickers
  (all real VistaPrint-researched options from `wallArtsCatalog.ts`, no invented specs), then
  POSTs to `/api/studio` with `pricingSnapshot: null` (not a fabricated $0) and opens Studio. Also
  offers "Skip the editor — just request a quote" (same QuoteCartHandoff pattern as every other
  quote-routed configurator).
- New `src/lib/studio/canvasPrintCustomization.ts` (mirrors `drinkwareCustomization.ts`): keyed on
  `categorySlug === "wall-arts" && subcategorySlug === "canvas-prints"`, not `houseProductKind` —
  `DesignProjectRecord` (what StudioClient actually has) carries no `houseProductKind` field at
  all, same reason `drinkwareConfigFor` doesn't key on it either. Always `requiresQuote: true`.
- New `"canvas-face"` `DesignSideType` (`types.ts`) + `PRINT_AREAS`/`PLACEMENT_GEOMETRY` placeholder
  entries + new `"canvas"` `ProductFamily` (`productDecorationProfile.ts`, one `REVIEW_REQUIRED`
  location, mapped from `categorySlug === "wall-arts"` — without this mapping it would have
  silently fallen through to the "tee" default and shown a t-shirt chest template, the exact
  misrouting bug class already fixed once for stickers/engraving).
- **Generalized `printAreaOverrideFor()`'s gate** (previously hardcoded to only `"banner-face"`)
  to also cover `"canvas-face"` — both need their real customer-chosen width/height threaded into
  the editing canvas instead of a fixed box, and the geometry function it already called
  (`bannerPlacementGeometry`, despite its name) was already fully generic, needing zero changes
  itself. Left poster-front's own pre-existing, separate gap (its chosen size is stored but never
  actually read back into the editing box — confirmed via `PosterConfigurator.tsx:70` passing a
  real size that `printAreaOverrideFor` then silently discards) untouched — a real, disclosed,
  pre-existing issue, but fixing it wasn't needed for canvas prints and touching a live product's
  editing geometry wasn't in scope for this pass.
  - **NOTE: this is a plausible finding from the investigation fork's report, not independently
    re-verified line-by-line in this session — if it matters later, confirm `PosterConfigurator.tsx`'s
    actual size-passing behavior directly before relying on it.**
- `CreateDesignProjectInput.pricingSnapshot` type widened to `PricingSnapshot | null` (matches
  `DesignProjectRecord`'s own already-nullable field) — every price display in Studio
  (`priceBreakdown`, `Inspector`, `ReviewPanel`) was already written `| null` and gated with
  `{priceBreakdown && (...)}`, so passing `null` hides every price display consistently with zero
  other UI changes needed. One real fix required: `handleApproveAndAddToCart`'s guard
  (`StudioClient.tsx`) returned early on `!priceBreakdown` unconditionally, which would have
  silently broken the "Approve & Request a Quote" button for canvas prints (and any future
  no-price product) — narrowed to only require a real `priceBreakdown` on the non-quote
  (real-checkout) path.
- New-upload auto-fit coverage bumped to 0.98 (near-full-bleed) specifically for `"canvas-face"`,
  vs. the ~0.68 "decorative logo" default every other location uses — a canvas print's one photo
  IS the whole product. Still contain-fit, not true cover/crop (no auto-cover helper exists in this
  codebase yet) — customer can crop/reposition manually via the existing Inspector crop tool.
- The existing PPI/print-quality warning (`Inspector.tsx`'s `MIN_PRINT_PPI = 150`) and the generic
  `Flat3DPreview` 2D/3D toggle (not in `FAMILIES_WITHOUT_3D`, so canvas gets it automatically, same
  as poster/banner/sticker) both work for canvas prints with ZERO code changes — both were already
  written generically enough to need no canvas-specific logic once the print-area override was
  wired in. This is most of what Phase 5 ("realistic visualization") asked for in practice — a real
  rotatable flat-object 3D preview, honestly not a "canvas hanging in a photographed room" scene
  (that would need new procedural geometry/room art, not built this pass).
- **Verified live** via a real dev server + Playwright (not just curl/unit tests): product page
  renders all pickers correctly with no fabricated price; clicking "Position Your Photo" creates a
  real DesignProject and opens Studio cleanly (zero console/page errors); Studio shows the correct
  square print-area box for an 8"x8" selection, the REVIEW_REQUIRED "Special placement" notice, the
  2D/3D toggle, and NO price panel anywhere in the UI. Image upload itself hit a 500 error from a
  **pre-existing local-sandbox limitation** (`SUPABASE_SERVICE_ROLE_KEY` not set in this dev
  environment's `.env.local`) — confirmed this is NOT a canvas-specific regression by reproducing
  the identical error on the existing, already-shipped Posters product in the same session.
  `tsc --noEmit`, full-project `eslint`, and all 853 `npm test` tests clean throughout.

Phase 2 integration verified live (no per-surface wiring needed — all consume
`PRODUCT_CATEGORIES`/`shopProducts.ts` generically): sitemap.xml lists all 3 new URLs
(`/wall-arts`, `/wall-arts/canvas-prints`, `/wall-arts/canvas-prints/custom-canvas-prints`);
homepage `ShopByNeed`/Footer show "Wall Arts"; `/shop` lists it; `ShopFilters` maps over
`PRODUCT_CATEGORIES` so it appears in filters automatically.

Phase 2 work (commit `a2f1815`):
- Added a new `"wall-arts"` entry to `PRODUCT_CATEGORIES` (`src/lib/constants.ts`):
  `subcategories: ["Canvas Prints"]`. Appended at the end of the array, preserving the existing
  apparel-first homepage/nav order. This single addition propagates to `/products`,
  `/products/[category]`, `/products/[category]/[subcategory]`, the sitemap, `ShopByNeed`,
  `Footer`, `ShopFilters`, `homepageFeatured.ts`, `shopProducts.ts` — all confirmed via the shared
  `PRODUCT_CATEGORIES` architecture, no per-surface wiring needed.
- New file `src/lib/houseProducts/wallArtsCatalog.ts`: one real, sellable product, **"Custom
  Canvas Prints"** (`slug: custom-canvas-prints`), `houseProductKind: "quote-only"`, modeled
  directly on the existing "Photo Panels" precedent (`catalogue.ts` ~L399-421) — same
  `quote-only` + `quoteOnlyInfo.sizes`/`materials` pattern, same `printRuleVersion:
  "house-v1-vistaprint-2026-12-27"` naming convention signaling VistaPrint-researched (not
  Maple-confirmed) candidate specs. `startingPrice: null`, `images: []` (no real photography
  exists yet for this brand-new line — tracked below, not faked). Wired into `catalogue.ts`'s
  `HOUSE_PRODUCTS` aggregation.
- The other 8 directive-named wall-art product types (framed canvas, photo posters, acrylic/metal
  wall art, multi-panel canvas, photo plaques, etc.) have no confirmed Maple-producible specs —
  deliberately NOT added, per the "never ship an empty/fabricated product" rule. "Photo Panels"
  itself already exists under `gifts-promo`, not duplicated here.
- **Known gap, disclosed not fixed:** the category's `cover: "/images/products/wall-arts.jpg"`
  points at a file that does not exist (every other category has a real cover photo; this one
  doesn't, since there's no Wall Arts photography yet). A missing local image under `next/image`
  with a string `src` just 404s at the browser (shows a broken-image icon at the tile's
  dimensions) — confirmed non-fatal, doesn't break the build or the page, but isn't premium.
  Rather than borrow another category's unrelated photo (misleading) or fabricate a stock/AI
  image (against the no-fabricated-imagery rule), left the path as the honest "needs this exact
  file" placeholder it already reads as. **Owner action item:** supply a real Wall Arts /
  Canvas Prints cover photo; flag again in the Phase 14 missing-image spreadsheet.
- Verified live via dev server + curl: `/products` lists "Wall Arts"; `/products/wall-arts` shows
  "Canvas Prints"; `/products/wall-arts/canvas-prints` lists "Custom Canvas Prints"; the product
  page itself renders the `QuoteOnlyConfigurator` with a working "Request a quote" CTA. `tsc
  --noEmit` clean, `eslint` clean, full `npm test` suite (853 tests) green, zero regressions.

Phases 3-5 depend on understanding the existing Studio architecture more deeply (`CanvasStage.tsx`,
`productDecorationProfile.ts`, `printAreas.ts`) before extending it for a non-garment,
multi-photo, collage-capable product type. Expect this to need its own dedicated, deep pass —
likely several sessions' worth given the directive's own scope (configurable size/depth/frame
model, non-destructive multi-photo editing, genuine PPI checks, realistic wrap/room preview).

### Phase 6 — wholesale pack/case catalogue audit
**Status: done.** Full results (fork's complete report preserved in the conversation; key facts
captured here so they survive compaction):
- **39 total `bundlePricing` entries** across `jotoDrinkwareCatalogDraft.ts` (most),
  `jotoGiftsCatalog.ts`, `jotoImportedCatalog.ts`. Confirmed **zero** pack/case language anywhere
  in the S&S/SanMar supplier catalogue (`products.json`, 439k lines grepped) — the wholesale-pack
  problem is 100% confined to these 3 house-product files.
  - 1 already `sellUnit: "unit"` (`sublimation-travel-mug-17oz`) — the existing shipped precedent
    for what every Group A conversion should look like.
  - **Group A (convert): 36 products / 38 bundlePricing entries** (a couple have 2-3
    `appliesTo`-variant entries). Now converted automatically by `retailBundleEntryFor()` — no
    per-product allowlist needed, since the default behavior IS the conversion.
  - **Group B (genuine multi-piece set): 0** among published products.
  - **Group C (legitimate production minimum): 0** found.
  - **Group D (ambiguous, owner confirmation needed): 2** —
    `sublimation-mug-starter-pack-11oz-36` / `-15oz-36` ("a mixed pack of 36 ASSORTED mugs...
    ideal for testing prints," i.e. not 36 interchangeable units — "1 unit" has no defined
    meaning). Marked `bundleSoldAsWholeBundleOnly: true` in the data (commit `e8b57c1`) so they
    stay priced as a whole pack until the owner decides whether to make them an individually-
    sellable randomized assortment instead.
- `promo-*` houseProductKind products and `jotoBlanksCatalogDraft.ts`'s 10 products: already
  individually priced with no bundlePricing wrapper at all — confirmed no action needed.
- `engravingCatalogDraft.ts`'s 25 products are flat bulk-service prices for ONE shared design
  across many pieces (e.g. "25 engraved wooden keychains, $199") — structurally a service price,
  not case/pack retail data; all `status: "draft"` (unpublished) regardless. No conversion needed;
  revisit only if/when these get published.
- Full per-product real-data table (all 36 Group A products' slugs/tiers/prices) is in the fork's
  returned report in this conversation — re-run the same audit fork prompt to regenerate it if
  this file is read cold without that history (needed for Phase 9's spreadsheet).

### Phase 7 — individual retail pricing engine
**Status: done.** `src/lib/houseProducts/pricing/individualRetailPricing.ts` —
`roundUpToX9Cents()` (pure integer micro-dollar arithmetic, no float risk) +
`individualPriceCadFromTotal()` + `convertBundleEntryToIndividualUnits()`. Verified against all 6
directive reference products (exact match) including full multi-tier ladders — the tumbler
conversion independently reproduces the directive's own stated "1-9/10-24/25-74/75+ items" tier
boundaries exactly. 12 tests, all passing. Wired in via `bundles.ts`'s new `retailBundleEntryFor()`
— the ONE place both `BundleConfigurator.tsx` (display/add-to-cart) and `priceCartItem.ts`
(server-side authoritative recompute) now call, so they can't diverge. Commits `233705c`, `e8b57c1`.
**Key design decision**: the first tier's threshold always drops to 1 item (not `itemsPerBundle`)
— confirmed necessary and correct by the tumbler ladder matching the directive's own example
exactly; every later tier keeps its real item-count threshold unchanged (a genuine volume break,
not a packaging artifact).
**Also fixed while here**: `BundleConfigurator.tsx`'s `isSublimationGift()` was checking
`categorySlug === "personalized-engraving"`, which incorrectly excluded genuine sublimation
products filed under `gifts-promo` (the tote bag, photo panels, a bookmark, two keychains) — see
Phase 10 notes below. Broadened to match any `sublimation-` slug regardless of category.
**Quantity-control wording**: now reads "Quantity" (not "Number of packs/cases") once a product
resolves to `sellUnit: "unit"`; default minimum is 1 (automatic, since the converted tier[0]
threshold is 1).
**Not yet done**: legacy-cart disambiguation. Not built, by deliberate judgment call — this
specific BundleConfigurator/individual-pricing pathway has never been live in Production
(`CHECKOUT_DISABLED=true` there, no real customers), so no persisted cart can exist anywhere that
encodes "quantity means cases" for these products under real use. Revisit if this ships before a
real launch, or if staging/preview ever accumulates carts worth preserving across this change.

### Phase 8 — bulk pricing and inventory integrity
**Status: pricing-correctness part done; inventory-separation part not started.**
`retailBundlePricingMonotonicity.test.ts` (commit `78d75e1`) exercises EVERY real bundlePricing
entry in the live catalogue (68, not a hand-picked sample) and proves: unit price never rises
with quantity; crossing a tier threshold never costs more than staying just below it; total price
for a larger quantity is never less than for a smaller one; every converted product's lowest tier
genuinely starts at 1; Group D stays excluded. This is Phase 8's "test every tier boundary...
identify unintended total-price drops" requirement, satisfied catalogue-wide.
**Still not done**: the *separate internal tracking* requirement — customer order quantity vs.
supplier pack size vs. procurement/inventory/weight must stay distinct even though they now share
one "quantity" number in the cart. Need to check `src/lib/checkout/inventoryProvider.ts` and
shipping-weight lookup (`lineShippingWeightLb`, confirmed already correct/tested) for any
case-based-inventory assumption; no dedicated procurement-tracking model exists yet (disclosed in
the Phase 9 spreadsheet's "Procurement Concerns" tab, not silently skipped).

### Phase 9 — site-wide retail pricing rollout + before/after report
**Status: mostly done.** Pricing resolves correctly everywhere that calls
`retailBundleEntryFor`/`bundleUnitPrice`/`bundleCartTiers` (product page, cart, checkout
recompute). Wholesale-language removal (62 "Sold by the case/pack of N" descriptions →
"Sold individually") and the "Quantity" relabel both done and verified live against a real dev
server (commits `e8b57c1`, `de32508`) — confirmed on the mug/tumbler/tote-bag product pages.
**Mandatory spreadsheet deliverable done**:
`E:\mapleimprint-redesign\docs\reports\retail-pricing-changes.xlsx` +
`E:\mapleimprint-redesign\docs\reports\retail-pricing-changes.csv` — built from a direct Node
dump of `HOUSE_PRODUCTS` (every real `bundlePricing` entry, zero hand-transcription risk), not a
copy of the fork's prose summary. 68 total entries: 65 converted (Group A), 1 already-individual
pre-Round-4, 2 Group D exceptions. 8 tabs: Executive Summary, Converted Products (with a native
Excel `=CEILING(price/qty-0.09,0.1)+0.09` formula column that independently re-derives the same
rounding rule — verified by hand to match the Python-computed value on all 65 rows), Genuine
Retail Sets / Production Minimums / Pricing Exceptions (all correctly empty, with an explanatory
note each), Procurement Concerns (documents the Phase 8 gap honestly), Tier Changes (the 37
multi-tier products' before/after ladders side by side), and "Needing Clarification" (Excel's
31-char sheet-name limit forced a shortened tab name — the full "Products Requiring
Clarification" name is written as the tab's own title cell). **Disclosed limitation**: this
Windows sandbox's LibreOffice recalc tool failed (`socket.AF_UNIX` doesn't exist on Windows), so
the formula column has no cached value until a real spreadsheet app opens and recalculates it —
verified the formula's correctness independently in Python instead (0 mismatches across all 65
rows) rather than claiming a clean recalc that didn't actually run.
**Found and fixed a real, serious regression by doing exactly this check** (commit `68c93e6`):
`catalogueDisplayPrice()` — the one CLAUDE.md-mandated function every listing surface must call —
had no `bundlePricing` branch, so every one of the 65 converted products was STILL showing its
stale case/pack price (confirmed live: the homepage featured carousel genuinely showed
$77.22/$77.80/$185.40) everywhere except the product page itself (which calls
`retailBundleEntryFor` directly and was always correct). Fixed by adding a bundlePricing branch to
`catalogueDisplayPrice()` itself — centralized, so every caller (homepage, shop, category, search,
structured data) is fixed at once, not patched one call site at a time. Re-verified live:
homepage now shows $2.19/$15.59/$18.59. 3 new regression tests.
Product `name` fields (e.g. "— Case of 36") were deliberately left unchanged (only `description`
text was cleaned up) to avoid a riskier, broader rename touching SEO titles/breadcrumbs/cart line
names/search — flagged as a disclosed scope boundary, not an oversight.

### Phase 10 — universal customization audit
**Status: done.** Real bug found and fixed (`isSublimationGift()` gating). Both remaining open
items investigated to a definitive resolution rather than left as TODOs — see below for why
`bundleDesignableAsMugWrap` stays as a data-integrity assertion and why drinkware correctly stays
quote-only (not a gap — `calculateMugDecorationPrice()`'s numbers are an unconfirmed placeholder,
wiring them in would mean charging an unapproved, possibly-wrong decoration price). Full fork
report preserved in conversation; key facts:
- **Gating logic**: `resolveProductCapability()` (`src/lib/productCapability.ts:55-82`) routes by
  `houseProductKind` first, then `bundlePricing.length > 0` → `BundleConfigurator`. *Inside*
  BundleConfigurator, a second, narrower check (`designable = Boolean(drinkwareCfg) ||
  isSublimationGift(product)`) decides whether a Customize button appears at all.
  `drinkwareConfigFor()` (`src/lib/studio/drinkwareCustomization.ts`) is true for
  `categorySlug === "drinkware"` minus `engraved-personalized` subcategory.
- **`bundleDesignableAsMugWrap` — investigated and resolved, decision: leave as-is.** Confirmed
  read by zero runtime gating code (grepped `BundleConfigurator.tsx`, `StudioClient.tsx`,
  `priceCartItem.ts`, `productCapability.ts` — no hits outside the test file); category/subcategory
  alone decides eligibility via `drinkwareConfigFor`'s `categorySlug === "drinkware"` heuristic,
  which makes the flag redundant with that heuristic, not a bug it's covering for. Decided to
  **keep it as a data-integrity audit signal, not wire it into runtime logic**: it costs nothing
  to keep, `catalogueCapability.test.ts` already uses it as a real regression check (a future Joto
  import of a non-cylindrical vessel wrongly treated as wrap-designable would fail that test), and
  removing it would mean touching 40+ data entries for zero behavioural gain. Not dead-in-the-bad
  sense — it's an assertion target, not unused data.
- **Bug found and fixed** (commit `e8b57c1`): `isSublimationGift()`'s category restriction
  incorrectly blocked Customize on genuine sublimation gifts-promo products. Fixed.
- **`calculateMugDecorationPrice()` wiring — investigated, decision: correctly NOT wired, stays
  quote-only.** Traced why: the function short-circuits on `product.priceTiers === null`, and
  **every drinkware product in the real catalogue has `priceTiers: null`** — the 3 chart-based
  `houseProductKind: "drinkware-*"` products (tumblers/water-bottles/pint-glasses) price via a
  flat `startingPrice` with no tiers, and the real Joto sublimation mugs price via `bundlePricing`
  instead. So "wiring it in" as literally described would be a no-op for every live product; making
  it actually fire would require fabricating a new blank-price/tier source. More importantly,
  `MUG_CHART`'s own header comment says its $ figures are "the pricing FORMULA only... honestly
  deferred until a real mug product exists to test against" — written speculatively before any
  real mug existed, for a generic "one-side vs. wrap-around decoration mode" choice that doesn't
  even match how dye-sublimation mug printing actually works (full-wrap transfer, not a
  partial-coverage choice). Real sublimation mugs exist now, but nobody has confirmed MUG_CHART's
  numbers against their actual production cost — charging customers an invented decoration price
  the owner never approved would violate the no-fabricated-pricing rule. Correctly stays
  quote-only until the owner confirms real per-unit decoration costs for the sublimation-wrap
  process; not a bug, not further actionable without that input.
- **Confirmed deliberate, correct, not a bug**: `engraved-personalized` drinkware exclusion, all
  `engraving-*` slugged products (no Studio UI built for laser engraving at all — this is exactly
  Phase 12's Engraving Studio ask), and the 25 `ENGRAVING_CATALOGUE_DRAFT` products' `"draft"`
  status (unpublished pending physical sample approval — a separate decision from customization).
- `engravingTemplateMeta` (templateId/customerInputs/layoutType/zoneInstructions/textStrokeRule)
  already exists as real data on the engraving-draft entries — partial groundwork for Phase 12,
  consumed by zero UI today.

### Phase 11-12 — three Studio modes + engraving Studio
**Status: not started.** Depends on Phase 10's findings.

### Phase 11-12 — three Studio modes + dedicated Engraving Studio
**Status: Phase 12 (Engraving Studio) architecture-complete this session; "three Studio modes"
(Phase 11) could not be re-derived — the original directive's exact wording for that specific
sub-phase was lost to context compaction earlier in this session and no surviving definition
exists anywhere in the repo (searched `docs/` directly). Flagged as a genuine ambiguity, not
guessed at.**

Phase 12: built the full "architecture ready, zero live behavioral change" pipeline for the 28
draft personalized-engraving products (`src/lib/houseProducts/engravingCatalogDraft.ts`) —
`parseCustomerInputs()` (generically parses the real `customerInputs` mini-DSL into a form
schema, tested against all 28 real spec strings), a new `houseProductKind: "engraving"` +
capability kind (`requiresQuote: false` — unlike canvas-print, `startingPrice` is already a real,
owner-set flat retail price for the finished personalized item), a real tamper-resistant
server-side price recompute in `priceCartItem.ts`, a new `"engraving"` `ProductFamily` + one
`REVIEW_REQUIRED` `"engraving-face"` print location, and `EngravingConfigurator.tsx` — a
personalization FORM (not a freeform Konva editor; every product is "Flat single-side layout")
that hands its answers to `StudioClient` via a sessionStorage one-shot, same pattern as
`QUOTE_PREFILL_KEY`.

A real, non-obvious bug was caught and fixed along the way: `categorySlug`
`"personalized-engraving"` is **not exclusive** to these 28 drafts — `jotoGiftsCatalog.ts`'s real,
LIVE sublimation gift products share the exact same category *and* subcategory space (both use
e.g. `"kitchen-gifts"`/`"business-gifts"`). A naive category-based family mapping would have
silently hijacked those already-working live products' Studio routing. Fixed by threading an
optional `productSlug` into `familyFor()`/`decorationProfileFor()` (same precedent as
`preview3d.ts`'s `accessoryKindFor()`, which solved an identical disambiguation problem), checked
against the real 28-slug set first. Locked in with regression tests proving both directions: a
real Joto slug still resolves to `"accessory"`, every real draft engraving slug resolves to
`"engraving"`.

**Not done, and cannot be done this round**: actually publishing any of the 28 products (flipping
`status: "draft"` → live). Every single entry's own `engravingTemplateMeta.templateStatus` reads
"Pending physical blank measurement and sample approval" — a genuine, disclosed, unconfirmed-
physical-measurement gap, not a technicality. This is an owner decision pending real physical
sample approval, not something to unilaterally flip. Consequently this was verified via unit/
integration tests against the real catalogue data, not a live-browser Playwright walkthrough —
the product page, `/api/studio` POST route, and `priceCartItem.ts` each independently 404/reject
drafts, so there is genuinely no live URL to screenshot today.

### Phase 13-14 — image coverage + missing-image spreadsheet
**Status: Phase 14 (missing-image spreadsheet) done this session. Phase 13 (maximizing real photo
coverage across the whole catalogue) not attempted — would require either new real photography
(out of scope for a coding session) or chasing down supplier-side image access per
`docs/supplier-image-resources-2026-12-23.md`, already flagged as owner/supplier-dependent.**

`docs/reports/missing-product-photography.xlsx` + `.csv` — real, catalogue-wide audit (scanned the
live `PRODUCTS` array for `images.length === 0`): 74 rows total — **36 live, customer-facing
products** genuinely missing photography today (mostly Berne/Columbia/Devon & Jones apparel SKUs —
a real supplier-image gap, not a code bug) plus the 38 draft personalized-engraving products
(expected — `engravingCatalogDraft.ts`'s own header says `images: []` is deliberate, "Exclude Blank
costs... from all public feeds"). Two-tab workbook (Summary + Missing Photography), sortable/
filterable, Arial throughout, no wholesale cost data. This is the real customer-facing photography
gap to action — the 36 live rows are what actually affects the storefront today.

### Phase 15-17 — testing, visual QA, final validation/Preview
**Status: not started.**

## Files changed so far
- `.gitignore`, `docs/PROJECT-CONTINUITY.md`, `docs/PROJECT-CONTINUITY-2026-12-23-general-reference.md`
  — Phase 0 merge-conflict resolution (see Phase 0 above).
- `docs/round4-progress.md` — this file.
- `src/lib/houseProducts/pricing/individualRetailPricing.ts` + `.test.ts` — Phase 7's
  pricing-conversion engine (12 tests).
- `src/lib/houseProducts/pricing/retailBundlePricingMonotonicity.test.ts` — Phase 8's
  catalogue-wide boundary/monotonicity regression suite (6 tests, runs against real `PRODUCTS`).
- `src/lib/houseProducts/pricing/bundles.ts` — added `retailBundleEntryFor()`.
- `src/lib/products.ts` — added `bundleSoldAsWholeBundleOnly?: boolean`.
- `src/lib/houseProducts/jotoDrinkwareCatalogDraft.ts`, `jotoGiftsCatalog.ts`,
  `jotoImportedCatalog.ts` — flagged the 2 Group D starter-pack mugs; rewrote 62 "sold by the
  case/pack of N" description strings to "Sold individually."
- `src/components/products/BundleConfigurator.tsx` — uses `retailBundleEntryFor`, "Quantity"
  wording, broadened `isSublimationGift()`.
- `src/lib/checkout/priceCartItem.ts` (+ `.test.ts`) — uses `retailBundleEntryFor`; updated the
  hardcoded-old-price test, added a 2-unit case.
- `src/lib/studio/pricing.ts` (+ `.test.ts`) — added the missing `bundlePricing` branch to
  `catalogueDisplayPrice()` (the stale-case-price regression fix); 3 new tests.
- `docs/reports/retail-pricing-changes.xlsx` + `.csv` — Phase 9's mandatory before/after deliverable
  (68 real bundlePricing entries, 8-tab workbook, no wholesale cost data).
- `src/lib/constants.ts` — added the `"wall-arts"` category to `PRODUCT_CATEGORIES`.
- `src/lib/houseProducts/wallArtsCatalog.ts` — new, Phase 2's "Custom Canvas Prints" quote-only
  product.
- `src/lib/houseProducts/catalogue.ts` — wired `WALL_ARTS_CATALOGUE` into `HOUSE_PRODUCTS`.
- `package.json` — registered the new test files in the `test` script.
- Phase 3 (Canvas Studio editor): `src/lib/houseProducts/wallArtsCatalog.ts` (switched to
  `houseProductKind: "canvas-print"`, added `canvasPrintOptions`), `src/lib/products.ts` (new
  `houseProductKind` value + `canvasPrintOptions` field), `src/lib/productCapability.ts` (new
  `"canvas-print"` capability kind), `src/components/products/ProductCustomizer.tsx` (new case),
  new `src/components/products/CanvasPrintConfigurator.tsx`, new
  `src/lib/studio/canvasPrintCustomization.ts`, `src/lib/studio/types.ts` (new `"canvas-face"`
  DesignSideType, nullable `CreateDesignProjectInput.pricingSnapshot`),
  `src/lib/studio/printAreas.ts` (new PRINT_AREAS/PLACEMENT_GEOMETRY entries, generalized
  `printAreaOverrideFor`, new `"canvas-flat"` background), `src/lib/studio/productDecorationProfile.ts`
  (new `"canvas"` ProductFamily + mapping), `src/lib/studio/templates.ts` (new Record entry, no
  real templates yet), `src/components/studio/StudioClient.tsx` (wired `canvasPrintConfigFor`,
  fixed the `handleApproveAndAddToCart` null-priceBreakdown guard, bumped upload auto-fit coverage
  for canvas-face).
- (merged, not authored this round) image-inventory/image-import-pipeline docs and scripts,
  archived master-directive-tracking docs — see Phase 0 above for the full list.
- Phase 12 (Engraving Studio): new `src/lib/studio/engravingPersonalization.ts` (+ `.test.ts`) and
  `src/lib/studio/engravingCustomization.ts` (+ `.test.ts`), `src/lib/houseProducts/
  engravingCatalogDraft.ts` (tagged all 28 entries `houseProductKind: "engraving"`),
  `src/lib/products.ts` (new union value), `src/lib/productCapability.ts` (new `"engraving"`
  kind), `src/lib/checkout/priceCartItem.ts` (+ `.test.ts`, tamper-resistance regression),
  `src/lib/studio/productDecorationProfile.ts` (+ `.test.ts`, new family + Joto-collision
  disambiguation), `src/lib/studio/types.ts`/`printAreas.ts`/`templates.ts` (new
  `"engraving-face"` location plumbing), new `src/components/products/EngravingConfigurator.tsx`,
  `src/components/products/ProductCustomizer.tsx` (new case), `src/components/studio/
  StudioClient.tsx` (sessionStorage auto-seed effect), `src/components/studio/PreviewMode.tsx`/
  `ReviewPanel.tsx`/`src/app/api/studio/[id]/locations/route.ts` (threaded `productSlug` through).
- `docs/reports/missing-product-photography.xlsx` + `.csv` — Phase 14's deliverable (74 real rows:
  36 live + 38 draft, scanned directly from `PRODUCTS`).

## Commits this round
- 3 merge commits folding in `feature/image-inventory`, `feature/image-import-pipeline-docs`,
  `docs/master-directive-tracking` (docs/scripts only, no app code).
- `233705c` — Phase 7 pricing engine.
- `e8b57c1` — wired the engine into `BundleConfigurator`/`priceCartItem`, fixed the
  `isSublimationGift()` gating bug.
- `de32508` — description cleanup ("Sold individually.").
- `78d75e1` — Phase 8 catalogue-wide pricing-monotonicity regression tests.
- `72476d4` — Phase 9 `retail-pricing-changes.xlsx`/`.csv` deliverable.
- `24036e1` — progress doc update.
- `68c93e6` — Phase 9 fix: `catalogueDisplayPrice()` was missing a `bundlePricing` branch, so
  every converted product still showed its stale case/pack price on every listing surface except
  the product page itself. Fixed centrally; 3 new tests.
- `ab7a453` — progress doc update recording the fix.
- `a2f1815` — Phase 2: Wall Arts category + "Custom Canvas Prints" product + site integration.
- `72d88a7` — progress doc update marking Phase 2 fully done.
- `db9bd31` — progress doc update closing out Phase 10's two open items.
- `a674ed7` — Phase 3: real Studio photo editor for Canvas Prints, live-verified via Playwright.
- `8939a3b` — Phase 12 (1/2): Engraving Studio pricing/capability foundation (houseProductKind
  tagging, `engravingPersonalization.ts`/`engravingCustomization.ts`, `priceCartItem.ts`
  tamper-resistant recompute).
- `4c8dad5` — Phase 12 (2/2): engraving `ProductFamily`, print location & geometry (incl. the
  Joto-collision disambiguation fix + regression tests).
- `2ba6041` — Phase 12 (3/2): `EngravingConfigurator.tsx` UI + `StudioClient` sessionStorage
  auto-seed wiring.
- (pending) Phase 14: missing-product-photography spreadsheet.
- (pending) this progress-doc update.

## External dependencies / things only the owner can resolve
- Everything already flagged in `docs/round-3c-production-readiness-package.md` (Production
  backup, webhook subscription verification, Square/env dashboard confirmation) is unchanged and
  still outstanding — not re-litigated this round.
- Phase 13's supplier-photo access (S&S Canada vs. Bangladesh-test Cloudflare 1009; SanMar Canada
  embedded-image restrictions) — do not re-investigate from scratch; read
  `docs/supplier-image-resources-2026-12-23.md` (just merged in) first.
- The 2 Group D starter-pack mug products need the owner to confirm whether they should become an
  individually-sellable randomized assortment, or stay a non-divisible curated pack (currently
  defaulting to the latter, the safer choice, via `bundleSoldAsWholeBundleOnly`).
- **New**: if the owner wants instant (non-quote) checkout pricing for sublimation drinkware
  customization, they need to confirm real per-unit decoration costs for the actual wrap-transfer
  process — `MUG_CHART`'s $ figures in `src/lib/studio/pricing.ts` are an unconfirmed placeholder
  formula, not approved production costs, so drinkware correctly stays quote-only until then.
- **New**: Wall Arts has no real cover photo (`/images/products/wall-arts.jpg` doesn't exist) and
  "Custom Canvas Prints" has no real product photography — both need the owner to supply real
  images before this category looks finished; also in the Phase 14 missing-image spreadsheet (see
  below).
- Phase 8's "separate internal procurement/inventory tracking" model (customer quantity vs.
  supplier pack size) is still an open gap, honestly disclosed in the Phase 9 spreadsheet's
  "Procurement Concerns" tab, not yet built.
- **New (Phase 14)**: `docs/reports/missing-product-photography.xlsx` — 36 real, LIVE,
  customer-facing products (mostly Berne/Columbia/Devon & Jones apparel SKUs) have zero photos
  today. This is a real storefront gap, not a code bug — needs the owner (or supplier image
  access per `docs/supplier-image-resources-2026-12-23.md`) to supply real photography.
- **New (Phase 12)**: the 28 draft personalized-engraving products cannot go live until the owner
  physically confirms each product's real engraving zone/sample (every entry's own
  `engravingTemplateMeta.templateStatus` says so) — the Studio/checkout architecture is fully built
  and tested, ready the moment that confirmation happens and a product's `status` is flipped off
  `"draft"`.
- **New**: "three Studio modes" (Phase 11 of the original directive) could not be addressed this
  session — its exact wording was lost to an earlier context compaction and no surviving
  definition exists in this repo. If this still matters, the owner needs to re-state what the
  three modes were meant to be; re-guessing risked building the wrong thing.

## Next action
1. Phase 4/5 remainder: a true canvas-specific editing affordance beyond what Studio already does
   generically (e.g. a real auto-cover/crop-to-fill helper, rather than contain-fit at 98%
   coverage) and a genuine room/wrap visualization scene (the generic `Flat3DPreview` rotatable-box
   already gives SOME real 3D preview for free, same as poster/banner — a photographed-room scene
   would be new procedural work, not started).
2. Consider fixing the disclosed, pre-existing `printAreaOverrideFor`/poster-size gap (poster's own
   chosen dimensions are stored but never read back into its editing box) — separate from canvas
   prints, not required for this round, flagged for whoever picks it up next.
3. Phases 15-17: the 20 Playwright customer journeys, desktop/mobile visual QA, and a final
   deployed Vercel Preview + consolidated report with real evidence and remaining external
   blockers — none started yet this session.
4. Phase 11 ("three Studio modes") and un-publishing the 28 engraving products are both genuinely
   blocked on the owner (lost spec / physical sample approval respectively) — not revisited further
   without new input from them.
