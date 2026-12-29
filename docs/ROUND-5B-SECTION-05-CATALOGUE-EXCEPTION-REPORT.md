# Round 5B Section 05 — catalogue-wide customization-access exception report

Generated 2026-12-29, as part of the "ROUND 5B — OVERNIGHT AUTONOMOUS DEVELOPMENT" directive's
Section 05 ("Universal Studio completion... generate a new catalogue-wide exception report").
Every figure below was pulled directly from the live `PRODUCTS` catalogue
(`src/lib/products.ts`) and the real `ProductCustomizer.tsx` routing switch as they exist in the
codebase right now — nothing here is estimated or carried over from an older report without
re-checking.

**UPDATED 2026-12-30 (Round 5C Final Completion Directive, Phase 4 — "update the missing-
photography and customization exception reports"):** the finding below ("52 products with zero
Studio access") described a gap that this round's own Phase 4 work closed. See "## 2026-12-30
update" near the end of this file for the current, correct state — kept below unedited as the
historical record of what prompted that work, per this report's own stated method of never
carrying a figure forward without re-checking it.

## Method

`ProductCustomizer.tsx` routes every product to exactly one configurator component, keyed by
`product.houseProductKind`. Checked every distinct component that switch can reach for whether it
actually offers in-browser design/upload access (a live route into Maple Studio) or is
quote/contact-only by design (confirmed by reading each component's own source, not inferred from
its name).

## Finding: two houseProductKind values have no Studio access at all, by deliberate design

| `houseProductKind` | Live product count | Component | Studio access |
|---|---|---|---|
| `price-list` | **50** | `PriceListConfigurator` | **None** — own doc comment: *"there's no Studio template or server-side checkout pricing for these yet, so they're ordered by quote"* |
| `quote-only` | **2** | `QuoteOnlyConfigurator` | **None** — own code comment: *"No Studio design exists for this path (that's the whole reason this component exists)"* |

**Total: 52 live, purchasable products with zero in-browser customization capability.** A
customer buying any of these must submit their own artwork entirely out-of-band via the
quote/contact flow — there is no "Design This Product" or "Customize This Product" entry point
anywhere on these 52 product pages. This is explicit, intentional, disclosed-in-code scope (both
components' own comments frame it as a known future gap, "not yet," not an oversight), not a bug
introduced this round — flagged here because Section 05 asks specifically for exactly this kind
of catalogue-wide gap to be surfaced, not because it's new.

### The 50 `price-list` products by subcategory

Pulled from the client's own printed price-list catalogue
(`src/lib/houseProducts/printCatalogue.ts`), spanning 22 subcategories:

| Subcategory | Count |
|---|---|
| stationery | 9 |
| brochures-flyers | 5 |
| marketing-cards-handouts | 5 |
| restaurant-menus | 4 |
| wedding-stationery | 4 |
| sheets | 3 |
| indoor-signs | 3 |
| inserts-tags | 2 |
| business-cards | 1 |
| postcards | 1 |
| invitations | 1 |
| greeting-cards | 1 |
| seal-labels | 1 |
| tickets | 1 |
| certificates-awards | 1 |
| calendars | 1 |
| die-cut | 1 |
| roll-labels | 1 |
| vinyl-banners | 1 |
| outdoor-signs | 1 |
| decals | 1 |
| t-shirts | 1 |
| mugs | 1 |

(The last two rows — one `t-shirts` and one `mugs` product under `price-list` — looked odd at
first (every other t-shirt/mug in the catalogue is a normal chart-priced apparel/drinkware
product with full Studio access), but checked and resolved: they're `custom-cotton-t-shirts`
and `custom-ceramic-mugs`, the client's own generic flat-rate bulk screen-printing/mug-decorating
service listings, sitting alongside 298 other, individually-selectable branded t-shirts and 18
other branded mugs respectively. Not a mis-categorization silently denying Studio access to an
otherwise-ordinary product — a deliberately distinct "bulk run, in-house decorating capacity"
listing that genuinely has no single supplier SKU/print-chart to attach a Studio session to.)

### The 2 `quote-only` products

- `product-labels-sheets` (Product Labels (Sheets), `stickers-labels/sheets`)
- `photo-panels` (Photo Panels, `gifts-promo/photo-panels`)

## Confirmed: every other live houseProductKind has real Studio access

Checked the actual component file for every remaining `houseProductKind` the switch reaches —
each one calls into Studio (verified by a direct grep for "studio"/"Studio" references, 10–21
hits per file, confirmed not just comments by spot-reading each): `StickerConfigurator`,
`LabelConfigurator`, `PosterConfigurator`, `DrinkwareConfigurator`, `PromoConfigurator`,
`SignConfigurator`, `PackagingConfigurator`, `BannerConfigurator`, `PaperProductConfigurator`,
`BundleConfigurator`, `CanvasPrintConfigurator`, `EngravingConfigurator`, and the default
(`houseProductKind` unset — 1,833 of the catalogue's 1,909 live products, the bulk of it)
`ApparelCustomizer`, including its `quoteOnly` branch for apparel-capability products with no
print-cost chart (the 94 live bag-ish products, Round 5 Phase 2's fix — re-confirmed this phase,
see `docs/ROUND-5B-OVERNIGHT-EXECUTION.md` Phase 05).

## Already covered elsewhere — not repeated in full here

- **18 live `engraving-` products with unverified physical dimensions** — fixed this phase
  (honest design-only quality message instead of a fabricated PPI claim). See
  `docs/ROUND-5B-OVERNIGHT-EXECUTION.md` Phase 05.
- **28 draft `personalized-engraving` products** — correctly blocked behind `status: "draft"`
  pending owner physical-sample approval; already covered by
  `docs/reports/engraving-draft-catalogue-status.xlsx` (Round 4B Phase 6) and
  `src/lib/studio/engravingCustomization.test.ts`'s own "REAL CATALOGUE AUDIT" test.

## Not investigated this phase

- Whether the 50 price-list products' quote flow is itself fully functional end-to-end (this
  report only confirms the absence of Studio access, which is by design — not whether the
  quote-submission alternative path has its own defects).

## 2026-12-30 update — the gap above is now closed (Round 5C Final Completion Directive, Phase 4)

The finding above ("52 live products with zero Studio access... explicit, intentional, disclosed
scope") described the real state as of 2026-12-29, but the owner's Round 5C Final Completion
Directive rejected leaving it that way and asked for the correct route to be implemented wherever
customization is genuinely appropriate. All 52 now have one. Per-product-kind breakdown, against
the directive's own required fields:

| Field | `price-list` (50 products) | `quote-only` (2 products) |
|---|---|---|
| Current customization capability | Real Studio entry point: `PriceListConfigurator.tsx`'s new "Design Your [Product] →" primary CTA | Same, via `QuoteOnlyConfigurator.tsx` |
| Reason for the ORIGINAL exclusion | No Studio template existed for these subcategories, and no server-side checkout price exists for this catalogue at all (own prior code comment: "there's no Studio template or server-side checkout pricing for these yet") | Same -- "No Studio design exists for this path (that's the whole reason this component exists)" |
| Whether customization is appropriate | Yes -- every one of these is a real, owner-priced, publishable print product a customer would reasonably want to personalize before ordering | Yes, same reasoning |
| Verified photographic reference? | No -- none of these subcategories have real per-product photography of a customer's own design applied to the physical item | No |
| Verified illustrative template? | **Yes** -- the new generic `"sheet"` Studio family (`productDecorationProfile.ts`) renders a real, schematic flat-sheet view (`SHEET_FRONT_FLAT`/`SHEET_BACK_FLAT`) sized from the product's own real, parsed `printSpecs.size` (`parsePrintSpecsSizeIn()`), not a fabricated or guessed dimension -- same honest-schematic approach (B) every other flat print piece (business cards, postcards, flyers, posters) already uses | Uses the same family/schematic approach appropriate to each product's own category |
| Design Only mode appropriate? | Not needed -- approach B (illustrative template) applies cleanly; "Back" is marked `REVIEW_REQUIRED` (staff confirms before production) rather than a fabricated auto-orderable claim | Same |
| Owner approval required? | No new approval needed -- these are already-live, already-published, owner-priced products; only the CHECKOUT PATH was missing, not publication status | Same |

**What was actually implemented** (full detail in `docs/ROUND-5C-PROGRESS.md`'s "Phase 4 — the 52
products without Studio" section, commit `7e1b2a2` + follow-ups): the new `"sheet"` family for the
8 previously-unmapped price-list subcategories; a real pre-existing bug fix (`VARIABLE_SIZE_
LOCATIONS` was missing several flat-print location ids, silently ignoring per-order size
overrides); `PriceListConfigurator.tsx`/`QuoteOnlyConfigurator.tsx` both now offer the real Studio
entry point; routes with `pricingSnapshot: null` correctly send the finished design to Request a
Quote (never a fabricated checkout price, consistent with this file's own "Confirmed: every other
`houseProductKind` has real Studio access" section's established pattern). `e2e/
priceListStudioAccess.spec.ts` (now 5 tests, including the full design → Review → Approve →
`/contact?type=quote` journey) is CI-confirmed green on both Desktop and Mobile Chrome (most
recently re-confirmed this round in run `52622109820`).

**Two genuinely NOT-yet-fully-verified exceptions**, carried forward honestly rather than claimed
closed:
- `retractable-banners`/`yard-signs`/`foam-board-signs` (signs-banners, real "banner" family) and
  `custom-cotton-t-shirts`/`custom-ceramic-mugs` (tee/mug families) have no parseable
  `printSpecs.size` to derive a real per-product override from, so they fall back to their
  family's existing fixed/customer-chosen-size default -- the SAME behavior these 5 products had
  before this phase, not a regression, but also not individually re-verified beyond confirming the
  Studio entry button itself appears.
- No draft-gated product was activated by this work -- the 28 draft `personalized-engraving`
  products and every other `status: "draft"` product remain exactly as blocked as before (confirmed
  by `engravingCustomization.test.ts`'s own "REAL CATALOGUE AUDIT" test, unaffected by this phase).
