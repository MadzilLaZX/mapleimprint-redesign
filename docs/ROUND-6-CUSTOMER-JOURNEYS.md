# Round 6 Phase 2/12 — Customer Journeys

Satisfies the Phase 12 `docs/ROUND-6-CUSTOMER-JOURNEYS.md` deliverable. This is a **delta**
document, not a full re-derivation: `docs/ROUND-5C-FINAL-REPORT.md` already contains the full,
real classification of all 40 customer journeys from `docs/ROUND-5C-REQUIREMENTS.md`, and that
work was not repeated or re-litigated this round, per this round's own "do not repeat completed
audits" instruction. This document records exactly what Round 6 Phase 2 changed on top of it, and
nothing else — read the Round 5C report first for any journey not named below.

## What changed this round

Seven journeys the Round 5C report left genuinely incomplete, or (for three of them) classified
based on a test file's existence rather than its actual executed evidence, were addressed in
Round 6 Phase 2. Full working notes are in `docs/ROUND-6-PROGRESS.md`'s Phase 2 section; this is
the summary:

| Journey | What was incomplete | Resolution |
|---|---|---|
| 1 (one blank mug) | Test stopped at "add to cart" | Extended to a full mocked purchase through to the real order confirmation page. Disclosed mock, never a real Sandbox transaction. |
| 2 (two blank mugs, qty preserved) | Same | Same resolution. |
| 8 (irregular product via Studio) | Test stopped at "Studio opens" | Extended to full purchase. **Real correction found along the way**: this product was assumed quote-only by resemblance to the engraving journeys, but tracing the actual pricing/customization code showed it genuinely is not — the test reflects the real behavior, not the original assumption. |
| 18 (mixed cart, all blank) | Test stopped at "add to cart" | Extended to full purchase. |
| 33 (mobile homepage → checkout) | Test stopped at "add to cart" | Extended to full purchase. |
| 21 (purchase blank apparel) | Appeared incomplete | **No new test needed** — an existing test already fully covers this exact journey to confirmation; documented explicitly rather than duplicated. |
| 25 (switch colours mid-design) | No real test existed at all — a genuine, total gap | New test built: a fully real, unmocked walkthrough of colour selection, image update, size/price consistency, independent cart lines per colour, and state surviving a reload, plus a second test confirming the real colour choice survives into Studio and the frozen design. **Three real bugs were found and fixed** while building this (a render bug, a route-registration-order bug, and a cart/checkout display bug) — each disclosed at the point it was fixed. |
| 35 (recover from a failed Sandbox payment) | Re-examined for accuracy | **Unchanged** — the Round 5C classification was already correct; no correction needed. |
| 36 (complete an isolated Sandbox order) | Re-examined for accuracy | **Corrected.** The prior write-up cited a test file's mere existence as evidence. The real evidence is a genuine Square Sandbox order actually placed and recorded elsewhere in this repo's history — a different mechanism than the cited test file. Reclassified against that real evidence. |
| 38 (Ottawa pickup journey) | Re-examined for accuracy | **Corrected**, same reason and same real evidence as Journey 36 — a specific genuine Sandbox order is the real evidence for this journey, not the cited test file alone. |

Every "payment" in the newly-extended tests (1, 2, 8, 18, 33) is a disclosed, mocked Square
payment — the real Next.js checkout route handler and SquarePaymentSection client code are
genuinely exercised, but no real Square account is ever invoked. This is stated plainly in each
test file's own header comment, matching this codebase's existing honesty convention.

## Also completed since: Phase 9's isolated rehearsal

Round 6 Phase 9 independently re-exercised a 15-step checkout-and-fulfillment rehearsal
(discover → customize → design approved → cart → fulfillment → server price recompute → payment
→ persistent order → confirmation → staff retrieval → artwork retrieval → fulfillment assembly →
duplicate-event handling → refund) across seven journey categories (blank purchases, customized
apparel, customized drinkware, canvas quotations, personalized engraving quotations, mixed-product
orders, Design Only quotations). **Now DONE**: nearly all of it was already covered by existing
CI-proven tests; one genuine gap (engraving quote journeys never reaching real submission) was
closed with a new spec file. A real CI workflow bug was also found and fixed along the way — see
`docs/ROUND-6-PROGRESS.md`'s Phase 9 and Phase 11 sections for the full detail, and
`docs/ROUND-6-FINAL-REPORT.md` for the round-wide reconciliation.

## What this document did NOT do

It did not re-derive, re-test, or re-classify any of the other 33 journeys from the original 40 —
their Round 5C classification stands unchanged. It does not supersede
`docs/ROUND-5C-FINAL-REPORT.md`; it supplements it.
