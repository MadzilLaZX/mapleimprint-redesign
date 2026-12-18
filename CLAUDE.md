@AGENTS.md

## Design philosophy

Maple Imprint's digital experience must consistently prioritize Apple-inspired smoothness,
seamless navigation, premium simplicity, effortless interaction and exceptional performance.
Every component, page transition, hover state, scroll interaction and loading experience should
feel intentional and connected. Preserve Maple Imprint's own visual identity. Motion should
support usability and never delay customers.

## Product discovery pricing rule

All product discovery surfaces must display the genuine blank retail starting price whenever the
product can be purchased blank. Optional customization pricing is introduced on the individual
product page and calculated dynamically in the Studio. Products requiring printing must display
their actual minimum purchasable price.

Use `catalogueDisplayPrice()` (src/lib/studio/pricing.ts) wherever a listing shows a catalogue
product's price — never `product.startingPrice` raw. See `src/lib/shopOrdering.test.ts`'s "FULL
CATALOGUE AUDIT" test for the regression this protects against.
