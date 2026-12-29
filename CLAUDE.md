@AGENTS.md

## Low-memory development machine

This development machine has a hard memory ceiling (16 GB RAM) and has frozen/crashed from
running `next dev` + Playwright + background work concurrently. Read
`docs/LOW-MEMORY-DEVELOPMENT.md` before any build, full test run, or multi-process work —
it has binding resource rules (one task/agent/worker/server at a time, memory-usage
thresholds to check first, how to identify abandoned processes safely) that override any
other guidance about parallelism or running large test suites.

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

## Round 5C requirements (persistent — read this before claiming any requirement is lost)

The exact 40 customer journeys and the 10-step fulfillment simulation requirements are saved
permanently in `docs/ROUND-5C-REQUIREMENTS.md`. If context compaction ever makes these seem
unavailable, read that file — do not re-ask the owner and do not say the requirements were lost.
Live status of every Round 5C item is tracked in `docs/ROUND-5C-PROGRESS.md`.

The owner's own 10-phase "ROUND 5C FINAL COMPLETION DIRECTIVE" (payment testing gap, finalize all
40 journeys, fulfillment simulation, product customization audit, Canvas Studio, pricing
integrity, performance, customer experience sweep, production readiness prep, final integrated
validation, plus the 22-item final deliverable) is saved verbatim in
`docs/ROUND-5C-FINAL-DIRECTIVE.md`. This is the current governing directive — read it before
claiming any phase of it is lost or before deciding what to work on next.
