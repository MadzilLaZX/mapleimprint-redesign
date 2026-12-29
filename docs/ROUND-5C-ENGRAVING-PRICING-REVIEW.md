# Engraving pricing — private owner review

Generated this round alongside the engraving quote-routing decision (see
`docs/ROUND-5C-PROGRESS.md`'s Directive Phase 2 section for the full reasoning). This is a
snapshot of the real, currently-live catalogue data only — nothing here is fabricated or
estimated; every figure is read directly from the actual product records
(`src/lib/houseProducts/jotoGiftsCatalog.ts`). Prices are unchanged by this round's work: the
quote-routing decision only changed how a design is *submitted* (Request a Quote vs. instant
cart), never what the item is priced at.

## Personalized-engraving category (`categorySlug: "personalized-engraving"`)

These 9 are the ones actually affected by this round's decision: Approve now routes through
Request a Quote instead of the cart, per the owner's confirmation that this should match the
original Round 5C requirement ("personalized engraving quotation"). The flat per-item price below
is still computed and carried into every quote/design record unchanged — nothing here was deleted,
only the submission path.

| Product | Slug | Subcategory | Pack price (CAD) |
|---|---|---|---|
| Engravable Leatherette Passport Holder 14.5 x 21cm — Pack of 5 | `engraving-leather-passport-holder-pack-5` | business-gifts | $54.75 |
| Engravable Wine Bottle-Shaped Bamboo Cutting Board 13" x 7" — Pack of 5 | `engraving-bamboo-cutting-board-wine-bottle-13x7-pack-5` | kitchen-gifts | $30.88 |
| Engravable Bamboo Cutting Board 8" x 6" — Pack of 5 | `engraving-bamboo-cutting-board-8x6-pack-5` | kitchen-gifts | $38.35 |
| Engravable Bamboo Cutting Board 13.74" x 9.74" — Pack of 5 | `engraving-bamboo-cutting-board-13-74x9-74-pack-5` | kitchen-gifts | $41.60 (volume tiers to $7.59/unit at 250 units) |
| Engravable 4" Round Slate Ornament, Double-Sided — Pack of 12 | `engraving-slate-ornament-round-4in-pack-12` | ornaments | $27.30 |
| Engravable 3" Round Slate Ornament, Double-Sided — Pack of 12 | `engraving-slate-ornament-round-3in-pack-12` | ornaments | $23.24 |
| Engravable 8oz Stainless Steel Flask with PU Leather Cover — Pack of 10 | `engraving-flask-8oz-pu-cover-pack-10` | bar-gifts | $58.50 (volume tiers to $5.34/unit at 200 units) |
| Engravable Hanging Wall Slate, Rectangle 20 x 30cm — Pack of 12 | `engraving-wall-slate-rectangle-20x30cm-pack-12` | signs | $61.62 |
| Engravable Slate Photo Frame 25 x 19cm — Pack of 4 | `engraving-slate-photo-frame-25x19cm-pack-4` | home-gifts | $25.74 |

## "engraving-" slugged products in OTHER categories (not affected by this decision)

These 9 share the `engraving-` slug prefix but are catalogued under a different category, so
`isEngravingProduct()` (categorySlug-based) does not classify them as "personalized-engraving" —
each already follows its own, separate pricing/routing rule, untouched by this round:

| Product | Slug | Category / Subcategory | Pack price (CAD) | Existing routing |
|---|---|---|---|---|
| 10oz Powder-Coated Stainless Steel Engraving Mug — Pack of 5 | `engraving-stainless-mug-10oz-pack-5` | drinkware / engraved-personalized | $68.45 (to $12.49/unit at 50) | Already quote-routed (drinkwareConfigFor) |
| 20oz Powder-Coated Stainless Steel Engraving Tumbler with Straw — Pack of 5 | `engraving-skinny-tumbler-20oz-straw-pack-5` | drinkware / engraved-personalized | $60.95 (to $11.13/unit at 50) | Already quote-routed (drinkwareConfigFor) |
| 40oz Powder-Coated Stainless Steel Engraving Travel Tumbler with Straw — Pack of 5 | `engraving-travel-tumbler-40oz-straw-pack-5` | drinkware / engraved-personalized | $79.69 | Already quote-routed (drinkwareConfigFor) |
| 22oz Powder-Coated Engraving Flask with Wide Mouth, Straw, Lid & Handle — Pack of 5 | `engraving-flask-22oz-straw-lid-handle-pack-5` | drinkware / engraved-personalized | $65.65 (to $11.98/unit at 50) | Already quote-routed (drinkwareConfigFor) |
| 12oz Powder-Coated Stainless Steel Engraving Wine Cup — Pack of 5 | `engraving-wine-cup-12oz-stainless` | drinkware / engraved-personalized | $68.69 | Already quote-routed (drinkwareConfigFor) |
| Engravable Marble & Wood Coaster, Round or Square — Pack of 4 | `engraving-marble-wood-coaster-round-square-pack-4` | gifts-promo / coasters | $25.99 | Separate gifts-promo pricing path |
| Engravable Marble & Wood Coaster, Hexagon or Square — Pack of 4 | `engraving-marble-wood-coaster-hexagon-square-pack-4` | gifts-promo / coasters | $19.50 | Separate gifts-promo pricing path |
| Engravable PU Leather Notebook — Pack of 5 | `engraving-pu-leather-notebook-pack-5` | gifts-promo / stationery | $54.75 (to $9.13/unit at 50) | Separate gifts-promo pricing path |
| Engravable Wire-Bound Plywood Cover Notebook A5 — Pack of 6 | `engraving-wiro-plywood-notebook-a5-pack-6` | gifts-promo / stationery | $54.84 (to $7.92/unit at 48) | Separate gifts-promo pricing path |

## Draft (unpublished) engraving products

28 additional "personalized-engraving" products exist in `src/lib/houseProducts/engravingCatalogDraft.ts`
with their own owner-set `startingPrice` figures, but remain `status: "draft"` — not publicly
listed, blocked pending physical-sample approval, and entirely unaffected by this round's
quote-routing change (they already cannot reach checkout or quote at all while draft). See
`docs/reports/engraving-draft-catalogue-status.xlsx`/`.csv` (Round 4B Phase 6) for that existing,
separate inventory.

## What changed this round, in one line

`src/lib/studio/engravingCustomization.ts`'s `engravingConfigFor().requiresQuote` flipped from
`false` to `true` for the `personalized-engraving` category only — wired into both
`StudioClient.tsx` (client-side Approve routing) and `priceCartItem.ts` (server-side enforcement,
which also closed a separate pre-existing gap — see `docs/ROUND-5C-PROGRESS.md`). All prices,
`calculateEngravingTotalCents()`'s calculation logic, and every other category's routing are
untouched. Flipping that one field back to `false` is the single change needed to restore instant
checkout for this category in the future.
