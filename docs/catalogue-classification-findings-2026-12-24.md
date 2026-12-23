# Catalogue classification findings — Part 4 (2026-12-24)

## 1. The two "duplicate" products — NOT duplicates, genuinely distinct supplier styles

Traced through `catalogue-engine/src/integrations/suppliers/ssactivewear/SSActivewearConnector.ts`:
every S&S product is keyed by a unique numeric `styleID` (confirmed in the connector's own
`encodeVariantId`/`decodeVariantId` logic). The two flagged pairs:

- `core365-women-s-ultra-uvp-marina-shirt` (image stem `119459`) vs. `-2` (image stem `119326`)
- `harriton-men-s-denim-shirt` vs. `-2`

have **different image-filename style numbers** (119459 vs. 119326) and **different prices**
($68.99 vs. $65.99 for the Marina Shirt pair) despite an identical display name and colour/size
list. Since S&S's own data model keys every real catalog entry by a distinct `styleID`, two
different style numbers mean these are two genuinely separate entries in S&S's own system — not
an accidental double-import on Maple Imprint's side. This is a real-world supplier-catalog
pattern (a brand keeping an older style number live alongside a refreshed one under the same
marketing name), not a data bug.

**Resolution: no merge, no deletion.** Both remain as independent, correctly-priced, independently
identified products. Could not confirm the exact distinguishing attribute between the two style
numbers (would need a live S&S API style-detail lookup, unavailable from this environment) — if
the owner wants to know specifically what differs, that's a legitimate follow-up question for S&S
directly, not something to guess at.

## 2. Youth/toddler/infant subcategorization — NOT a bug, a deliberate and well-reasoned rule

Found the exact logic (`resolveProductType()`, same connector file): a product only routes to the
`youth-performance` subcategory when **S&S's own internal category tag ID 28 ("Youth")** is
present on that specific style — explicitly NOT based on whether the product's name contains
"Youth"/"Toddler"/"Infant". The code's own comment confirms this is deliberate: "Youth is only
routed to its own section when the underlying garment is one we already sell as apparel... a
youth apron or youth cap stays an apron/cap" — i.e., this correctly prioritizes trusting S&S's own
authoritative category tagging over guessing from product-name text, consistent with this
codebase's broader "never invent a classification from a name pattern" principle.

**What this means for the 90 "inconsistent-looking" products**: they are named "Youth"/"Toddler"/
"Infant" but S&S did not tag that specific style with category ID 28 in their own system — the
apparent inconsistency is downstream of S&S's own tagging being incomplete (plausibly: "Toddler"
and "Infant" may use a different S&S category ID than "Youth" that was never mapped, since the
code only checks for ID 28 specifically), not a Maple Imprint defect.

**Resolution: not changed.** Moving these 90 products based on a name-pattern guess would be
exactly the kind of invented classification this codebase deliberately avoids elsewhere. The
correct next step, if the owner wants fuller youth-performance coverage, is confirming the real
S&S category tag ID(s) used for "Toddler"/"Infant" specifically (a live API/account question, not
something guessable from here) and adding it to `BASE_CATEGORY_TO_PRODUCT_TYPE`'s youth check —
flagged as a possible future catalogue-engine improvement, not applied without that confirmation.
