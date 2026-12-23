# Catalogue and pricing audit — Phase 3 (2026-12-23, continued session)

## 1. The 81 no-price T-shirts (and 549 catalogue-wide) — hypothesis REFUTED with evidence

The directive's hypothesis: decoration/print-cost chart pricing is unnecessarily preventing
legitimate blank-product pricing from displaying. Tested directly against the named example
(`custom-apparel/t-shirts/adidas-men-s-blended-t-shirt`) and the full catalogue:

```
Adidas Men's Blended T-Shirt: priceTiers=null, startingPrice=null, status=price_pending
  -- but has 5 real colours, 7 real sizes, 32 real colour×size variants.
```

`catalogueDisplayPrice()`'s logic only subtracts chart cost from an EXISTING `startingPrice` — it
never manufactures unavailability out of a chart lookup. Since `startingPrice` is already `null`
for this product, the chart/decoration-pricing code is never even reached. Ran this check against
every no-price product in the catalogue (549 total: 432 `price_pending`, 117 `quote_required`) —
**zero** had a real `startingPrice` that got nulled by chart logic. **The hypothesis does not hold
anywhere in the catalogue.**

The real cause: this product's variants (colour/size combinations) come from a different,
apparently more complete part of the supplier data than its live wholesale cost does — the cost
feed had no current price for ANY of its 32 variants at the last catalogue-engine export, which is
exactly what `price_pending` is designed to mean ("a genuine supplier product in an otherwise
chart-eligible subcategory that currently has no resolvable cost... expected to shrink on its own
once a fresh supplier sync picks up current pricing"). This is a live-data gap, not an application
defect — re-running catalogue-engine's sync against current supplier data is the actual fix, not a
code change.

## 2. Duplicate products found (new this round)

Checked for products sharing an identical name within the same category/subcategory (a proxy for
accidental duplicate catalogue entries). Found 4; two distinguish themselves on closer inspection:

- **Likely coincidental, not duplicates**: "Unisex Triblend T-Shirt" (Next Level vs. Threadfast
  Apparel) and "Discontinued ATC™ Lifestyle Fleece 1/2 Zip Sweatshirt" — different brands, generic
  styling names that legitimately collide. Not flagged further.
- **Genuinely worth a second look**: `core365-women-s-ultra-uvp-marina-shirt` and its `-2`-suffixed
  twin — same brand (CORE365), identical name, identical colour list and sizes, but **different
  prices ($68.99 vs $65.99) and different underlying supplier image SKUs** (119459 vs 119326).
  Same pattern for `harriton-men-s-denim-shirt` / `-2`. These could be two genuinely distinct
  supplier style numbers that happen to share an identical product name (common when a supplier
  revises a style and keeps the old number live alongside the new one), or a genuine accidental
  double-import. **Not resolved here** — this needs either a live S&S style-number lookup (not
  reachable from this environment) or the owner's own judgment call; flagging for review rather
  than guessing or merging them.

## 3. Youth/toddler/infant subcategorization — a real, unresolved inconsistency

`youth-performance` (46 products) is NOT scoped narrowly to athletic-performance wear — it already
contains plain items like "Youth Triblend Tee" and "Youth Jersey Long Sleeve Tee." Yet **90 other**
youth/toddler/infant-named products (e.g., "Youth Pro-Lock Performance T-Shirt," "Toddler Jersey
Tee," "Infant Fleece Bodysuit") sit inside the ordinary `t-shirts`/`hoodies-sweatshirts`
subcategories instead. There's no documented rule distinguishing which youth items go where, and
the pattern looks inconsistent rather than intentional (e.g., "Youth Pro-Lock Performance Polo"
→ `youth-performance`, but the near-identically-named "Youth Pro-Lock Performance T-Shirt"
→ plain `t-shirts`).

**Not fixed this round** — this is a catalogue-engine category-assignment rule question, not a
one-line fix: moving 90 products based on a guessed rule risks introducing a different
inconsistency rather than resolving this one, and the directive explicitly says not to invent
product classifications. Documenting the exact count and pattern for a deliberate rule decision
(either "youth-performance is a real, fully-populated bucket — migrate all 90 in" or "the
subcategory split is working as intended and T-shirts simply also carry youth sizes alongside
adult ones, same as most apparel retailers do" — this second reading is plausible and would mean
no bug exists at all, just a naming coincidence between two legitimate patterns).

## 4. Not re-run this round (already covered, no new findings expected)

`scripts/check-catalog-coverage.mjs` (duplicate routes, missing names/images, pricing-function
exceptions, decoration-profile gaps, colour/variant mismatches) was already run earlier this
session: 1,946 products, 0 errors, 73 warnings (all pre-existing no-image cases). Not repeated.
