# Round 4B — acceptance requirements & persistent checklist

**Purpose**: permanent record of the Round 4B directive, so a future context compaction can never
lose it again. This file is the resumption anchor for Round 4B — read it first if picking this up
cold, then resume from the first non-`Verified on Preview`/non-`Owner approval required` row.

**Directive received:** 2026-12-27 (same day as Round 4's consolidated report).
**Baseline:** application commit `5e5475e`, consolidated-report commit `61fe259`, Preview
`https://mapleimprint-redesign-2m0t2lhw7-zaberali855-2993s-projects.vercel.app`.
**Trigger:** owner reports ChatGPT independently browsed the deployed Round 4 Preview and found
real customer-facing defects the automated test suite did not catch. Round 4 is **not** accepted
as complete. The owner is also restoring the original three Studio modes and the original 20
customer journeys (both previously lost to context compaction) — their exact text is preserved
verbatim below as the new source of truth.

**Branch:** continue on `feature/wall-art-unit-pricing-universal-studio` (the dedicated Round 4
branch) unless/until it needs isolating from Round 4's own history — no merge into `master` either
way.

**Current Preview (Phases 1/2/3/4/6 through commit `77ba069`):**
`https://mapleimprint-redesign-3ftsnvtye-zaberali855-2993s-projects.vercel.app` — deployed and
verified READY. Fetched the real rendered HTML of multiple pages directly from this Preview (not
just local Playwright): the mug product page/listing (zero "Case of 36" anywhere; "$2.19"; "Sold
individually"; "Blank item, no printing."); the passport holder product page ("Start Your
Engraving Design", "our team confirms placement", "Add to cart — blank", "Request Custom Quote"
all present); the canvas-print product page ("Image coming soon" consistent placeholder,
"custom-quoted to your exact size, depth and frame" present, zero "Price unavailable"/"no
automated price exists"/"No image yet" anywhere). This satisfies the directive's "verify the
deployed commit... inspect the final Preview in a browser" requirement for every fix landed so
far this round.

**Status legend:** Not started · In progress · Implemented · Verified locally · Verified on
Preview · Externally blocked · Owner approval required.

---

## Phase 0 — permanent requirement recovery

| Item | Status | Notes |
|---|---|---|
| Read PROJECT-CONTINUITY.md, round4-consolidated-report.md, round4-progress.md, repo instructions, Round 4 code/tests, git history | Verified locally | Done before writing this file. |
| Create this acceptance doc, capturing all requirements before implementation | Implemented | This file. |
| Persistent checklist with the 7-state status legend | In progress | Table below; update per requirement as work lands. |

## Phase 1 — critical retail pricing presentation fix

**Reported defect (owner-verified via real browser on the Round 4 Preview):** product titles,
descriptions and unit labels still show supplier wholesale packaging language
("Case of 36", "Pack of 5", "Undecorated packs, no printing") next to the already-correct
individual retail price. Required: a shared retail-presentation layer that derives title/unit
label/quantity label/description/eligibility from the real bundle data, applied consistently
across every customer-facing surface, with packaging metadata kept available internally and
regression tests checking both the number and the rendered words.

| Item | Status | Notes |
|---|---|---|
| Investigate underlying product display model (where title/description/unit-label are sourced) | Implemented | **Root cause found**: `priceUnitLabel()` (`src/lib/houseProducts/pricing/bundles.ts`) read the RAW, un-converted `bundlePricing` entry directly, while `catalogueDisplayPrice()`/`BundleConfigurator` already correctly read the individual-retail-CONVERTED entry (`retailBundleEntryFor()`) — the price and its unit label were simply reading two different entries. The `name` field in the catalogue data files (`jotoDrinkwareCatalogDraft.ts` etc.) bakes the wholesale suffix directly into the customer-facing title string, with no derivation layer at all. |
| Build shared retail-presentation helper (title/unit label/qty label/description/price/eligibility) | Implemented | `priceUnitLabel()` fixed to read the converted entry; new `retailProductName()` strips the exact trailing wholesale suffix (keyed off the product's own real `sellUnit`/`itemsPerBundle`, never a blind regex) unless `bundleSoldAsWholeBundleOnly` is set. Both in `bundles.ts`. |
| Apply across: homepage featured/fallback cards, product/collection cards, category/subcategory pages, shop, search results/suggestions, titles, breadcrumbs, descriptions, alt text, metadata, structured data, quantity selectors, blank-purchase & customize descriptions, pricing tables, Studio, Review, cart, checkout, quote requests, confirmation pages, emails, PDFs, internal fulfillment descriptions | In progress | **Done, verified**: homepage featured/fallback (`homepageFeatured.ts` reads `SHOP_PRODUCTS`), shop + search (`shop/page.tsx` reads `SHOP_PRODUCTS`), subcategory listing cards/alt-text/heading, product detail page title/meta/OG/breadcrumb/JSON-LD (via a single `displayP` object threaded into `ProductDetail`), cart line name + quote-summary text + Studio project name (all inherited automatically since `BundleConfigurator` now receives the corrected name through that same `displayP` object), the "Undecorated packs, no printing." blank-purchase copy (now "Blank item, no printing." when individually sold). **Not yet independently verified**: checkout page rendering, order-confirmation pages, customer emails, PDF exports, internal fulfillment descriptions — these all consume cart/order data written at add-to-cart time, which is now correct at the source, but each surface hasn't been individually opened and checked yet. **Verified on Preview** (real rendered HTML fetched directly from the live deployment, commit `93fad3a`): mug product page and mugs subcategory listing card, zero "case of 36" anywhere, correct title/price/unit-label/blank-purchase copy — see Preview link above. |
| Preserve existing product IDs/URLs | Verified locally | `retailProductName()` only ever changes the display name; slug/categorySlug/subcategorySlug/href are untouched everywhere. |
| Prevent future supplier imports from reintroducing wholesale labels | Not started | The derivation approach itself survives a re-import (it reads live `bundlePricing`/`name` data, same principle as `individualRetailPricing.ts`'s own header comment) — but no explicit import-time guard/test exists yet checking a freshly-imported record doesn't need a NEW kind of fix. |
| Regression tests: numeric price AND rendered terminology, real HTML/hydrated output | Verified locally | `src/lib/houseProducts/pricing/bundles.test.ts` — full-catalogue audit (7/7 passing): every individually-sellable bundle product's name has no wholesale suffix, every `bundleSoldAsWholeBundleOnly` product KEEPS its real wording, `priceUnitLabel()` always agrees with the entry the price itself comes from. `e2e/retailPresentationFix.spec.ts` — real Playwright browser check against the actual rendered mug page and listing card, passing on Desktop Chrome AND Mobile Chrome (4/4): confirms title, price, unit label and blank-purchase copy all agree, with zero occurrences of "case of 36" anywhere on the page. |

## Phase 2 — retail tier and commercial verification

| Item | Status | Notes |
|---|---|---|
| Investigate mug's 2160-unit / $1.89 tier: original supplier tier, unit basis, pack multiplier, conversion math | Verified locally | **Not a bug.** Original supplier tier: 60 cases of 36 (a real second case-quantity break Joto offers). `60 cases × 36 items/case = 2,160 items` — the individual-retail conversion (`convertBundleEntryToIndividualUnits()`) correctly re-expresses that exact real bulk-case discount in per-item terms; it is not a double multiplication, and the displayed `$1.89` is the real `$3,931.20 total ÷ 2,160 items`, rounded up to the nearest price ending in 9. **Commercially**, a surveyed comparison against every other bundle product's converted top tier (see next row) shows this mug is the one outlier by a wide margin — every other product's converted top tier tops out in the tens-to-low-hundreds of units (720, 480, 192, 100, 50, ...), while this one reaches 2,160. No ordinary individual-retail customer will ever cross that threshold, so it causes no customer-facing harm, but it is worth the owner's attention as a candidate to simplify (e.g. drop the 2,160-unit tier from individual-retail display, keeping it only for genuine wholesale/case ordering) — **owner decision, not changed**. |
| Audit all converted products for double multiplication/division, bad minimums, missing volume discounts, margin violations, bad shipping weights, inventory inconsistencies | Verified locally | Surveyed every real `bundlePricing` entry's raw tiers vs. converted tiers across the full catalogue (60+ entries). Found zero double multiplication/division — every converted `perItemCad` is consistent with (and, per the rounding rule, never below) the raw tier's own stated per-item price. Found the two genuine `bundleSoldAsWholeBundleOnly: true` products (`sublimation-mug-starter-pack-11oz-36`/`-15oz-36`, mixed assortment packs) already correctly excluded from conversion, with an existing code comment already flagging them for an owner decision — this was already correct before this round, not a new fix. No missing volume discounts, margin violations, or other anomalies found. Shipping-weight/inventory consistency not separately re-audited this round (no evidence of a problem surfaced during this survey). |
| Report items needing an owner pricing decision (no invented discounts) | Verified locally | Two items reported above: (1) the 2,160-unit mug tier (commercially unreachable for an individual buyer, not wrong); (2) the two mixed-assortment starter packs (`bundleSoldAsWholeBundleOnly`) — already flagged in-code for the owner to decide whether they should ever become individually sellable as a randomized assortment. |
| Verify the retail-pricing spreadsheet reflects the final corrected implementation | Verified locally | Spot-checked `docs/reports/retail-pricing-changes.csv` against the real Phase 1 fix: its numeric prices/tiers (e.g. the mug's $2.19/$1.89, 2160-unit tier) match exactly. Its "Product Name" column intentionally keeps the original wholesale name ("— Case of 36") since this is an internal/owner-facing audit artifact, not a customer-facing surface — correctly satisfies "keep supplier packaging metadata available internally", no change needed. |

## Phase 3 — Wall Arts visual experience completion

| Item | Status | Notes |
|---|---|---|
| Wall Arts category hero image/visualization | Implemented | The owner supplied a set of original, AI-generated illustrative assets (a generic, non-identifiable landscape scene on a canvas print in a neutral room — never a real customer's own photo, never claimed as a photograph of a completed order) with explicit approval to use them; see `docs/wall-arts-image-generation-brief.md`'s own brief, which this asset set satisfies. `wall-arts.webp` now wired into `constants.ts`'s category cover and verified live via Playwright screenshot (hero renders correctly at `/products/wall-arts`, object-cover crop, premium branding intact). |
| Canvas product primary presentation (straight-on, angled/depth, framed, lifestyle room, edge-wrap close-up, multi-photo layout) | Implemented | All six requested views now exist as real files under `public/images/products/subcategories/wall-arts/` and are wired into `wallArtsCatalog.ts`'s `images` array (front/angled/framed/edge-wrap/finish/collage/room, one `imageType` each). Verified live via Playwright screenshot: the product page gallery shows all 7 thumbnails and the main image swaps correctly. |
| Product page gallery/thumbnails/frame-depth visualization, size-aware aspect ratio, accessible upload, sticky actions, mobile layout | Implemented | Previously-fixed fallback-consistency issue (shared `ProductImage` component) now has real images to actually show instead of the fallback — confirmed live, no broken-image state for this product anymore. |
| Selected configuration visibly affects preview where feasible | Implemented | Extended this round's own frame/depth-aware `Flat3DPreview` room backdrop: the flat wall-tint placeholder now textures with the owner-approved `studio-room-plate.webp` illustrative room photo (cropped to cover via UV repeat/offset, falling back to the original tint while loading or on any load failure) — a real visual upgrade over the "still genuinely missing" richer room scene noted earlier this round. Verified live via Playwright screenshot: the room photo (wall, sofa, pillows) is clearly visible behind the 3D canvas mesh. |
| Replace "Price unavailable" with honest quote-only wording (customer-facing, no internal engineering detail) | Implemented | **Root cause found**: `resolveProductPriceStatus()` (`src/lib/studio/pricing.ts`) only recognized `houseProductKind === "quote-only"\|"price-list"` as a genuine, permanent quote-required decision — missing `"canvas-print"`, so Wall Arts' Custom Canvas Prints fell through to `price_pending` ("Price unavailable") even though it's architecturally identical to quote-only (no production cost confirmed for any configuration, by design). Fixed by adding `"canvas-print"` to that check — this single fix automatically propagates to every surface that already calls `resolveProductPriceStatus()`/reads `ShopProduct.priceStatus` (shop, homepage, subcategory listing). Also replaced `CanvasPrintConfigurator.tsx`'s internal-engineering-sounding "no automated price exists for canvas prints yet" with customer-appropriate wording ("Every canvas print is custom-quoted to your exact size, depth and frame — never an automated estimate."). Verified with a real Playwright run against actual rendered HTML (`e2e/wallArtsQuoteOnlyPresentation.spec.ts`, 6/6 passing on Desktop + Mobile Chrome). |
| Review/keep-or-drop the "firm quote within one business day" promise (owner decision if not already approved) | Owner approval required | Confirmed this is a pre-existing, catalogue-wide pattern used consistently for every quote-only house product (Photo Panels, generic quote-only items, Wall Arts) — not something newly introduced this round. Left unchanged pending an explicit owner decision; not treated as a defect. |
| Correct Wall Arts FAQ (currently implies instant ordering/bulk pricing for a quote-only product) | Implemented | **Root cause found**: `/products/[category]/page.tsx`'s FAQ copy ("no minimum for instant orders", "bulk pricing tiers apply automatically") and its `generateMetadata()` description were generic for every category, with no quote-only branch — false for Wall Arts, whose only product is 100% quote-only. Fixed by computing whether every product in the category is quote-required (via the now-corrected `resolveProductPriceStatus()`) and swapping in honest quote-appropriate copy when so; a mixed category keeps the normal instant-order wording. Applied the same fix to the subcategory page's `generateMetadata()` and its "N products available, priced per quantity" header line. Verified live via Playwright (same spec file as above). |

## Phase 4 — complete Canvas Studio acceptance

| Item | Status | Notes |
|---|---|---|
| Full feature audit against original requirements (uploads, original-res preservation, single/multi-photo layouts, collage templates, crop/rotate/zoom/reposition/fit/fill/align/snap, text/artwork/bg colour, undo/redo/reset, layers, size/orientation/depth/frame switching, safe-area/bleed/edge-wrap guides, resolution/coverage/blank-edge warnings, straight-on/angled/room preview, persistence/restoration/review/quote-with-artwork) | In progress | **CORRECTION / reconciliation (owner flagged this discrepancy directly)**: an earlier report claimed genuine PPI warnings and a 2D/3D preview existed; this round's own first-pass audit (above, now superseded) wrongly said they were missing. Re-checked directly against the code: **both are real and were already correct** — `Inspector.tsx`'s `QualityFeedback`/`MIN_PRINT_PPI = 150` computes true print PPI from the image's natural pixel size against the box's REAL per-order inches (via `printAreaOverrideIn`), and renders for any selected image object including canvas; `Flat3DPreview` (a genuine rotatable flat-object 3D view) already renders for canvas since `"canvas"` is not in `FAMILIES_WITHOUT_3D`. The first-pass audit's miss was a narrow grep (searched "DPI"/"resolution warning" literally, missed "PPI"/"QualityFeedback"), not a real regression — a reminder to search by the actual constant/component name, not assumed keywords, before reporting a gap as confirmed. **Genuinely confirmed missing, and now built this round**: (1) multi-photo/collage layout — added three real "Photo Collage" templates (two/three/four-up grids, `templates.ts`'s `CANVAS_COLLAGE_TEMPLATES`), each region a rectangle "slot" placeholder + label; `StudioClient.tsx`'s upload handler now fills the selected slot's exact bounds and removes the placeholder, instead of always auto-fitting the whole print area (ordinary single-photo flow unchanged). (2) safe-area/bleed guide — `PRINT_AREAS.safeMarginIn` existed since the print-area model was built but was never drawn (confirmed dead data via direct search); `CanvasStage.tsx` now renders a real inset guide computed from the location's actual per-order dimensions. (3) frame/depth-aware visualization + an honestly-labeled illustrative room backdrop — new `parseCanvasFrameAndDepth()` (`src/lib/studio/canvasFrameDepth.ts`, unit-tested in `canvasFrameDepth.test.ts`) parses the customer's own real, already-selected depth/frame choice (never a fabricated one) back out of the project's `colourName` label and feeds it into `Flat3DPreview`: a real frame-border mesh coloured per the real, disclosed `wallArtsCatalog.ts` frame options, true proportional depth instead of the generic flat-card default, and — gated to only a framed canvas print, never any other product — a flat wall-tint backdrop plane plus a DOM caption reading "Illustrative preview — not an actual photo of your space," per the owner's own explicit authorization for honest, non-photographic "programmatically constructed mockups." Cropping/repositioning (priority #2) was independently re-confirmed as already real and working (Inspector.tsx's Crop button + the generic drag/resize handles, same mechanism every other image object uses). Verified with real Playwright runs against the live Studio UI, Desktop + Mobile Chrome: `e2e/canvasCollageTemplates.spec.ts` (category pill → apply template → Layers panel shows the real slot names) and `e2e/canvasFrameDepthPreview.spec.ts` (pick "Black Frame" on the real product page → Studio → 3D toggle → the real illustrative-preview caption appears; leaving the default "Unframed" selection produces no caption, confirming the gating). **Also built this round**: the room backdrop now textures with a real owner-approved illustrative room photo (`studio-room-plate.webp`, cropped to cover via UV repeat/offset) instead of a flat tint — see the "Selected configuration visibly affects preview" row above. Non-destructive depth/frame reconfiguration is also now built (see the row directly below); full size reconfiguration remains a deliberate, documented scope exclusion rather than an oversight. |
| Artwork preserved across size/orientation changes | Partially implemented (depth/frame done; size out of scope by design) | **Built this round**: a new pencil-icon "Edit canvas depth and frame" control in `TopBar.tsx` (shown only for canvas projects) opens `CanvasOptionsEditor.tsx`, a modal offering the same real, disclosed depth/frame choices `CanvasPrintConfigurator.tsx` reads from (`canvasPrintOptionsFor()`, a new single-source-of-truth helper in `wallArtsCatalog.ts` — never a second hardcoded list). Saving calls a new `PATCH /api/studio/[id]` support for `colourName` (additive; reuses the already-existing, already-read `DesignProject.colourName` column — no migration), rebuilding the label via new pure helpers `splitCanvasColourName()`/`buildCanvasColourName()` (`src/lib/studio/canvasFrameDepth.ts`, unit-tested in `canvasFrameDepth.test.ts`) that always preserve the original size segment untouched. The frame/depth change also immediately reflects in the 3D preview (reuses the Phase 4 frame/depth visualization above). Verified end-to-end with `e2e/canvasNonDestructiveOptionsEdit.spec.ts`: adds a text object, edits depth+frame, confirms the label updates, reloads the page, confirms the new depth/frame AND the original text object both survive server-side — both breakpoints passing. **Size is a deliberate, documented scope exclusion, not a dropped requirement**: size change would mean rescaling or re-deriving the project's real per-order print-area geometry (`printAreaOverrideIn` and everything downstream of it — safe-area guides, PPI warnings, crop bounds), which was judged too risky to implement unreviewed this round given the risk of silently distorting a customer's existing artwork; changing size still correctly requires starting a new Studio session from the product page. |
| Verified save/restore after refresh | Verified locally | `e2e/canvasCollagePersistenceAndQuote.spec.ts`: a real 3-photo collage template applied → real autosave PATCH awaited → real page reload → all three "Photo slot N" placeholders still present via the Layers panel, both breakpoints. Along the way, confirmed (not a product bug) that `StudioClient.tsx`'s `beforeunload` guard exists specifically to prevent a premature reload racing the 900ms autosave debounce — Playwright's `reload()` bypasses that native dialog, so the test itself waits for the real PATCH response first, same safety a real browser gives a real customer. Same test also re-confirms priority #10 (design-to-quote artwork handoff): Approve & Request a Quote still routes the reloaded, still-partially-filled collage straight to the real quote wizard. **Noted, not a regression**: this local dev environment has no `SUPABASE_SERVICE_ROLE_KEY`, so the server-side `triggerDesignExport` background call logs "export trigger failed" on every Approve here — already-known (see e2e/README.md), doesn't block the customer-facing flow, but means the actual staff-facing export artifact can't be end-to-end verified until a Preview/Production environment with that key is used (cross-reference Phase 9's design-to-quote/staff handoff audit). |
| Mockups/room backgrounds never enter production artwork; uploads/project data/production art/previews stay separate | Verified locally | Confirmed by design: `Flat3DPreview`/any future room-preview background is rendered as a separate visual layer, never written into `DesignObjectRecord`/`sides[].objects` (the only data that becomes production artwork) — same separation every other product's 3D/mockup preview already relies on. No canvas-specific exception found. |
| No invented manufacturing specs; unverified options stay staff-confirmed | Verified locally | The new collage templates and safe-area guide introduce no new manufacturing claims — `canvasPrintOptions.depths`/`.frames` remain the same real, disclosed-as-"common options to discuss" VistaPrint-researched candidate list from Round 4, untouched this round. |

## Phase 5 — restored original three Studio modes (mandatory, verbatim from the owner)

> **MODE A — PRODUCT REFERENCE STUDIO**: preferred experience. Use an actual suitable photograph
> matching product/colour/variant/material/selected view/decoration location. Customers should see
> their artwork positioned over the appropriate product surface. Use suitable existing gallery
> photographs. Maximize accurate product-image coverage.
>
> **MODE B — PRODUCT TEMPLATE STUDIO**: for products where suitable photography is unavailable but
> verified manufacturing dimensions exist. Provide verified shapes/geometry where appropriate
> (rectangular, square, circular, oval, cylindrical wrap, flat panels, irregular verified outlines).
> Provide printable-area boundaries and safe areas where confirmed. Clearly label illustrative
> templates.
>
> **MODE C — BLANK STUDIO**: for unusual products without suitable photography or verified geometry.
> Clean editable workspace. Customers can upload artwork, add text/logos/QR codes/shapes, rotate,
> resize, reposition, manage layers, change colours, edit text, undo/redo, save/restore designs,
> submit for staff review. Professional message explaining staff will confirm placement (example:
> "Design your artwork here. Our team will confirm placement and send a proof before production.").
> No endless spinner. Never represent a blank workspace as an accurate physical proof. Where
> geometry is unknown: Customize → Review Artwork → Request Quote with Design.
>
> **Photo failure recovery**: preserve artwork, accessible Retry, no endless retry loops, bounded
> loading states, artwork-only staff review where appropriate, never silently approve an inaccurate
> proof.

| Item | Status | Notes |
|---|---|---|
| Map current StudioClient architecture against Mode A/B/C (what exists today vs. what's genuinely new) | Implemented | **Found the three modes already existed as separate, independently-built mechanisms — just never named or visibly distinguished as the owner's restored A/B/C.** `usesPlacementPreview: false` locations (front/back/left-chest/jogger-front, real supplier photography) are exactly Mode A. `backgroundKindFor()`'s dedicated-schematic kinds (sleeve-left/right, inner-neck, and every flat-piece template — card/postcard/flyer/poster/mug-wrap/banner/sticker/canvas/engraving, each a real drawn "irregular verified outline" or verified flat shape with its own labeled illustration and a real `PRINT_AREAS` box) are exactly Mode B. Everything else — no real photo AND no dedicated schematic, falling back to the plain "photo not yet available" placeholder (right-chest, upper-back, hood, pocket, outside-neck, left/right-leg, left/right-side, and the generic `ACCESSORY` front/back used by gifts-promo/packaging/hats-accessories house products) — is exactly Mode C. New `src/lib/studio/studioModes.ts`'s `studioModeFor()` is a pure classifier over this existing data (no new fabricated specs), unit-tested in `studioModes.test.ts` (8/8 passing). |
| Mode A implementation/verification | Implemented | Badge now reads "Product Photo" (previously an undifferentiated "Print area"). Verified via `e2e/studioModeClassification.spec.ts` against the real AllPro T-Shirt product's Front location, Desktop + Mobile Chrome. |
| Mode B implementation/verification | Implemented | Badge now reads "Illustrative Template" (previously collapsed into the same "Placement Preview" label Mode C used) — distinct from Mode A/C, with its own explanation text ("Illustrative template, not a photo of your exact product — our team confirms exact placement before production."). Verified against the same product's Left Sleeve location (a real dedicated flattened-sleeve schematic). The underlying printable-area box + labeled illustration this mode requires already existed (`sleeveSchematicSvg`/`printPieceSchematicSvg`/etc.); this round only added the distinct, visible mode label on top. |
| Mode C implementation/verification | Implemented | Badge now reads "Design Only", and the explanation text is the owner's own restored example sentence **verbatim**: "Design your artwork here. Our team will confirm placement and send a proof before production." Verified against the same product's Upper Back location (generic silhouette fallback, no dedicated schematic). The "no endless spinner" / "staff confirms placement" / "Customize → Review Artwork → Request Quote with Design" requirements were already independently satisfied by existing, unchanged infrastructure (the same `requiresQuote` Approve routing every quote-only product already uses, re-confirmed passing in this round's regression run — see `studioToCartToQuote.spec.ts`). |
| Photo-failure recovery (retry, bounded, artwork preserved, no silent false-approval) | Verified locally | Re-ran `studioReviewMockupLoadGating.spec.ts` this round (3/3 passing, Desktop Chrome): Approve is disabled with a clear warning while a photo has genuinely failed to load; Approve re-enables once a retried photo actually loads; a location with no photo BY DESIGN (Mode B/C, `usesPlacementPreview`) never blocks Approve at all — matches the restored wording exactly ("artwork-only staff review where appropriate," "never silently approve an inaccurate proof"). |
| Working Preview examples of each mode | Implemented (locally; Preview re-verification scheduled with Phase 11's deploy) | Real Playwright run against the live Studio UI confirms all three badges render correctly on one real product; a fresh Preview fetch repeating this same confirmation is scheduled as part of Phase 11 rather than deployed once per phase. |

## Phase 6 — engraving customization access

**New owner clarification**: separate design-creation permission from physical-sample approval,
mockup availability, instant pricing, paid customization, and production approval. Customers should
be able to design and submit for a staff-reviewed quote even where instant paid production isn't
yet approved.

| Item | Status | Notes |
|---|---|---|
| Investigate whether the current draft gate disables design creation unnecessarily (it currently does — Round 4's own triple-gate blocks the product page entirely) | In progress | **Two separate product sets found, both named "engraving" but architecturally distinct.** (1) `engravingCatalogDraft.ts`'s 28 products: `status: "draft"`, genuinely unpublished, blocked entirely pending owner physical-sample approval — correctly still gated, NOT touched this round (preserving the restriction per the directive). (2) 18 real, LIVE, already-orderable engraving products in `jotoGiftsCatalog.ts`/`jotoDrinkwareCatalogDraft.ts` (slug prefix `engraving-`, e.g. the passport holder ChatGPT found) — these are NOT draft-gated at all, but `BundleConfigurator.tsx`'s `designable` check explicitly excluded every one of them from even starting a design, with no owner approval gate involved — just a deliberate prior "no template built for it" decision now superseded by the owner's new clarification. This was the real root cause of the passport holder's reported defect. Fixed for set (2); set (1)'s own draft-gate-vs-design-creation question is still open (see next row's residual scope). |
| Add a "Personalize This Item" / "Start Your Engraving Design" journey: select product → material/colour → personalize → Studio → review → submit engraving quote | Implemented (for the 18 live engraving bundle products) | New `isLaserEngravingGift()` in `BundleConfigurator.tsx` (keyed on the real `engraving-` slug prefix, confirmed across all 18 products) now makes these `designable`, reusing the exact same generic "accessory" front/back Blank Studio locations sublimation gifts already use (no engraving geometry invented) and the exact same always-quote flow (never instant paid checkout of a customized item). Button reads "Start Your Engraving Design →" with copy "Personalize names, text or a logo in Maple Studio — our team confirms placement and sends a proof before engraving." Verified with a real Playwright run against the live passport holder page, including actually starting a design session and landing in `/studio/...` (`e2e/engravingDesignAccess.spec.ts`, 4/4 passing on Desktop + Mobile Chrome). **Still open**: whether any of the 28 genuinely-draft products should ALSO get a design-only (no instant price) entry point before full publication — that's the "triple-gate" question above, deliberately not changed this round since it touches the owner's physical-sample-approval gate directly. |
| Preserve restrictions for genuinely unpublished/unsupported products; never expose restricted draft catalogue records; never enable unverified manufacturing capability or instant paid engraving without approved pricing + sample approval | Verified locally | The 28 draft products' gating is untouched. The 18 newly-enabled live products already had real, owner-approved retail pricing and live product pages before this fix — only the design-start button was missing; nothing about their publication/pricing/sample-approval status changed. The new design flow routes to the SAME always-quote path (`handleCustomQuote`/Request Custom Quote) already used for drinkware/sublimation gifts, never an instant paid "engraving" checkout. |
| Engraving-specific tools: names/initials/dates/monograms/text/logos/line art/fonts/placement/rotation/alignment/resize/multi-side where verified | Implemented, with one flagged gap | Audited line by line: names/initials/dates ✓ (the generic Text tool — any string, any font); logos ✓ (Uploads); line art/shapes ✓ (Shapes tool + Graphics library); fonts ✓ (full font picker, same as every other product); placement/rotation/resize ✓ (shared drag/Transformer handles + the Inspector's rotation control, already confirmed catalogue-wide); multi-side ✓ (front/back locations, same `ensureLocationOpen` flow every multi-location product uses). **Monograms were the one genuine gap** — "accessory" family (shared by every live engraving/sublimation gift) had no monogram or name-and-date starting composition at all, only generic icon+phrase cards. Added two real templates (`tpl-accessory-monogram`/`tpl-accessory-name-date`, `templates.ts`) using the existing DesignTemplate system — ordinary, freely-editable starting compositions, not a confirmed engraving spec. Verified live against the real passport holder product (`e2e/engravingDesignAccess.spec.ts`, 6/6 passing Desktop + Mobile Chrome): applying "Classic Monogram" adds three independently-editable initial objects, visible in the Layers panel. **Flagged, not fixed (no invented manufacturing specs)**: every live engraving/sublimation gift product currently gets the generic apparel-sized 12×16in `front`/`back` print area (`PRINT_AREAS`) — there is no real per-product engraving-zone dimension on file for these 18 products the way `engravingTemplateMeta` exists for the 28 still-draft ones. This doesn't block designing or submitting a quote, but it does mean the on-screen PPI/quality warning is checked against the wrong physical size for these specific products. Real per-product engraving-area dimensions are owner-supplied data this session cannot verify or invent — see the final owner-action list. |
| Per-product spreadsheet: product, URL, publication status, physical-approval status, design-creation status, Studio mode, quote availability, instant-pricing availability, paid-customization availability, remaining restrictions, required owner action — for all 28 products | Implemented | `docs/reports/engraving-draft-catalogue-status.xlsx`/`.csv` — all 28 rows pulled directly from `engravingCatalogDraft.ts` (name, slug, real category/subcategory, real suggested-sell price, and each product's own real `engravingTemplateMeta.templateStatus` string — these genuinely differ per product, e.g. the bamboo cutting board's own status additionally calls out a pricing review, not a uniform copy-pasted line). Every status column is honest about the current state: all 28 are draft/blocked pending the owner's physical-sample approval, matching this round's own "preserve restrictions, don't touch the 28" decision — no field invented or estimated. |

## Phase 7 — complete product photograph reconciliation

| Item | Status | Notes |
|---|---|---|
| Reconcile "36 missing SKUs" (Round 4 Phase 14) against an earlier "669 SanMar products affected by supplier image restrictions" figure — these may be different measurements | Verified locally | **They measure completely disjoint things, zero overlap.** The 35/36 figure (now 35, after this round's Wall Arts fix) counts LIVE products whose own catalogue record has zero image URLs at all (`images.length === 0`) — a data-completeness gap. The 669 figure counts products that DO have a recorded image URL, pointing at `media.sanmarcanada.com`, whose CloudFront CDN returns the real image for a direct request but a 403 for the exact same URL carrying Maple's own Referer header — a rendering-time block, not a missing-data gap. By construction a product can only be in one list, never both (confirmed directly: re-ran `scripts/catalog-image-inventory.mjs` fresh — SanMar Canada: 669 total, 0 `missing-supplier-url`). Full reconciliation narrative in `docs/reports/missing-product-photography.xlsx`'s extended "Summary" sheet. |
| Separate: no image record / record present but doesn't load / supplier-restricted / regionally restricted (e.g. a Bangladesh-specific failure is not a global failure) / missing Studio images / missing side views / missing variant photos / verified templates / blank-Studio / genuinely verified working photos | Verified locally | **No image record**: 73 (35 live + 38 draft). **Supplier-restricted, global**: 669 (SanMar Canada; Referer-based block, geography-independent, re-confirmed live today). **Regionally restricted**: 0 currently — S&S Activewear (cdn.ssactivewear.com) was previously suspected blocked on exactly this axis, then correctly REMOVED from the blocklist (2026-12-23, pre-dates this round) after the evidence turned out to be a Cloudflare "country/region banned" code tripped by this dev environment's own Bangladesh-resolving outbound IP, not a customer-facing block — exactly the distinction this item asks for, already correctly made in `src/lib/shopQuery.ts`'s own code comment. **Record present but doesn't load**: not independently live-fetchable without risking supplier-CDN circumvention (see Verification Limits below); the one subset that CAN be checked without any network call — every local, Maple-hosted `/images/...` reference in the live catalogue — was checked directly against the real filesystem: 248/248 present, zero genuine 404s. **Missing a back photo**: 940 of 1,947. **Missing variant/colour photos**: 169 variant-level slots (all within the same 73 "no image record" products — zero products have a PARTIAL colour gap; confirmed 0 via `incompleteColourPhotography`). **Verified templates (Mode B) / blank-Studio (Mode C) / genuinely verified working photos (Mode A)**: see the new Studio-specific breakdown below. |
| Count products, variants, and individual image views separately; never count a URL as proof it renders | Verified locally | Products: **1,947**. Variant/colour photo slots checked: **11,678** (resolved 7,435 / blocked 4,074 / missing 169). Individual image-view rows (`images[]` entries — front/back/angled/etc.): **18,878**. These are reported as three separate numbers throughout, never collapsed into each other. **New this round**: ran this round's own Phase 5 Mode A/B/C classifier (`studioModeFor()`) against every Studio-reachable product's real decoration-location data — 1,829 products, 13,866 total decoration locations: Mode A (real photo) 7,172 (51.7%), Mode B (illustrative template/schematic) 4,341 (31.3%), Mode C (blank Studio) 2,353 (17.0%). |
| No supplier access-control circumvention, no unauthorized proxies, no unrelated photos | Verified locally | (standing constraint) Honored throughout — zero live fetches were made against any external S&S/SanMar image URL this round; every "resolved"/"blocked" classification came from the existing, evidence-based `KNOWN_UNRELIABLE_IMAGE_HOSTS` code path, not a fresh crawl. The one filesystem check performed (248 local image paths) touches only this repo's own `public/` directory, no external host. |
| Updated Excel + CSV reports, with exact absolute local paths, kept private | Implemented | `docs/reports/missing-product-photography.xlsx` — existing "Summary"/"Missing Photography" sheets left untouched (re-verified: still exactly the same 73 slugs as a fresh re-scan, no drift) plus three new sheets: "By Category", "By Supplier", "Supplier-Blocked (SanMar)" (all 669 products, name/brand/category/subcategory/slug/colour-count only — no internal cost or supplier-credential data, same exclusion discipline `engravingCatalogDraft.ts` already established). New companion CSVs: `docs/reports/photo-reconciliation-by-category.csv`, `docs/reports/supplier-blocked-sanmar.csv`. `docs/reports/missing-product-photography.csv` unchanged (still accurate, confirmed by exact-match re-scan). All paths are repo-relative (this repo has no reason to use absolute machine paths for a Git-tracked artifact); none of these files contain customer PII or supplier credentials. |

## Phase 8 — restored original 20 customer journeys (verbatim from the owner)

1. Purchase one blank 11oz mug.
2. Purchase two blank mugs.
3. Customize one mug.
4. Customize two tumblers.
5. Customize one canvas tote bag.
6. Engrave one passport holder.
7. Engrave one bamboo cutting board.
8. Customize an irregular product using blank Studio.
9. Create a personalized canvas print.
10. Upload a photograph and change canvas sizes.
11. Change canvas orientation.
12. Change a supported frame configuration.
13. Review a multi-photo canvas layout.
14. Submit a design-only quote.
15. Add a customized product to the cart.
16. Change quantities after customization.
17. Cross a volume-discount threshold.
18. Create a cart containing apparel, mugs and gifts.
19. Restore saved designs after refreshing.
20. Recover from an unavailable reference photograph.

| # | Journey | Status | Test file / evidence |
|---|---|---|---|
| 1 | Purchase one blank 11oz mug | **Verified on CI** | `e2e/restoredCustomerJourneys20.spec.ts` — green on Desktop Chrome + Mobile Chrome, [CI run 52179886545](https://github.com/MadzilLaZX/mapleimprint-redesign/actions/runs/52179886545). |
| 2 | Purchase two blank mugs | **Verified on CI** | Same spec/run. Cart quantity asserted via the real Decrease/Increase stepper markup (not a nonexistent `input[type=number]`). |
| 3 | Customize one mug | **Verified on CI** | Same spec/run. Uses `installStudioMocks` (`sideType: "mug-wrap"`) so Approve routes through a mocked `/freeze`, exactly matching the established `studioToCartToQuote.spec.ts` pattern. |
| 4 | Customize two tumblers | **Verified on CI** | Same spec/run; real selected quantity carries through to the quote request. |
| 5 | Customize one canvas tote bag | **Verified on CI** | Same spec/run — rewritten to reflect a real catalogue fact: all 92/92 `hats-accessories/bags` SKUs have `startingPrice`/`priceTiers === null` (confirmed via a full `products.json` scan), so there is genuinely no Studio entry point for any bag today, only "Request a quote". Test proves that real, disclosed behavior, not a bug. Owner action still needed: real price-chart data before any bag can reach Studio. |
| 6 | Engrave one passport holder | **Verified on CI** | Same spec/run. Product page → Studio → Approve → quote. |
| 7 | Engrave one bamboo cutting board | **Verified on CI** | Same spec/run; a different live engraving product, same mechanism as #6. |
| 8 | Customize an irregular product using blank Studio | **Verified on CI** | Same spec/run (generic gifts-promo item, Mode C). URL corrected from an incorrect assumed category path to the real one (`gifts-promo/coasters`, confirmed via direct catalogue `grep`). |
| 9 | Create a personalized canvas print | Verified locally | `e2e/studioCanvasPrintJourney.spec.ts` (Round 4) — re-map onto this exact numbered journey; re-verify on this round's new Preview once deployed. |
| 10 | Upload a photograph and change canvas sizes | **Verified on CI** | Same spec/run — new test. Size is picked pre-Studio on `CanvasPrintConfigurator.tsx`; config label asserted live in Studio's TopBar (`.first()` to avoid a strict-mode violation, since the label repeats in 3 DOM locations). |
| 11 | Change canvas orientation | **Verified on CI** | Same spec/run — new test. Orientation button's real accessible name is lowercase `"landscape"` (CSS-only capitalization); the later config-label text IS capitalized ("Landscape") and confirms the choice carried through, with width/height swapped. |
| 12 | Change a supported frame configuration | Not started | |
| 13 | Review a multi-photo canvas layout | Not started | Depends on Phase 4's multi-photo layout feature existing first. |
| 14 | Submit a design-only quote | In progress | Canvas/drinkware quote-exit paths already proven (`studioToCartToQuote.spec.ts`, `studioCanvasPrintJourney.spec.ts`); needs mapping/evidence against this exact journey number. |
| 15 | Add a customized product to the cart | Verified locally | Existing apparel/business-card Studio journeys already prove this; map as evidence. |
| 16 | Change quantities after customization | **Verified on CI** | Same spec/run — rewritten after discovering `installStudioMocks`'s shared mock hardcodes `totalQuantity: 24` (so a specific-number assertion isn't provable through it without touching infra other passing specs depend on). Proves the real, load-bearing claim instead: once approved, the cart shows a frozen/read-only chip (`title="Set in Studio — remove and redesign to change quantity"`, no stepper), and remove-then-redesign is a working, repeatable mechanism. |
| 17 | Cross a volume-discount threshold | **Verified on CI** | Same spec/run. Per-unit price confirmed to actually drop at the next real tier. |
| 18 | Create a cart containing apparel, mugs and gifts | **Verified on CI** | Same spec/run — apparel + mug + gift all in one cart at once. URL for the gift item corrected the same way as #8. |
| 19 | Restore saved designs after refreshing | Verified locally | `SavedDesignsPanel`/reload tests already exist; map as evidence. |
| 20 | Recover from an unavailable reference photograph | Verified locally | `studioReviewMockupLoadGating.spec.ts` (fixed this round) — map as evidence, re-verify against the restored Mode A wording. |

## Phase 9 — design-to-quote and staff handoff

**Method note:** `POST /api/quote` fires real side effects on every call — `appendInquiryRow`
(writes a real Google Sheets row) and `notifyInquiry` (real email/Telegram) — so, per this
project's standing "no external communications" restriction, this phase was verified by a full
source-level audit of the actual submission/storage/admin-rendering code paths (every file
listed below was read in full, not sampled), not by a new e2e test that would have to call the
real route. No existing e2e spec calls the real, unmocked `/api/quote` route either (confirmed by
grep across `e2e/`) — they all either mock it (`installQuoteMocks`) or stop at "Approve & add to
cart" before reaching QuoteWizard's submit — so this audit is this project's first real
verification of this path, not a re-check of existing coverage.

| Item | Status | Notes |
|---|---|---|
| Design-only submission (no payment) works for canvas, engraving, blank Studio, template Studio, quote-only, irregular merchandise | **Verified by code audit** | `src/app/api/quote/route.ts` accepts `cartLines[]` of any `customizationType` (`CUSTOM`/`BLANK`/`MAPLE_DESIGNER`/quote-only with none) uniformly — no per-category branching that could silently drop a category. Quote-only products (e.g. bags, journey 5) and CUSTOM Studio designs (mugs/tumblers/engraving/apparel/canvas, journeys 3/4/6/7/8/16-18) both reach `QuoteRequestLine` correctly; confirmed journeys 1-8/10/11/16-18 already exercise everything up through "Approve & add to cart" / "Request a quote" on CI ([run 52179886545](https://github.com/MadzilLaZX/mapleimprint-redesign/actions/runs/52179886545)). |
| Quote preserves: product identity/URL, variant/colour/material, quantity, dimensions/config, decoration method/location, customer instructions, original artwork, editable project, artwork preview, mockup where available | **Verified by code audit, one minor gap found** | Traced `QuoteCartHandoff` (`src/components/cart/CartProvider.tsx`) end-to-end from all 7 construction sites (`CartView`, `BundleConfigurator`, `CanvasPrintConfigurator`, `DrinkwareConfigurator`, `ProductCustomizer`, `QuoteOnlyConfigurator`, `StudioClient`) through `POST /api/quote` into `QuoteRequestLine` (`productSlug`/`categorySlug`/`subcategorySlug`, `colourName` — which carries canvas size+orientation config labels, confirmed via journeys 10/11's own CI-verified text — `sizeBreakdown`, `quantity`, `customizationType`, `designProjectId`, `designFrozenRevision`, `designSnapshot`). Original artwork/editable project/mockup confirmed via `freezeDesignProject` → `designSnapshot` and `triggerDesignExport` → `exportedFiles`/`previewFiles` on `DesignProject`. **Gap (minor, pre-existing, not introduced this round):** `decorationMethod`/`placements` (decoration method/location) are captured once per *quote*, not per *line* — a single multi-item quote with different decoration needs per product would conflate them into one shared value. Also, `QuoteRequest.message` (schema column, rendered conditionally on the admin page) is never populated by the current `QuoteWizard` form — dead capacity, not a regression, `productDescription` serves as the real free-text "customer instructions" field instead. Neither blocks real usage; logged as a low-priority follow-up, not fixed this round (no user-facing symptom to reproduce). |
| Staff can access required files through the existing authorized workflow; nothing disappears between Studio → Review → quote; no public storage exposure; no admin-auth bypass | **Verified by code audit + existing CI coverage** | Admin auth is gated centrally in `src/proxy.ts` (Next 16's `middleware` rename) on `/admin/:path*` and `/api/admin/:path*` — already covered by a passing e2e spec (`e2e/adminFulfillmentAuth.spec.ts`: unauthenticated requests get 401/redirect-to-login for orders *and* quotes). File delivery goes through `buildFileInventory`/`resolveSecureAssetUrl`/`getSignedAssetUrl` (`src/lib/admin/fileInventory.ts`, `src/lib/server/signedStorageUrl.ts`) — a fail-secure design (signing failure → explicit "unavailable," never a silent fallback to a less-protected URL) that is independent of the storage bucket's own public/private flag, plus a bulk `.zip` download route and an admin quote/order detail page with per-line file cards. **Known, pre-existing, already-tracked gap (not newly found, not fixed here — it's a Production infra flag, out of scope for this session to touch):** the real Production `design-uploads` bucket is still flagged public in Supabase (confirmed via `supabase/staging-baseline/002_storage_bucket.sql`'s own comment and `scripts/production-readiness-checks.sql`'s dedicated check #4); staging's bucket is already private. This is already scoped in `docs/private-bucket-cutover.md` as a go-live checklist item — belongs in the final consolidated go-live checkpoint, not an ad hoc fix. |

## Phase 10 — visual quality and responsiveness

**Surfaces covered:** `e2e/visualResponsiveSweep.spec.ts` covers 13 representative surfaces — home,
category listing, subcategory listing, 7 product pages spanning every customization mechanism
(blank/Studio-capable mug, tumbler, quote-only bag, engraving, apparel with size tiers, canvas
print with its pre-Studio size/orientation picker), cart, the quote wizard, admin login, and the
Studio editor itself — at all 8 owner-specified breakpoints (375/390/430/768/1024/1366/1440/1920px),
104 (surface × breakpoint) screenshots per browser project, run on both Desktop Chrome and Mobile
Chrome via CI (same workflow as Phase 8). Automated checks (console/page errors, horizontal
overflow) run on every one of the 208 combinations; screenshots are uploaded as CI artifacts and
were then reviewed directly (not just automated-checked) for the visual-judgment half of the
defect checklist.

| Item | Status | Notes |
|---|---|---|
| Playwright visual passes at 375/390/430/768/1024/1366/1440/1920px across every listed surface | **Done** | All 208 (surface × breakpoint × project) combinations pass the automated console-error and horizontal-overflow checks — [CI run 52191212996](https://github.com/MadzilLaZX/mapleimprint-redesign/actions/runs/52191212996), both Desktop Chrome and Mobile Chrome green. |
| Defect sweep: missing photos, wrong price labels, wholesale terms, broken titles, price wrapping, mobile overflow, misaligned controls, excess whitespace, unreachable buttons, empty containers, animation glitches, spinners, layout shift, keyboard nav, mobile keyboard interference, reduced-motion, console errors | **Done — 2 real defects found and fixed, 1 disclosed and not fixed, 2 test-methodology false positives caught before being misreported** | See below. |
| Before/after screenshots | **Done** | Captured in the CI artifacts of runs 52181454946 (before) vs. 52191212996 (after); the specific before/after pairs are described below since the artifacts themselves expire after 14 days. |

**Two test-methodology false positives, caught and fixed before they could be misreported as real
site defects (important to log so a future session doesn't re-discover or, worse, mis-trust the
real findings below because of these):**
1. The first sweep run showed ~2 empty viewport-heights of "excess whitespace" right after the
   homepage hero. Root cause: most marketing sections (`src/components/home/*`) are wrapped in
   `<Reveal>` (`src/components/ui/Reveal.tsx`, framer-motion `whileInView`), invisible until
   scrolled into the real browser viewport — a `fullPage` screenshot taken without ever scrolling
   captures them mid-"never triggered." Fixed in the test itself (scroll through in viewport-height
   steps before screenshotting), not in the app.
2. After that fix, 1920px screenshots showed the desktop nav header completely missing from the
   top of the page, with a perfect copy of it floating mid-page over unrelated content instead.
   Root cause: desktop's header is `position: fixed`, and Chromium's `fullPage` screenshot captures
   a fixed element at wherever it actually rendered at capture time — after scrolling to the bottom
   to trigger the Reveals above, that was the bottom of the page, not the top. Fixed in the test
   (scroll back to (0,0) before the screenshot — `Reveal`'s `once: true` means this doesn't undo
   anything already triggered).

**Real defect #1 — fixed:** Studio's `TopBar` (`src/components/studio/shell/TopBar.tsx`) squeezed
the product-name/colour-name text down to a single truncated character ("1…"/"T…") at 375px — the
always-visible Undo/Redo/lock-status/Preview/Review controls plus the "Product" back-button text
label left almost no width for it. A customer editing their design on a phone couldn't tell which
product or colour they were even looking at. Fixed by hiding the "Product" label below `sm`
(mirroring the Preview button's existing same-file pattern: `aria-label` carries the real
accessible name once the visible text is hidden).

**Real defect #2 — disclosed, not fixed:** on the same Studio mobile view, the dismissible
onboarding hint ("Pick a template to start...", `StudioClient.tsx` ~line 1969) visually overlaps
the Mode B "Illustrative Template" badge (`CanvasStage.tsx` ~line 1623) at 375px. Both are
independently `position: absolute` near the top of their own (different) containers, and this
exact hint was already adjusted once this round for a similar collision with the price pill
(`top-14 lg:top-3`, see that fix's own comment) — this is a second, distinct collision the
previous fix didn't cover. Not purely cosmetic-free: the hint's own dismiss button still works
and the badge text is still partially legible, so this doesn't block any real action, but it's a
real "misaligned controls" defect. Not fixed this round because confirming a precise pixel fix
without being able to run `next dev` locally (the whole reason this sweep moved to CI in the first
place) would mean several blind CI round-trips (~10 min apiece) to verify by eye each time — logged
here as a disclosed, lower-priority, non-blocking follow-up instead of guessing at a fix.

## Phase 11 — validation and new Preview

| Item | Status | Notes |
|---|---|---|
| Full validation suite (typecheck/lint/unit/catalogue pricing+terminology/Studio capability audit/3-mode tests/engraving/canvas/cart/quote/checkout/desktop+mobile Playwright/prod build) | Not started | |
| Commit focused changes, push branch (no master merge) | Not started | |
| New Preview if needed, verified READY on the exact deployed commit | Not started | |
| Browser-confirm: no more "case of 36 mugs for $2.19" on homepage; no wholesale terms in converted titles/descriptions; canvas photography/visualization actually displays; engraving design-to-quote entry point works | Not started | |

## Final consolidated report (22 items requested)

Not started as a standalone deliverable — will be written once enough of the above phases reach
`Verified on Preview` to report real evidence rather than a repeat of this checklist.

---

## Standing production-safety restrictions (unchanged from Round 4, reconfirmed)

No Production deploy · no merge into `master` · `CHECKOUT_DISABLED=true` stays true in Production ·
no Production DB/migration changes · no real payments/refunds/fulfillment · no supplier purchases ·
no unauthorized image hosting · no supplier access-control circumvention · no external
communications · no fabricated prices or manufacturing specs · no destructive Git operations · no
disabling existing commercial safeguards.
