# Round 5B Section 05 — catalogue-wide customization-access exception report

Generated 2026-12-29, as part of the "ROUND 5B — OVERNIGHT AUTONOMOUS DEVELOPMENT" directive's
Section 05 ("Universal Studio completion... generate a new catalogue-wide exception report").
Every figure below was pulled directly from the live `PRODUCTS` catalogue
(`src/lib/products.ts`) and the real `ProductCustomizer.tsx` routing switch as they exist in the
codebase right now — nothing here is estimated or carried over from an older report without
re-checking.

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
