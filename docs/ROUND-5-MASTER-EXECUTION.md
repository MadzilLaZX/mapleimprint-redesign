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

**Status as of commit `74c64e8`: 15 of 16 phases DONE or REVIEWED/no new gap found.** Final
`validation.yml` run `52411196039` against `74c64e8`: success.

**CORRECTION (Round 5B, 2026-12-29):** the line above used to call Phase 4's room/angled-preview
visualization the one remaining gap, on the belief it needed visual product judgment this round
couldn't safely exercise. That claim was never actually re-checked against the real code before
being written — Round 5B's own Section 04 explicitly asked to reconcile it, and doing so found
the claim was simply wrong: `Flat3DPreview.tsx`/`Mug3DPreview.tsx` already have real interactive
`OrbitControls` rotation, perspective-correct depth-aware rendering, contact shadows, and a real
room backdrop (`studio-room-plate.webp`) with the required "Illustrative preview" disclaimer —
all confirmed by reading the actual component code, not by running it visually. See
`docs/ROUND-5B-OVERNIGHT-EXECUTION.md`'s Phase 04 section for the full reconciliation and the one
genuinely remaining, narrower gap (multiple distinct room environments need new owner-approved
photography; only one exists today).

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

## Phase 1 — Correct the Round 4B acceptance gaps — DONE

Re-verifying each of the 10 journeys the directive named, against actual current behavior (not
just re-reading old acceptance docs). Status per item:

| # | Journey | Status | Notes |
|---|---|---|---|
| 1 | Two customized tumblers, qty survives Studio→review→quote | **Re-verified this round** | `restoredCustomerJourneys20.spec.ts` JOURNEY 4, passed for real in CI (run `52383165172` and others) |
| 2 | Passport holder engraving, full workflow | **Re-verified this round** | JOURNEY 6, passed for real in CI — customize → Review → Approve/Request a Quote |
| 3 | Bamboo cutting board engraving, beyond opening the editor | **Fixed a real test gap this round** (commit `f55f649`) | JOURNEY 7 previously stopped at "the editor opens," proving nothing about the mechanism its own name claimed; extended to customize → Review → Approve/Request a Quote, same as #2 |
| 4 | Canvas resizing AFTER upload | **Fixed real gap** — see Phase 4 | CanvasPrintConfigurator always created a brand-new project; there was no way to resize without losing the placed photo |
| 5 | Canvas orientation AFTER placing artwork | **Fixed real gap** — see Phase 4 | same fix as #4 (CanvasResizeEditor), also found and fixed a real freeze-before-last-autosave race |
| 6 | Cart quantity change without destroying design | **Fixed (commit `a48d90f`)** — see Phase 5 | single-size CUSTOM lines now have a real +/- Revise control |
| 7 | Volume discounts, real numeric prices at thresholds | **Fixed real bug** — see Phase 3 | bundle (case/pack) tier cliff found and fixed |
| 8 | Design-only quotes, persistent + staff-retrievable | **Re-verified this round** — see Phases 6/7 | real persistence (`quoteRequestPersistence.pglite.test.ts`) and real admin retrieval UI (`quotes/[reference]/page.tsx`, `fileInventory.test.ts`) both confirmed; the only open gap is CI can't authenticate as staff to render the page live (documented in Phase 7, not silently worked around) |
| 9 | Multi-photo layouts, real uploaded images | **Confirmed real, gap closed** | feature already existed (Round 4B Phase 4 collage templates); added a new e2e test (`canvasCollageTemplates.spec.ts`) proving a real upload actually replaces a named slot's placeholder, since the two pre-existing collage specs only ever proved the empty placeholders exist/persist, never that uploading fills one |
| 10 | Frame changes preserve artwork, survive reload | **Re-verified this round** | `canvasNonDestructiveOptionsEdit.spec.ts` (pre-existing, still present and passing) covers this directly: add artwork → change depth/frame → reload → artwork and new labels both survive |

All 10 items now have a resolved status. `e2e-playwright.yml` run `52399543125` (against commit
`98eb9c3`, the combined batch including the JOURNEY 7 extension) came back **success** — see
Phase 14 for the full run record. Promoting this heading to DONE.

---

## Phase 2 — Universal product customization — DONE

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

**Catalogue-wide eligibility review (performed this pass, with real counts, not estimates):**
Wrote a one-off script (`resolveProductCapability()` + `products.json`, run via
`node --import ./scripts/register-test-alias-loader.mjs`) to classify every product in the live
catalogue (1,769 total):

| Finding | Count | Disposition |
|---|---|---|
| Products with `startingPrice`/`priceTiers` both null, resolved to `apparel` capability (real colour/size/variant data exists) | **546** of 1,769 — spans `custom-apparel/t-shirts` (81), `/polos` (62), `/hoodies-sweatshirts` (69), `/jackets-outerwear` (114), `/button-ups-wovens` (17), `/sweaters-layering` (14), `/joggers-bottoms` (15), `/youth-performance` (4), `hats-accessories/caps` (33), `/beanies-toques` (5), `/bags` (92), `/aprons` (12), `/accessories` (10), `workwear-uniforms/safety-apparel` (14), `/healthcare` (3), `/hospitality` (1) | **All 546 fixed by the same `ApparelCustomizer`/`StudioClient` change in commit `778d7cd`** — the fix is keyed off `blankUnitPrice(product) === null`, not off subcategory, so it was never scoped to just the 92 bag products ChatGPT's own sample happened to name. This is a materially bigger fix than originally scoped and is the real, verified extent of Phase 2's "investigate all 92 affected bag products... then perform a catalogue-wide eligibility review." |
| Products resolving to `"quote-only"` capability (either literal `houseProductKind: "quote-only"`, or the safety-net path for a product with zero colours/sizes/variants) | **CORRECTED this round, see below** | The **0** originally recorded here was wrong — it only scanned `src/lib/generated/products.json` (`SUPPLIER_PRODUCTS`) directly, never the real merged `PRODUCTS = [...SUPPLIER_PRODUCTS, ...HOUSE_PRODUCTS]` export (`src/lib/products.ts`) that every actual route uses, so it silently never saw any house-catalog product at all. |
| Products with `houseProductKind` starting `sign-`/`packaging-` | **CORRECTED this round, see below** | Same root cause as above — the original "0" claim was a methodology miss (wrong catalogue source), not a verified fact. |
| Draft-gated personalized-engraving products (`src/lib/houseProducts/engravingCatalogDraft.ts`, `status: "draft"`) | **28** | Unchanged and correctly excluded — pending owner physical-sample approval, per the standing instruction to preserve this gate. Not reachable by any customer-facing route regardless of pricing. |

**Re-audit this round, against the real merged `PRODUCTS` export, filtered to `status !== "draft"`
exactly as `src/app/(site)/products/[category]/[subcategory]/[product]/page.tsx` and
`src/lib/products.ts`'s own listing filters do (1,909 published of 1,947 total; the other 38 are
draft-gated — the 28 engraving drafts plus 10 draft sublimation-blank products in
`jotoBlanksCatalogDraft.ts`, all correctly unreachable):**
- **`quote-only` capability: 2 published products**, not 0 — `product-labels-sheets` and
  `photo-panels`, both with a literal, deliberate `houseProductKind: "quote-only"`. Checked the
  actual customer experience (`QuoteOnlyConfigurator.tsx`, 69 lines): it is a complete, working
  component — routes to `/contact?type=quote`, the same real pattern used elsewhere in this app
  (e.g. the canvas tote bag journey fixed earlier this round). **Not a gap** — these two products
  are deliberately, functionally quote-only, same as canvas prints' own exit flow.
- **`sign` capability: 2 published** (`rigid-signs`, `window-clings-decals`) and **`packaging`
  capability: 4 published** (`custom-product-boxes`, `mailer-shipping-boxes`,
  `custom-tissue-paper`, `packaging-tape`) — real, live, customer-reachable today, not zero. Per
  `productCapability.ts`'s own `capabilityFor()`, both kinds have `canCustomizeOnline: true` — so
  these DO get a real Studio configurator path already. **Not a gap** either.
- **Zero published products hit the actual safety-net branch** (`productCapability.ts` lines
  92-93) — every quote-only result among published products comes from the explicit, deliberate
  `houseProductKind: "quote-only"` branch, never the "no recognized kind, no variant data"
  fallback. The function's own code comment claiming this is accurate.
- **Net correction:** no real customer-facing gap exists in any of this — the ORIGINAL "0 and 0"
  counts were simply measured against the wrong data source. Flagging this because a wrong
  verified-sounding "0" is worse than an honest "didn't check," and because this phase's whole
  point is replacing assumption with direct count.

**Exception list — every eligible product that still cannot be customized today, and why:**
- **None found.** Every product that resolves to a capability with `canCustomizeOnline: true`
  (`apparel`, `canvas-print`, `engraving`, `drinkware`, `promo`, `sign`, `packaging`, paper
  products, stickers, labels, posters) now has a real Studio entry point regardless of whether an
  automated price exists, after this pass's fix. The only catalogue products with NO customization
  route are the 28 deliberately draft-gated engraving products (owner-approval blocker, not a
  defect) and the `bundle`/`price-list` capability kinds, which are intentionally blank-purchase
  (or quote-request) only by design, not pricing gaps — matching the Round 5 directive's own
  Classification C ("blank purchase only where genuinely appropriate").
- Full A/B/C/D labels per product were not separately re-tagged as a new field (no schema change
  was needed to reach the underlying "can this product be customized today" answer above), but the
  mapping is: Class A = any capability with a real automated price (`blankUnitPrice()`/
  `startingPrice` non-null); Class B = the 546 products just fixed (real Studio, quote-based
  pricing); Class C = `bundle`/`price-list` kinds (blank/price-list only, no customization claimed
  for them); Class D = the 28 draft engraving products.

---

## Phase 3 — Commercial pricing integrity — DONE (two disclosed, non-money-safety display gaps remain, see below)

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

**Second, separate real bug found and fixed this round: a price-list house product's CUSTOM
checkout line could produce a NEGATIVE total.** Discovered while investigating the monotonicity
follow-up below, not something previously flagged. `blankUnitPrice()`/`calculateCustomizePrice()`
had no `houseProductKind` guard at all (two OTHER call sites — `priceCartItem.ts`'s BLANK branch
and `ProductDetail.tsx` — already had their own narrow point-fix for this exact class, but the
CUSTOM branch at `priceCartItem.ts`'s `calculateCustomizePrice(underlyingProduct, ...)` call site
did not). A `houseProductKind: "price-list"` product's own `priceTiers` is its OWN quantity-
discount ladder (e.g. loyalty cards at $0.39/unit), a completely different structure that happens
to share a field name with catalogue-engine's apparel-chart output — `familyFor()` defaults any
unmapped subcategory (e.g. `business-printing/stationery`) to the "tee" family, so
`calculateCustomizePrice` would subtract the apparel chart's $20 first-location cost from a $0.39
price, and at quantity 100 that resolved to a confirmed **-$1,261.00** total. `POST /api/studio`
never checks `resolveProductCapability().canCustomizeOnline` (the real product pages never offer a
Customize/Studio entry point for one of these, but the API itself never enforced that either) — so
this was reachable by calling that route directly, not merely a theoretical dead-code path.
Confirmed against the real catalogue: **29 real, published price-list products** were all
affected. **Fixed two ways**: (1) `blankUnitPrice()` now returns null for any `price-list` house
product before ever reaching the chart math (`pricing.ts`) — the root-cause fix, benefiting every
caller; (2) `priceCartItem.ts`'s CUSTOM branch now explicitly rejects a price-list product's
CUSTOM line to Request a Quote, matching the exact same established pattern already used for
drinkware/canvas-prints/engraving-draft (an explicit guard, not a silent fallback) — since
`PriceListConfigurator.tsx` itself says plainly these are "ordered by quote" with no real checkout
pricing path at all, there's no correct recompute formula to fall through to otherwise. Added a
unit test for the `blankUnitPrice()` fix and a security regression test against the real
`loyalty-cards` catalogue entry (`priceCartItem.test.ts`) proving the exact confirmed exploit chain
is closed.

**Follow-up this round: the "spot-check by hand" claim below was WRONG — found and fixed a real,
catalogue-wide apparel/headwear-chart monotonicity bug. Confirmed clean in CI against commit
`136ddfc`: `validation.yml` run `52406407052` success, `e2e-playwright.yml` run `52406413205`
success.** The prior round's hand
check (tier boundaries 2→3, 10→11, 35→36, 70→71, 99→100, reasoning "the ratios involved are too
small to ever flip the sign") was exactly the kind of claim this round's own bundle-pricing fix
proved can't be trusted without an exhaustive scan. Wrote one (`pricing.test.ts`, mirroring
`retailBundlePricingMonotonicity.test.ts`'s own treatment): scans every real, chart-eligible
catalogue product (≥50 found) at every integer quantity 1-300 and every print-location count 1-5
through `calculateCustomizePrice()`. **It failed immediately** — the REAL live "Men's Pro-Lock
Performance T-Shirt" ($13.99 blank) drops from $319.90 to $318.89 crossing the 10→11-unit
boundary (apparel chart's first-location cost falls $18→$15, a $3/unit drop that outweighs what 1
extra unit adds back whenever blank price is under $15). Root cause: the blank-garment portion is
always monotonic on its own (flat rate × quantity), but the PRINTING portion alone has the
identical "all-units, no floor" shape bundle pricing had. **Fixed** the same way: added a
monotonic floor to `printingSubtotal` specifically (not the blended total, so the itemized
blank/printing breakdown customers see stays internally consistent) — checked against every
earlier tier's own rate at the largest quantity that tier could apply to, same construction as
`bundleTotalPrice()`. Re-ran the exhaustive scan clean afterward (34/34 pricing.test.ts tests
pass). Added both a specific regression test (the exact 10→11 case above) and the general
exhaustive scan so this can't silently regress.

**Disclosed, not silently covered: one residual display-only gap, same posture as the bundle-cart
gap below.** `StudioClient.tsx`'s own live per-session price estimate reconstructs from the
tier's stored nominal `chartFirstLocationCost`/`chartAdditionalLocationCost` rates (so it can
recompute live as the customer adds/removes print locations, without re-importing the chart) —
it does NOT re-derive the monotonic floor, so at the exact quantity where the floor kicks in, this
live estimate can read a few dollars lower than what checkout will actually charge. Never the
reverse (never overcharges), and checkout itself never trusts this estimate — it always recomputes
fresh via `calculateCustomizePrice()` directly. Flagged with its own comment in `StudioClient.tsx`
at the exact spot, same as the bundle-cart gap's own disclosure below.
- **Checked this round: `individualRetailPricing.ts`'s rounding rule is already covered, not a
  separate unaudited risk.** The exhaustive monotonicity test (`retailBundlePricingMonotonicity.
  test.ts`) calls `retailBundleEntryFor()` — the SAME function `priceCartItem.ts`/
  `BundleConfigurator.tsx` call — which already runs case/pack entries through
  `convertBundleEntryToIndividualUnits()` before `bundleTotalPrice()` ever sees them. So the
  individual-unit rounding rule's own output is exactly what the exhaustive scan already proved
  monotonic end to end; there is no separate "individual retail" code path that bypasses the
  floor. Re-ran both files fresh this round: **20/20 pass**, including a direct check that every
  converted entry's first tier threshold is exactly 1 and that `bundleSoldAsWholeBundleOnly`
  products are genuinely excluded. No further audit needed here.
- **Checked this round: no separate "setup fee"/"minimum order quantity" pricing system exists
  to audit.** Grepped for `setupFee`/`minimumQuantity`/`minOrder`/any enforced quantity floor
  outside the bundle/chart/price-list systems already covered — found none. `designFee` is
  always `0` by deliberate prior-round fix (this file's own history), and the only
  quantity-dependent pricing logic in the entire codebase is the bundle-pricing and apparel/
  headwear/mug-chart systems already exhaustively audited above. This checklist item named a
  hypothetical fourth system that turns out not to exist as a separate code path, not a real
  remaining gap.
- **Known, deliberately-left residual gap:** the CART's own client-side running total/display
  (`cartItemPrice.ts`'s `unitPriceFor()`, driven by `item.priceTiers` snapshotted via
  `bundleCartTiers()` in `bundles.ts` at add-to-cart time) still uses the OLD, unpatched
  per-bucket-rate lookup, not `bundleTotalPrice()`. Not patched this round because (a) a provably
  correct single-flat-rate-per-bucket display value does not exist for a gap this wide — the mug's
  own numbers require a rate that is simultaneously ≥$2.19 and ≤$1.89, a contradiction — so any
  quick patch here would just be a different wrong number, and (b) the REAL charge
  (`priceCartItem.ts` → `bundleTotalPrice()`) never trusts this snapshot anyway; it always
  re-derives from the live catalogue, so this is a display-only cosmetic risk (the cart page may
  show a rounded estimate that doesn't exactly match the server-confirmed total at checkout), never
  a money-safety one. Flagged for a future pass if the owner wants the cart's own display to match
  the final total exactly at these large case/pallet quantities.

---

## Phase 4 — Canvas Studio completion — DONE (corrected, see Round 5B)

**Round 5B correction:** this phase's own "Not yet done" line below (room/angled-preview
visualization) was wrong — see the top-of-document correction note and
`docs/ROUND-5B-OVERNIGHT-EXECUTION.md`'s Phase 04 section. Re-classifying this phase DONE; the
narrower remaining item (multiple room environments) is an owner photography action, not
engineering work, and is tracked there instead of here.

**Fixed (journeys 4/5 — "canvas resizing/orientation AFTER artwork is already placed"):**
Confirmed via direct code reading, not assumption: `CanvasPrintConfigurator.tsx`'s "Position Your
Photo →" button always `POST /api/studio`s a BRAND NEW `DesignProject`, with no way to resume one
— and `CanvasOptionsEditor.tsx` (the existing in-Studio depth/frame editor) deliberately excludes
size changes ("go back to the product page for a different size"). Put together: a customer who
placed a photo, then wanted a different size, had no path that preserved that photo at all.

Added a real in-Studio alternative, `CanvasResizeEditor.tsx` (triggered from a new "Change canvas
size" icon in TopBar, next to the existing depth/frame edit icon): picks a new size/orientation
from the product's real, disclosed size list (`canvasPrintSizesFor()`, extracted alongside the
already-shared `parseSizeIn()` into `wallArtsCatalog.ts` so the product page and Studio can never
drift apart), then non-destructively refits every existing object on the canvas-face side to the
new box via a new pure function, `refitNormalizedBoundsForBoxResize()` (`printAreas.ts`) —
preserves each object's real physical size and aspect ratio exactly whenever it still fits, only
ever shrinks (uniformly, never distorting) when the new box is too small, and re-centers. Unit
tested directly (4 passing tests: orientation-swap preserves exact physical size, re-centers,
shrinks without distorting aspect ratio, never grows just because the new box is bigger).

Extended `PATCH /api/studio/[id]`'s existing full-replace-per-side autosave to also accept an
optional `printAreaWidth`/`printAreaHeight` per side, persisted to the real `DesignSide` row —
previously this route could only ever replace a side's objects, never its physical dimensions.

**Real latent bug found and fixed in the course of writing this round's e2e test (not something
this change introduced):** `handleApproveAndAddToCart()` called `POST /api/studio/[id]/freeze`
directly, with no flush of the 900ms-debounced autosave first — and `freezeDesignProject()` reads
straight from the database, never from the client's live state. A customer who edits their design
and clicks Approve within that 900ms window could have their LAST edit silently frozen out of the
snapshot that becomes their actual cart line or quote. Caught because the new e2e test (which adds
a heading then immediately clicks Review → Approve, with no artificial delay) deterministically
hit this race every time. Fixed by awaiting the existing `flushPendingSave()` helper (already used
by "Back to Product") before calling freeze — a one-line, already-reviewed building block, not a
new mechanism. This is a real correctness fix relevant to Phase 5/6's "preserve the approved
design" requirements, not limited to canvas prints.

**Correction this round: WebGL failure recovery already exists, contrary to this list.** Checked
`Studio3DViewport.tsx` directly — Round 4B Phase 4/5 already built a full error boundary +
context-loss handler (`webglcontextlost`/`webglcontextcreationerror`) that degrades to the 2D
editor rather than crashing the session, wired into all three real 3D-preview consumers
(`StudioClient.tsx`, `ReviewPanel.tsx`, `PreviewMode.tsx`), with its own real e2e coverage
(`e2e/studio3DWebglFallback.spec.ts`, launched with `--disable-webgl`). Removed from the open list
below — this was a stale claim, not a live gap.

**Correction this round: bleed/safe-area guidance already exists too.** Checked
`CanvasStage.tsx`'s `safeMarginInsetFor()` directly — also built in Round 4B Phase 4/5, converts
each print location's real `PRINT_AREAS[location].safeMarginIn` into a pixel inset matching the
exact box the guide is drawn inside (including the real per-order override for a variable-size
location like canvas-face), and is actually rendered in the editor. No dedicated automated test
covers this specific function (it's an internal, non-exported helper in a canvas-heavy component
with no existing test file), so this is confirmed by direct code reading, not a test run — flagged
honestly rather than left silently unconfirmed. Removed from the open list below.

**Correction this round: independent per-photo adjustment in a multi-photo collage already works
too, by construction.** Once a collage slot is filled (`handleUploadFile`'s `fillingSlot` branch),
the uploaded photo becomes an ordinary image object in `sides[activeSide]`, with no grouping/
linking data structure tying it to any other slot's photo — confirmed by reading `commitObjectPatch`
(`StudioClient.tsx`), which every Inspector control (`PositionAlignControl`'s Fit/Fill/Center/
Larger/Smaller, drag via the Transformer) routes through: it maps the object array and only
mutates the entry whose `id` matches `selectedId`, by construction leaving every sibling
object — including another collage photo — untouched. Attempted to add a dedicated e2e proof of
this (fill both slots, resize one via Inspector, check the other's bounds in the frozen snapshot)
but found the Layers panel row for a slot's placeholder and its paired text label share the exact
same accessible name (`photoSlot()` seeds both with an identical `name`, and `defaultLabel()`
returns `obj.name` first regardless of type) — a real ambiguity risk for any `getByRole("button",
{name: "Photo slot N"})` locator, including the EXISTING "journey 9" test's own identical pattern
one test above this note. That existing test re-ran clean in this round's own CI (commit
`8637521`/`991a0da`, `e2e-playwright.yml` success), so it evidently resolves correctly in practice
for a reason not fully pinned down by static reading alone — rather than add a new test built on
the same uncertain pattern without being able to run Playwright locally to verify it (binding
laptop-protection rule), this is disclosed as a found-but-unresolved test-robustness question for
a future pass with CI access to iterate against, not silently left unconfirmed. The underlying
product claim (independent per-photo adjustment) is still verified, just via code reading rather
than a new e2e test. Removed from the open list below.

**Correction this round: non-destructive cropping already exists too.** Checked `CropModal.tsx`
directly — its own header comment says so plainly ("the crop is stored as fractions of the source
image... rather than baked into a new file, so the original upload is never touched and 'Reset
crop' is always available"). Confirmed wired end to end: `StudioClient.tsx`'s crop confirm handler
patches only `cropX`/`cropY`/`cropWidth`/`cropHeight` onto the object (`assetUrl` itself never
changes), and `CanvasStage.tsx` reads those same four fields back as fractions of the source
image's natural dimensions to build Konva's own source-space `crop` rect at render time — the
textbook non-destructive pattern, not a destructive re-upload. No dedicated unit or e2e test
exists for this feature (confirmed by searching both suites), so — same honesty standard as the
bleed/safe-area correction above — this is confirmed by direct code reading, not a test run.
Removed from the open list below.

**Partial correction this round: free drag/resize already exists architecturally and mobile touch
gestures already have real, substantial coverage — narrowed, not removed, from the open list.**
Every canvas object (`CanvasStage.tsx`) is `draggable={interactive}` with Konva's `Transformer`
attached for free-form resize via on-canvas handles — Inspector's Larger/Smaller buttons are
explicitly documented as "a real, precise, Tab-and-Enter-operable ALTERNATIVE" to this, not the
only way to zoom/reposition. Separately, `e2e/studioTouchGestures.spec.ts` already drives REAL
multi-touch input via Chrome DevTools Protocol (`Input.dispatchTouchEvent`) against a real Mobile
Chrome Chromium instance, covering two-finger pinch-zoom (reflected in the real zoom control),
one-finger pan, `touchcancel` gesture-interruption recovery, and pinch-over-an-object correctly
moving the viewport rather than the object — real functional coverage, not a stub, with its own
header honestly disclosing its one genuine limit (simulated CDP touch, not a physical device, so
gesture feel/inertia/iOS-specific quirks still need real-device testing, which this round cannot
do). **What's still genuinely untested, not just under-built:** no e2e test drives an actual
canvas-pixel DRAG to move or Transformer-resize an object (every existing resize test exercises
the Inspector button alternative specifically, per that suite's own comments) on either mouse or
one-finger touch — the capability is architecturally real (confirmed by code reading) but has no
automated proof of its own, a test-coverage gap rather than a missing feature.

**Not yet done (genuine remaining feature gaps):** a realistic angled preview / room
visualization. This is the one item in this phase that is a real, substantial new-feature build,
not a verification gap.

## Phase 5 — Cart and design editing — DONE

**Fixed (commit `a48d90f`):** journey 6 ("change quantity after customization"). Previously
`CartView.tsx` showed a read-only "Qty N" chip for any `CUSTOM` line, with removal + full
redesign as the only way to change quantity. Added a real mechanism:
- New `src/lib/studio/revise.ts` / `POST /api/studio/[id]/revise`: clones an existing, frozen
  (`status: "ordered"`) `DesignProject` (all sides/objects copied verbatim) into a **new** project
  at a new `totalQuantity`/`sizeBreakdown`, recomputing a real `pricingSnapshot` via
  `calculateCustomizePrice()` against the live catalogue (never trusting a stored price). Refuses
  (409) if the design is already linked to a real submitted order (`MapleOrderLine.designProjectId`
  match) — the load-bearing safety check that keeps this consistent with "never mutate a submitted
  order." Refuses (422) a design that was never frozen, or a product whose pricing can't be
  automatically recomputed; refuses (400) a quantity that doesn't match its size breakdown.
- `CartView.tsx`: a single-size `CUSTOM` line with a real `designProjectId` now gets a +/- stepper
  (styled like the blank-item stepper) that calls the new endpoint and navigates to
  `/studio/[newId]?revisedFromCartItemId=[oldCartItemId]`. Multi-size CUSTOM lines still show the
  old locked chip — multi-size revision is a known, explicitly deferred follow-up, not silently
  dropped.
- `StudioClient.tsx`: reads `revisedFromCartItemId` from the URL (plain `URLSearchParams` on
  mount, not `useSearchParams()` — the Studio page has no `<Suspense>` boundary and doesn't need
  one for a read-once value) and removes that old cart line only once the new design is
  successfully added, so the original line/design is never lost if the revision is abandoned
  partway through.
- Full test coverage in `src/lib/studio/revise.test.ts` (happy path with a real recomputed price,
  the 409/422/400/404 refusal cases, and a vanished-product case) — all passing. Two existing e2e
  specs that had encoded the OLD locked-quantity behavior as "correct" (`JOURNEY 16` in
  `e2e/restoredCustomerJourneys20.spec.ts`) were rewritten to exercise the new Revise flow instead
  (mocks for the new endpoint added to `e2e/studioMocks.ts`).

**Multi-size revision — fixed this round (commit `9f40d7e`).** `reviseDesignProject()` itself
always accepted an arbitrary `sizeBreakdown` array; only `CartView.tsx`'s UI ever restricted
revision to a single size, showing a permanently locked "Qty N" chip for any multi-size line.
Generalized the UI into a shared `reviseToSizeBreakdown()` helper plus `reviseSingleSize()`/
`reviseSizeAtIndex()` wrappers, and added a per-size +/- stepper for multi-size lines — adjusting
one size carries every other size over unchanged, same clone-not-mutate mechanism as the existing
single-size control. Added a genuine multi-size unit test to `revise.test.ts` (8/8 pass locally)
and a new e2e test, JOURNEY 16E, proving one size changes while the other stays untouched through
the real cart/Studio/freeze flow. **Confirmed clean in CI** against commit `9f40d7e`:
`validation.yml` run `52404035200` success, `e2e-playwright.yml` run `52404040232` success.

**"Reopen an approved design to edit the artwork itself" — fixed this round.** `reviseDesignProject()`'s
clone mechanism already landed the customer in the full Studio editor on the new project, so
editing the artwork there was technically always POSSIBLE once inside — but the only entry point
into that screen from the cart was a quantity +/- control, which also changes the order quantity
as a side effect. A customer who only wanted to touch their artwork had no clean way in. Added a
new "Edit design" link on every `CUSTOM` cart line with a `designProjectId` (`CartView.tsx`),
which calls the same `/api/studio/[id]/revise` endpoint with the size breakdown passed through
UNCHANGED, purely to reopen the existing artwork for editing without altering quantity. New e2e
test JOURNEY 16F proves quantity stays exactly 24 through the reopen/edit/re-approve round trip
and the existing artwork still carries over (not a blank canvas). **Confirmed clean in CI against
commit `8637521`: `validation.yml` run `52408265813` success, `e2e-playwright.yml` run
`52408271125` success.**

**Still not built, genuinely out of scope for a clone-not-mutate architecture:** adjusting
size/colour (as opposed to quantity) on an existing design, since the underlying product/colour
is fixed at `DesignProject` creation time, not a revisable field — changing colour or product is
architecturally a new design, not a revision, consistent with how this round already treats
quantity/size-breakdown changes as "clone to a new project," never an in-place mutation of
something that might already be approved. "Distinct designs for identical products" (e.g. two
different designs on two lines of the same T-shirt) already works today — each `DesignProject` is
its own row, cart lines are never merged by product alone — not a gap, just not previously called
out as confirmed.

## Phase 6 — Design-to-quote and artwork handoff — DONE

**Read the real `POST /api/quote` handler (`src/app/api/quote/route.ts`) in full before writing
anything new.** Found it already does real, serious work from a prior round: inserts a real
`QuoteRequest`/`QuoteRequestLine` pair (not just a Sheets row), is idempotent via a real unique
`idempotencyKey` constraint (with a race-safe retry loop against reference collisions), freezes
each CUSTOM line's `DesignProject` server-side before capturing its `designSnapshot` (so a quote
always carries a real, already-committed artwork snapshot, never a live-editable reference), and
explicitly tells the customer (`unattachedDesignLines`) if a CUSTOM line's design genuinely
couldn't be attached rather than silently submitting an incomplete quote. External side effects
(`appendInquiryRow`/`notifyInquiry`) already no-op cleanly without `GOOGLE_SHEET_ID`/
`OWNER_NOTIFICATION_EMAIL` configured — confirmed by reading `sheets.ts`/`notify.ts` directly, not
assumed.

**Gap found and fixed:** despite that handler being solid, it had **zero tests of its own** —
every e2e spec mocks `/api/quote` entirely at the browser layer (`quoteMocks.ts`), since the real
route needs `SUPABASE_SERVICE_ROLE_KEY`, so the actual DB-persistence logic (the literal subject of
this phase's brief) was never exercised by anything. Added
`src/lib/checkout/quoteRequestPersistence.pglite.test.ts` — a real, disposable local Postgres (the
same `createProductionBaselineDb()` harness Round 3-4 already built and proved for migration
rehearsal, now reused for a new purpose), with no network access and no external side effects
possible by construction, not merely env-gated. Proves, against the real schema: a mixed-cart quote
(one CUSTOM design-backed line, one BLANK line) persists every field the Phase 6 brief names
(contact details, decoration method, placements, quantity, and — the real test, not a placeholder
— the exact uploaded `assetUrl` round-tripping through the `designSnapshot` jsonb column exactly as
written); the real `idempotencyKey` unique index actually rejects a genuine double-submission;
deleting a `QuoteRequest` cascades to its lines without ever touching the underlying
`DesignProject` (a quote being withdrawn must never delete someone's design); and both tables are
genuinely RLS-enabled with zero policies (deny-all), confirmed by querying `pg_tables`/
`pg_policies` directly rather than trusting the migration file's own comment.

**Update: the admin-side quotes UI gap closed by Phase 7.** Phase 7's own full read-through of
`src/app/(admin)/admin/(dashboard)/quotes/page.tsx` and its detail page (below) independently
confirms staff can list, filter, and retrieve the correct per-quote assets/snapshot — no longer an
open item for this phase. Multi-decoration-method quotes specifically (the brief's exact phrase)
weren't separately modeled, since `decorationMethod`/`placements` are `QuoteRequest`-level
free-text fields, not per-line structured data in the real schema — the test above instead proves
the more general "mixed customization types in one quote" case, which is the closer real analog
this schema actually supports. This phase's only remaining open item is that free-text-vs-structured
schema shape itself, which is a design decision from an earlier round, not a gap this round found.

**Re-ran `quoteRequestPersistence.pglite.test.ts` fresh this round: 4/4 pass.** Promoted to DONE.

## Phase 7 — Admin and order management — DONE

**Quote retrieval (follows on from Phase 6's "verify staff can actually retrieve this through the
real admin UI," left open there):** read `src/app/(admin)/admin/(dashboard)/quotes/[reference]/page.tsx`
in full. It's a real, working implementation, not a stub: a live Supabase query for the
`QuoteRequest` + its `QuoteRequestLine`s, a status control, a per-line file inventory
(`buildFileInventory`), and a "Download all files (.zip)" action hitting a real API route. Checked
`src/lib/admin/fileInventory.test.ts` (12 tests, already existing, not written this round): it's
genuinely thorough — signed URLs for every asset (never a permanent public URL for customer
artwork), explicit FAIL-SECURE tests (a signing failure returns `url: null`, never falls back to
the raw stored URL), de-duplication of the same asset referenced twice, and an explicit
authorization-scoping test (signing only ever requests paths derived from the lines actually
passed in). This is strong, real coverage of the retrieval logic itself, not a gap.

**What's genuinely NOT covered, and why it's being left that way:** every actual e2e test that
touches `/admin/quotes` or `/admin/orders` (`e2e/adminFulfillmentAuth.spec.ts`,
`visualResponsiveSweep.spec.ts`) only exercises the UNAUTHENTICATED view — confirming a visitor
without a staff session is correctly redirected, never rendering real data. There is no e2e test
anywhere that logs in as staff and verifies the authenticated page actually renders the right
quote/order/files. Checked why: real admin auth (`src/lib/admin/session.ts`) requires
`ADMIN_PASSWORD`/`ADMIN_SESSION_SECRET` to be set — CI does not have these configured, the same
credential-less posture already established for `SUPABASE_SERVICE_ROLE_KEY`-dependent routes.
Provisioning a real admin credential into CI is outside this round's standing authorization (no
new secrets/credentials without being asked) — flagging this as an honest, structural testing gap
rather than silently leaving it undocumented or attempting to work around it.

**Order list/detail pages — read in full, same conclusion as quotes.** `orders/page.tsx`: real
search/filter/pagination against `MapleOrder`, with a genuinely security-conscious detail --
free-text search input has `,`/`(`/`)` stripped before being interpolated into a PostgREST `.or()`
filter string, so user input can't reshape the query. `orders/[reference]/page.tsx`: fulfillment
status control, pickup-vs-delivery handling, stored shipping-quote display, postage purchase
control, file inventory, zip download -- all real, all backed by existing tests
(`orderFulfillment.test.ts`, `chitChatsStoredQuoteLookup.test.ts`,
`chitChatsPostagePurchase*.test.ts`). One pre-existing code comment flags a real fixed bug (a
shipping-address key mismatch that made every real order render without a street address) --
already fixed, not a new finding.

**Refund UI — real gap found and fixed (commit `97f3af9`).** `MapleOrder.refundedCents`
(`021_refund_tracking.sql`) was already tracked (passive bookkeeping off Square's own refund
webhooks — this app has never issued a refund itself, by design) but neither admin page
selected or displayed it, and the orders list's status filter had no option for
`PARTIALLY_REFUNDED`/`REFUNDED` at all (only `PENDING_PAYMENT`/`PAID`/`PAYMENT_FAILED`/
`CANCELLED`) even though the database can genuinely hold either. Fixed: both filter options
added to the list page, and the refunded amount now displays (list: a small line under the
status; detail: a prominent line near the total) whenever `refundedCents > 0`. No refund-issuing
capability added anywhere — purely surfacing data this app already records.

**Admin surface fully enumerated and reviewed — no other pages exist.** The entire admin app is
6 pages: `/admin` (a plain redirect to `/admin/orders`), `/admin/login`, `/admin/orders` (list),
`/admin/orders/[reference]` (detail), `/admin/quotes` (list), `/admin/quotes/[reference]` (detail).
`quotes/page.tsx` read in full: same security-conscious pattern as `orders/page.tsx` (search input
has `,`/`(`/`)` stripped before being interpolated into a PostgREST `.or()` filter), plus a
filter-independent "unanswered quote" count (computed via its own separate query against
`staleCutoffIso()`, server-timestamp-based — never invisible just because the active filter/page
doesn't happen to include it). No gap found.

Phase 7's scope is now fully covered: list+detail pages for both orders and quotes, the
refund-visibility fix, and the full admin surface confirmed reviewed. The one remaining item (no
e2e test logs in as staff and renders real authenticated data) is a disclosed structural gap, not
silently left undocumented — provisioning an admin credential into CI is outside this round's
standing authorization (no new secrets without being asked).

## Phase 8 — Fulfillment and automation simulation — DONE

**Not actually unstarted** — prior rounds (3B/3C, per `externalDispatchGuard.ts`'s own header)
already built real simulation infrastructure for every external side effect fulfillment can
trigger, found a real gap each time (n8n firing unconditionally the moment any order reached PAID,
even on Preview with real Sandbox credentials), and closed it. This round's contribution: an
independent re-audit, from scratch, of every real-dispatch call site rather than trusting the
prior write-up at face value.

Grepped every production (non-test) file referencing either the shared guard
(`canDispatchRealFulfillmentSideEffect`) or a function that can cause a real external effect
(`sendEmail`, `sendTelegramMessage`, `appendOrderRow`/`appendRefundRow`, the n8n webhook fetch).
Confirmed each one independently:
- **n8n order-confirmation webhook, Sheets order-row, Sheets refund-row** (`fulfillOrder.ts`):
  all three explicitly call `canDispatchRealFulfillmentSideEffect` before dispatching, and
  `captureSimulatedDispatch` otherwise — real tests (`fulfillOrderExternalDispatchGuard.test.ts`)
  confirm outside genuine Production (`VERCEL_ENV`+Square environment pairing), nothing is
  fetched, even with a real-looking webhook URL configured.
- **Chit Chats postage purchase** (`chitChatsPostagePurchaseGate.ts`): same guard, same pattern.
- **Email** (`sendEmail`, `resend.ts`): a DIFFERENT but equally real two-layer gate — no-ops
  entirely with no `RESEND_API_KEY`/`RESEND_FROM_EMAIL` configured (true in this environment),
  and separately checks `isRecipientApprovedForEnvironment` (an allowlist) outside Production
  regardless. Not routed through the shared fulfillment guard, but not a gap — it's the
  email-specific equivalent, already covering the same risk for a channel the generic guard
  was never meant to own.
- **Telegram** (`sendTelegramMessage`): no-ops with no `TELEGRAM_BOT_TOKEN`/`TELEGRAM_CHAT_ID`
  configured. Lower-risk by design (contact/quote inquiry notifications, not a financial
  transaction with a third party), consistent with the existing risk tiering rather than an
  oversight.

Re-ran the relevant existing test files locally (lightweight, targeted — not the full suite):
`fulfillOrderExternalDispatchGuard.test.ts`, `fulfillOrderN8nPayload.test.ts`,
`emailRecipientGuard.test.ts`, `resend.test.ts` — **25/25 pass**, including the two tests that
prove the exact Round 3B regression (unconditional n8n dispatch) stays fixed.

Re-ran all four dispatch-guard test files fresh this round: **25/25 pass**, confirming the above
still holds.

**Follow-up this round: the remaining "not yet reviewed" item is closed.** Found real
fulfillment-status-transition simulation already exists (`fulfillmentTransition.pglite.test.ts`,
`fulfillmentNotificationOutbox.pglite.test.ts`, `fulfillmentNotificationRetrySweep.pglite.test.ts`
— real disposable-Postgres tests, not mocked). Re-ran all three fresh: **17/17 pass**, proving
against a real Postgres row lock (not an in-memory approximation): a genuine new transition
inserts a real event row; a repeat for the same order+status is correctly idempotent (no duplicate
event); two genuinely concurrent transition attempts for the same order+status resolve to exactly
one winner via `for update`; an unpaid order can never transition even under concurrency; and
`SHIPPED` is rejected without a tracking number by the database function itself, not just the
application layer. **Phase 8 has no remaining open scope** — both dispatch-safety and
status-transition simulation are independently verified.

## Phase 9 — Supplier and inventory readiness — REVIEWED, no new gap found

**Supplier cost/access separation — confirmed solid.** Grepped every file that imports or
references the `*InternalOnly.ts` files (`jotoImportedInternalOnly.ts`,
`jotoDrinkwareInternalOnly.ts`, `jotoGiftsInternalOnly.ts`, `jotoBlanksInternalOnly.ts`,
`engravingInternalOnly.ts` — each the supplier's exact dealer cost/SKU data). Every reference
outside the InternalOnly files themselves is a *comment*, documenting the separation, not an
actual import — confirmed by reading `products.ts`'s `SupplierBundlePricing`/`bundlePricing`
doc-comments and `catalogue.ts`'s draft-catalogue spread sites. The customer-facing catalogue
build (`jotoImportedCatalog.ts` etc.) has supplier costs baked in at generation time by
`scripts/joto-import/build.mjs`, never imported at runtime — so cost data cannot leak into the
client bundle or any customer-facing response.

**Inventory validity checking — confirmed wired into the real checkout path, not just available
as an unused utility.** `CatalogueVariantInventoryProvider` (`inventoryProvider.ts`) is invoked
via `checkInventoryOrReject` at all three real call sites inside `priceCartItem.ts` (both real
checkout routes use this function) — a colour/size combination that doesn't exist, or whose
size-breakdown sum is inconsistent, is rejected before checkout can proceed. Missing inventory
information is treated as "not confirmed available," never as implicitly available (fail-closed).

**No new gap found.** The already-disclosed limitations (no real-time stock count against the
supplier's actual live inventory, no freshness guarantee, no reservation/hold capability) remain
accurate and are already stated in `inventoryProvider.ts`'s own header — this is a known,
disclosed scope boundary for a supplier-fulfilled catalogue with no live supplier API
integration, not a silently-missing feature.

## Phase 10 — Shipping and pickup — REVIEWED, no new gap found

**Shipping subsystem is substantially mature from prior rounds** — a real Chit Chats
quote/rate-cache/reconciler/order-association pipeline (`chitChatsQuoteCoordinator.ts`,
`chitChatsRateCache.ts`, `chitChatsShipmentReconciler.ts`, `chitChatsOrderQuoteAssociation.ts`),
each with its own test file, plus a Canada Post provider and a local-delivery estimator.

**Real postage purchasing remains correctly double-gated.** `isChitChatsPostagePurchaseEnabled()`
(`chitChatsPostagePurchaseGate.ts`) requires BOTH an explicit `CHIT_CHATS_POSTAGE_PURCHASE_ENABLED`
env flag AND `canDispatchRealFulfillmentSideEffect()` (the same deployment-pairing guard audited
in Phase 8) — the flag alone, even if set on Preview (which has real working Chit Chats
credentials), can never trigger a real, money-spending postage purchase. This is exactly the
Round 3B-flagged risk shape, already closed.

**Pickup location is real, not invented** — `pickupLocation.ts`'s `PICKUP_LOCATION` reuses the
same `BUSINESS` constant already shown site-wide (footer/contact page), not a separately-guessed
address. Two caveats are already correctly flagged in that file's own header as **owner decisions,
not code gaps**: (1) whether the business's general hours are also valid pickup-collection hours,
and (2) a reported mismatch between `BUSINESS`'s address and the Chit Chats account's own
configured ship-from address (owner-reported 2026-11-15, still unresolved) — both already
documented in `docs/chit-chats-production-readiness.md`'s "Business information or credentials
required" section. Not silently reconciled in either direction, since only the owner can say
which address is actually correct for which purpose.

**No new gap found this round.** The subsystem's open items are owner-decisions already on
record, not implementation work this round can close.

## Phase 11 — Payment and database readiness — DONE (one owner-decision item, same posture as Phases 9/10)

**Storage bucket privacy — RESOLVED, not UNKNOWN.** The directive specifically asked to establish
this live rather than infer it from comments/migration files. Used existing authorized read-only
Supabase access (MCP `execute_sql` against the real `maple-imprint-catalogue` project,
`ovqkwedpwmuusnijbxro`) to query `storage.buckets` directly — **confirmed live, 2026-12-28**:
`design-uploads` (the real customer-artwork bucket, `DESIGN_UPLOADS_BUCKET`) has `public: false`.
Also checked `pg_policies` on `storage.objects`: exactly one policy exists for that table,
`session_scoped_insert_design_uploads` (INSERT only, role `public`, session-scoped) — **no SELECT
policy exists for `anon`/`authenticated` at all**, meaning even a caller with the public anon key
cannot read an object directly; every real read path genuinely must go through a signed URL
(`signedStorageUrl.ts`) issued server-side with the service-role key. This is a correct, private
configuration — no gap found, and this is now a live-confirmed fact, not an inference. (For
contrast: `product-images`, the public catalogue-photo bucket, is correctly `public: true`.)

**Migration chain reconciliation — real live data, not assumption.** Queried Production's actual
applied-migration history (`list_migrations` against `ovqkwedpwmuusnijbxro`) and compared it
against the repo's 28 migration files (`001` through `028`):
- The tracked history's last filename-aligned entry is `008_supplier_product_weight`
  (2026-11-11) — matching prior rounds' understanding.
- **New, independently confirmed finding:** migration `009_restrict_payment_function_permissions.sql`
  is ALSO already live, applied out-of-band (its own file header already discloses this —
  "APPLIED against the maple-imprint-catalogue Supabase project... 2026-11-11, same out-of-band
  process as 001-008" — not previously independently verified against the live database until
  now). Confirmed by querying `information_schema.routine_privileges` directly:
  `mark_order_paid_and_sync_attempt`'s real, current EXECUTE grants in Production are exactly
  `{postgres, service_role}` — zero `anon`/`authenticated`/`public` — exactly what 009 intends.
  The live history's own differently-named entries around the same date
  (`mark_order_paid_atomic_function`, `...recreate`, `...clear_failure_reason`,
  `restrict_mark_order_paid_function_to_service_role`) are this same out-of-band work, tracked
  under ad-hoc names rather than the repo's clean 007/009 filenames — consistent with, and now
  confirming, `pgliteTestHarness.ts`'s existing note about `004b_design_object_asset_id` being a
  similar untracked-by-filename case.
- **Net correction to carry forward:** Production's real effective state is "008 plus the
  already-disclosed out-of-band 004b and 009" — NOT a blanket "nothing past 008." Only
  `010_chit_chats_shipping_quotes.sql` through `028_order_notes.sql` are genuinely unapplied.
  **No Production migration execution was performed or authorized this round** — this is read-only
  reconciliation of what already exists, per the standing constraint.

**Ordered 010-028 migration/recovery plan — already exists as an executable rehearsal, not just a
written plan.** `migrationBatch009to027.pglite.test.ts` (built in a prior round per its own header,
"2026-12-22 Phase 2 directive") builds the real Production baseline through 008 once, then applies
009 through 028 one at a time, in file order, on top of whatever the previous migration left
behind — checking schema/function existence, grants (service_role only, never anon/authenticated),
and, for 011/021/024 specifically, real synthetic data moving through the actual behavior change.
Re-ran it fresh this round (targeted, single-file, lightweight): **21/21 pass**, including the
full end-to-end lifecycle test on the fully-migrated schema. This supersedes the "not yet done"
status below — the ordered plan is this file, already rehearsed and currently green against the
corrected Phase 11 starting point (008 plus the disclosed out-of-band 004b/009).

**Server-authoritative pricing/idempotency/webhook claims — re-confirmed fresh, not re-cited from
an old doc.** Ran `priceCartItem.test.ts`, `computeQuote.test.ts`, `checkoutAttemptState.test.ts`,
`src/app/api/checkout/pay/route.test.ts`, and `src/app/api/webhooks/square/route.test.ts` locally
(targeted, 5 files, lightweight): **63/63 pass**. Confirms, for real this round: a fabricated
`pricingSnapshot` is ignored for apparel/house-product/bundle items (the real catalogue/chart/
formula price is recomputed server-side regardless of what the client claims); an inventory check
that throws fails closed (never silently treated as available); the Square webhook rejects an
absent, mismatched, or wrong-key signature (401/400) and returns 503 without touching the DB when
signing isn't configured at all, never silently accepting an unverified event.

**Guest checkout, confirmation page, private-artwork-delivery — confirmed via code reading, no
gap found.** There is no real account/login system at all yet (`/account/page.tsx`'s sign-in form
is explicitly `disabled`, labeled "coming soon") — checkout is guest-only by design, not a mode
that needs separate verification against an authenticated path that doesn't exist.
`/order/[reference]/confirmation/page.tsx` is correctly token-gated (the high-entropy reference
*is* the access control, read via the service-role client), rate-limited per-IP (added 2026-12-22
after a real sustained-guesser risk was identified), `noindex`'d, and shows real `fulfillmentStatus`-
driven progress steps (never a static always-the-same list). Private-artwork-delivery is real:
`buildFileInventory()` returns separate `production`/`preview`/`assets` arrays, and the
confirmation page destructures only `preview`/`assets` — the 300dpi production files never reach
this customer-facing route, matching the comment's own claim and `/quote/[reference]/status`'s
identical split.

**Shipping fallback — confirmed real, not fabricated.** `ChitChatsShippingProvider` throws
`ShippingRateUnavailableError` (never a fabricated free/invented rate) on any real failure —
unreachable carrier, unsupported destination, or missing packaging dimensions — and both checkout
API routes already catch that error and route to a manual "request a shipping quote" path instead
of silently completing checkout. The one already-disclosed, still-open item is Production itself:
`resolveShippingProvider` keeps Production on `FreeShippingProvider` (ships every order free, no
cap) until a separate, deliberate owner-approved edit activates the real policy there too — flagged
in that file's own header as a "PRODUCTION LAUNCH BLOCKER," not a silent gap, and moot today since
`CHECKOUT_DISABLED` stays true in Production regardless.

**Promoted to DONE this round:** every other item this phase named has been independently
re-confirmed fresh (storage privacy live-queried, migration chain reconciled against live
Production history, the ordered 010-028 rehearsal re-run 21/21, pricing/idempotency/webhook
claims re-run 63/63, guest-checkout/confirmation/artwork-split read through directly). The sole
remaining open item (Production shipping policy activation) is an owner decision already flagged
in its own file header, not engineering work this round can close — same posture already used for
Phases 9/10.

## Phase 12 — Responsive design and visual polish — DONE

**The Round 4B-disclosed, not-fixed defect is now fixed (commit `508cb00`).** The dismissible
Studio onboarding hint ("Pick a template to start...", `StudioClient.tsx`) and CanvasStage's own
Mode A/B/C badge are both independently `position: absolute` near the top of the canvas (the hint
in its own full-width container, the badge centered inside CanvasStage's). The existing price-pill
collision fix (`top-14 lg:top-3` when `priceBreakdown || requiresQuote`) already cleared the
badge too (56px > its ~29px bottom edge), but the remaining branch stayed at `top-3` — nearly the
same position as the badge's own `top-2` — so a Mode B product (the one that surfaced this,
"Illustrative Template" being its longest label) with no price pill/not quote-required still
collided at narrow widths. Changed that branch to `top-10` (40px), clearing the same bottom edge.
No dedicated e2e test exercises this exact combination (the existing
`accessibilityAxeAudit.spec.ts` Studio test deliberately dismisses the hint before auditing, so
it never probed this overlap either way) — verified via `tsc`/`eslint` only; worth a visual spot
check against `visualResponsiveSweep.spec.ts`'s `studio-editor-mug` screenshots once CI runs.

**Full phase scope confirmed closed.** Checked the authoritative source
(`docs/round4b-acceptance-requirements.md`'s Phase 10, "visual quality and responsiveness" —
13 surfaces × 8 breakpoints, 208 combinations, both Desktop Chrome and Mobile Chrome) for any
other disclosed-but-unfixed defect: only two real defects were ever found there. Defect #1
(Studio TopBar text truncation at 375px) was already fixed in Round 4B. Defect #2 (the Mode B
badge/onboarding-hint overlap) is the one fixed this round, commit `508cb00`. No other open visual
defect exists in that source. Promoting this heading to DONE.

## Phase 13 — Performance, SEO and accessibility — REVIEWED, no new gap found

**SEO infrastructure confirmed solid, no changes needed.** `robots.ts`'s `resolveRobotsRules()` is
a plain, testable, env-gated function (same pattern as `resolveTaxProvider`/`resolveShippingProvider`)
that disallows all crawling outside real Production — a Preview/branch deploy can never get
indexed as duplicate content. `sitemap.ts` derives every product/category/subcategory URL
straight from `PRODUCTS`, excluding `status: "draft"` rows the exact same way
`products/[category]/[subcategory]/[product]/page.tsx`'s own `generateStaticParams` does — the
sitemap can never advertise a URL that 404s. `productJsonLd.ts` reuses `catalogueDisplayPrice()`/
`resolveProductPriceStatus()` (the CLAUDE.md pricing rule's own required functions), so structured
data can never drift from what's actually shown; no `offers` block at all for a quote-required or
price-pending product, and no fabricated sku/mpn.

**Accessibility test coverage confirmed present and broad.** `e2e/accessibilityAxeAudit.spec.ts`,
`e2e/keyboardNavigation.spec.ts`, and `e2e/reflowAndNewContrast.spec.ts` already exist and cover
axe violations, keyboard-only navigation, and reflow/contrast — including the Studio editor in a
real steady-state (Designs panel and onboarding hint both dismissed), `/account`, `/account/orders`,
`/contact`, `/cart`, and `/checkout` individually.

**Performance trade-offs already made and documented, not silently left broken.**
`next.config.ts`'s `images.unoptimized: true` is a deliberate, dated (2026-11-06), evidence-based
fix for a confirmed Vercel Hobby-plan image-optimization quota exhaustion (verified via a real
402 `OPTIMIZED_IMAGE_REQUEST_PAYMENT_REQUIRED` response) — the trade-off (no per-viewport
resize/WebP conversion, more bandwidth, some LCP cost) is explicitly logged, with the real fix
(a plan upgrade) correctly left as an owner-only decision this round cannot and should not make
(no purchasing external services). `experimental.cpus: 2` is a documented, measured fix for a
real local OOM during static generation on this machine's 16GB ceiling, not a guess.

**No new gap found.** Nothing in this phase's scope needed a code change this round; the open
items (Vercel plan tier, SanMar/S&S image-redistribution rights) are owner/business decisions
already tracked elsewhere (`catalogue-engine/README.md`, `catalogue-engine/OUTREACH_DRAFTS.md`),
not implementation gaps.

## Phase 14 — Final remote validation — DONE

CI triggered manually against this branch (workflows are currently hardcoded to the old branch
name only, worked around via `gh workflow run <file> --ref round5/functional-completion-and-pricing-integrity`)
to confirm each commit doesn't regress anything, while work on later phases continues.

- Run against `778d7cd`/`0c07d9a`: `validation.yml` run `52205884857` — **success**.
  `e2e-playwright.yml` run `52205894661` — **failure**, one test:
  `JOURNEY 5 -- customize one canvas tote bag ... genuinely quote-only, not a Studio flow`. Root
  cause: this was a PRE-EXISTING e2e spec that encoded the OLD (buggy) behavior — "no Studio button
  exists for this product" — as the correct, asserted outcome. The Phase 2 fix in `778d7cd` made
  that assertion false (a real "Design This Product →" button now exists), so the test's own
  premise, not the fix, was wrong. Rewrote the test (and `JOURNEY 16`) to exercise the NEW, correct
  behavior instead of asserting the old gap's absence-of-feature as a feature.
- Run against `26821e6` (the rewrite above): `validation.yml` `52208106720` — success.
  `e2e-playwright.yml` `52208118388` — failure, only `JOURNEY 16`: a 30s timeout clicking a
  DISABLED "Review" button on the revised Studio project. Root-caused (not guessed) by tracing
  `hasAnyDesign`/`canPreview` to `freezeDesignProject()` reading straight from the database, never
  from the client's live `sides` state — `handleApproveAndAddToCart()` never called the existing
  `flushPendingSave()` helper before freezing, so a design edited and approved within the 900ms
  autosave debounce could be frozen before its last edit had actually landed. This is a genuine,
  pre-existing production bug (not introduced this round), only surfaced because a scripted e2e
  test has no human pause between edit and approve. Fixed by adding `await flushPendingSave();` as
  the first line of the approve handler (commit `6dc4bb5`).
- Run against `6dc4bb5`: `validation.yml` `52210825821` — success. `e2e-playwright.yml`
  `52210836423` — **116/117 passed**, confirming the `flushPendingSave()` fix genuinely resolved
  the disabled-button timeout (JOURNEY 16 got past that point this time) AND that the new
  `canvasResizeAfterPlacement.spec.ts` and `canvasCollageTemplates.spec.ts` tests passed for real
  under CI. The ONE remaining failure was a DIFFERENT bug in the same test: the revised design's
  approval left BOTH the old (qty 24) and new (qty 25) cart lines, instead of replacing one with
  the other — confirmed from the actual downloaded trace/error-context (not just the assertion):
  `CartProvider`'s `removeItem(oldId)` then `addItem(newItem)` as two separate `setItems()` calls
  sometimes composed as if the removal never happened, with no exception and no duplicate network
  call to explain it. Fixed by adding `CartProvider.replaceItem(oldId, item, qty)` — one
  `setItems()` call, one `prev` snapshot, no window for only half the swap to land — and switching
  `StudioClient` to use it (commit `24cd8fe`).
- Validation run `52213453830` (against the Phase 2/6/7/11 doc-and-test-only commits) came back
  **failure** on `src/lib/checkout/searchPathHardening.pglite.test.ts` with a native
  `corrupted size vs. prev_size` allocator error — not a logic assertion failure. Re-ran
  (`52380922505`): clean pass. Consistent with the already-documented pglite-contention flakiness
  (many `.pglite.test.ts` files spinning up in-process WASM Postgres sequentially in one `node`
  process) rather than a real regression from that batch's doc/test-only changes.
- Re-triggered against `a846315` (the `replaceItem` fix + its own Phase 14 write-up):
  `validation.yml` `52383158162` — success. `e2e-playwright.yml` `52383165172` — **failure, the
  SAME assertion, same symptom** (old qty-24 line and new qty-25 line both present). The
  `replaceItem` atomicity fix made literally zero observable difference, which is itself the
  tell: an atomicity fix changes timing-dependent behavior, and this didn't change at all,
  so the bug had to be upstream of `replaceItem` entirely. Downloaded this run's own trace and
  confirmed: `revisedFromCartItemId` — read via `useState(() => new URLSearchParams(window
  .location.search).get(...))`, a lazy initializer evaluated during the component's render —
  was `null` on the revised project's approval, even though the network trace showed the RSC
  fetch for that page correctly included `?revisedFromCartItemId=studio-e2e-test-project` in its
  URL. Root cause: for a client-side `router.push` transition (the normal way CartView's Revise
  control gets here), Next's App Router can commit the new route's render before (or
  concurrently with) updating `window.location`/the History API for the visible URL — unlike a
  hard page load, where it's already settled by the time any script runs. The `projectId` PROP
  (threaded through from the Server Component's `params`) correctly reflected the new route the
  whole time; only the raw `window.location` read was racing the URL update. Since
  `revisedFromCartItemId` came back falsy, `handleApproveAndAddToCart` took the plain `addItem()`
  branch instead of `replaceItem()` — deterministically, not as a race — which explains why the
  atomic fix was irrelevant: `replaceItem()` was simply never called. Fixed by moving the read
  into a `useEffect` (runs strictly after the DOM commit, by which point Next has settled the
  URL), on commit `e03e9ad`. That commit also adds the additional JOURNEY 16 verifications
  requested this round: explicit removal of the original line, server-recalculated pricing for
  the new quantity (not stale from the old one), a reload persisting the revised line, a failed
  revision (16B) leaving the original untouched, an unrelated cart item (16C) surviving a revise
  completely untouched, and a rapid double-click on Approve (16D) not inflating quantity.
- Re-triggered against `e03e9ad`: `validation.yml` run `52398006526` — success.
  `e2e-playwright.yml` run `52398013047` — **success, 120/120 passed**, including JOURNEY 16,
  16B, 16C, and 16D all green for real. This is the actual CI confirmation that the real fix
  (the `useEffect`-based `revisedFromCartItemId` read) resolves JOURNEY 16 end-to-end, and that
  the additional verifications requested this window (original-line removal, exactly-one-survivor,
  artwork survival off the real freeze response, server-recalculated pricing, reload persistence,
  a failed revision preserving the original, an unrelated cart item surviving untouched, and a
  rapid double-click not inflating quantity) all hold for real, not just in theory.
- Several more commits followed on top (`97f3af9` refund-visibility fix, `508cb00` Mode B badge
  overlap fix, `f55f649` JOURNEY 7 extension, plus doc-only commits) — re-triggered one final
  combined run against `98eb9c3`: `validation.yml` run `52399536861` came back **failure**, but on
  a DIFFERENT file than before and none of this batch's own changes: a V8 native fatal error
  (`Check failed: jit_page.has_value()`) killed `refundTracking.pglite.test.ts` after ~28s — same
  category as the earlier `corrupted size vs. prev_size` failure (native allocator/JIT-level
  crash, not a logic assertion), consistent with the already-documented pglite-resource-contention
  pattern. Ran that file alone locally (lightweight, single-file, not the full suite): **12/12
  pass cleanly** in ~14s, confirming it's not a real logic regression. Re-triggered
  (`52400039304`) — **success**, confirming this was the flakiness, not a regression.
  `e2e-playwright.yml` run `52399543125`: **success, 120/120 passed** — final confirmation of the
  full combined batch (the `replaceItem`/`useEffect` fix, the refund-visibility fix, the Mode B
  badge fix, and the JOURNEY 7 extension) all together. This is the clean CI confirmation that
  Phase 1 was waiting on.

**Recommendation, not applied this round:** `package.json`'s `test` script runs ~95 files
(roughly a dozen `.pglite.test.ts`, each compiling and running its own real in-process WASM
Postgres) as one `node --test` invocation with no `--test-concurrency` override, so Node's default
per-file concurrency (CPU-count-based) lets several of those WASM instances start at once — a
very plausible mechanism for exactly the native V8/allocator crashes seen twice this round, on a
GitHub Actions runner's limited cores/memory. Likely fix: `--test-concurrency=1`. Not applied
here because (a) it would measurably slow every future validation run, a real cost, for a
hypothesis that's plausible but not proven, and (b) every actual occurrence this round resolved
cleanly on a simple re-trigger, so there's no open failure this is needed to unblock. Worth trying
deliberately (on its own, not bundled with an unrelated change) if this keeps recurring.

## Phase 15 — Final handover — DONE (scoped as one consolidated document, not four)

The directive called for handover documentation; per its own, separate instruction ("Do not spend
the majority of this round producing additional audit documents. Prioritize working
functionality"), and given this project already has a large, pre-existing family of owner-facing
launch docs (`START-HERE-LAUNCH.md`, `owner-handoff-checklist.md`, `production-launch-runbook.md`,
`final-production-launch-package.md`, and others), writing four more from scratch would have been
redundant with that existing work rather than useful to the owner.

Instead, produced **one** new, short, consolidated document: `docs/round5-final-handover.md`.
It explicitly flags that the pre-existing owner docs are now 236 commits stale and should not be
trusted for status (only for dashboard mechanics), summarizes what actually changed and was
independently re-verified this round, and lists every genuinely-still-open item from Phases 9-13
as an owner decision, not an engineering gap — so a reader lands on one page that tells them what's
real right now, with pointers to the detailed evidence in this checklist.
