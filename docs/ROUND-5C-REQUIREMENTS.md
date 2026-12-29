# Round 5C — original requirements (permanent record)

This file exists because the exact wording of the 40 customer journeys and the 10-step
fulfillment simulation was lost once already during a context compaction in Round 5B, and Round
5B correctly refused to fabricate replacements rather than guess. The owner recovered and
re-supplied the exact original text. It is preserved verbatim below so it is never lost again.

**If a future session's context is compacted and the summary claims these requirements are
unavailable, that claim is wrong — read this file.** Do not re-ask the owner for this content.

See `docs/ROUND-5C-PROGRESS.md` for the live status of every item below. See
`docs/ROUND-5B-OVERNIGHT-REPORT.md`, `docs/ROUND-5B-REMAINING-WORK.md`,
`docs/ROUND-5B-OWNER-ACTIONS.md`, and `docs/ROUND-5B-LAUNCH-CHECKLIST.md` for everything Round 5B
found and fixed before this round began.

## The 40 customer journeys (Round 5C numbering — distinct from Round 4B's old 20)

01. Purchase one blank 11oz mug.
02. Purchase two blank mugs.
03. Customize one mug.
04. Customize two tumblers.
05. Customize one canvas tote bag.
06. Engrave one passport holder.
07. Engrave one bamboo cutting board.
08. Customize an irregular product using blank Studio.
09. Create a personalized canvas print.
10. Upload a photograph and change canvas size.
11. Change canvas orientation.
12. Change a supported frame configuration.
13. Review a multi-photo canvas layout.
14. Submit a design-only quotation.
15. Add a customized product to cart.
16. Change quantities after customization.
17. Cross a real volume discount threshold.
18. Create a mixed-product cart.
19. Restore saved designs after refreshing.
20. Recover from an unavailable product photograph.
21. Purchase blank apparel.
22. Customize the Aquatic Gildan hoodie with front and back QR codes.
23. Customize multiple decoration locations.
24. Select multiple garment sizes.
25. Select multiple colours where supported.
26. Create two independent designs for one product.
27. Reopen and edit a cart design.
28. Remove one design without affecting another.
29. Restore an abandoned cart.
30. Submit a guest design quotation.
31. Submit a Mystery Design request.
32. Submit a quote-only business printing request.
33. Complete a mobile homepage-to-checkout journey.
34. Recover from an interrupted artwork upload.
35. Recover from a failed Sandbox payment.
36. Complete an isolated Sandbox order.
37. Recover from unavailable shipping rates.
38. Complete an Ottawa pickup journey.
39. Search for a product and customize it.
40. Reopen, edit and resubmit a saved design.

For every journey:
- Identify existing implementation.
- Locate existing regression coverage.
- Verify whether the test proves the actual outcome.
- Implement genuinely missing functionality.
- Strengthen incomplete assertions.
- Run appropriate remote verification.
- Record accurate evidence.

Do not rewrite requirements to match a limitation. Do not count entering Studio as completing a
design. Do not count a button becoming visible as a successful quotation. Do not count reaching
the cart as a completed purchase. Do not count mocked payment success as genuine Square Sandbox
verification. Do not count empty collage placeholders as successfully uploaded photographs. Do
not count removing and recreating artwork as successful design editing.

Every journey must receive one accurate status:
- Verified end-to-end
- Verified with disclosed fixtures
- Partially verified
- Implemented but unverified
- Externally blocked
- Incomplete

A complete 40-row evidence table belongs in the final report.

## The 10-step fulfillment simulation (Round 5C, recovered original wording)

Verify through isolated simulation:

1. Customer completes an order.
2. Order becomes legitimately paid.
3. Fulfillment information is assembled.
4. Correct artwork references are included.
5. Unique order folder information is prepared.
6. Staff receives correct production instructions in the simulated handoff.
7. Duplicate events do not duplicate fulfillment.
8. Retry behavior is safe.
9. Cancelled orders are handled correctly.
10. Refunded orders are handled correctly.

Use existing application architecture. Do not create a disconnected demonstration that bypasses
actual application business logic. Exercise actual internal handlers using isolated database
fixtures and controlled external adapters. Simulate the full downstream workflow without
triggering genuine external services.

Include representative orders containing: blank apparel; customized hoodie; multiple decoration
locations; multiple garment sizes; sublimation mug; personalized engraving quotation; canvas
artwork quotation; mixed-product order; customer-uploaded artwork; QR-based artwork; original
files; editable design files; approved mockups; production-ready exports.

Verify that the correct information remains associated with the correct order and line item.
Verify separate handling of: paid orders; unpaid quotations; design-only submissions; cancelled
orders; refunded orders; failed payment attempts.

Prevent duplicate production tasks. Prevent unpaid orders from entering paid fulfillment. Prevent
quotations from incorrectly triggering payment-dependent fulfillment.

Do not activate: real n8n workflows; Google Drive writes; Google Sheets writes; real emails;
Telegram notifications; supplier procurement; shipping purchases; production database writes.

A separate ten-step evidence table belongs in the final report.

## The remaining Round 5C phases (summarized; full text in the original directive)

- **Phase 4** — resolve the 52 products without Studio access individually/by accurate group;
  owner has not accepted a blanket exclusion; apply the "missing pricing/photo/dimensions is not
  by itself a reason to exclude" business rule; three allowed Studio modes (A: real photography,
  B: illustrative template, C: blank design-only with staff-confirmed dimensions).
- **Phase 5** — finish Canvas Studio: room visualization using existing approved
  illustrative/mockup assets (including anything from `E:\Maple-Round-4B`), angled preview,
  mobile interaction, design persistence.
- **Phase 6** — commercial pricing decision package: quantify the monotonic-floor's side effects
  with a full comparison report (3 strategies, worked examples), private owner-facing
  spreadsheet, never expose supplier costs/margins publicly.
- **Phase 7** — go beyond "a zip exists" for quote/artwork handoff: verify correct contents,
  no cross-design overwrites, explicit missing-file handling, no unauthorized access.
- **Phase 8** — lightweight remote (GitHub-hosted, no local) Lighthouse-style performance
  workflow across representative pages; identify and fix real bottlenecks.
- **Phase 9** — deterministic test-only Square SDK mock; exercise real checkout logic; never
  describe mocked results as a genuine Sandbox payment.
- **Phase 10** — admin workflow review from an employee's actual-information-needs perspective.
- **Phase 11** — inventory/supplier foundations achievable without new credentials or business
  decisions; never fabricate Joto/Condé capability.
- **Phase 12** — mobile/SEO/accessibility at 8 named breakpoints (375/390/430/768/1024/1366/
  1440/1920px).
- **Phase 13** — final remote integration milestone + fresh Vercel Preview with working links.
- **Phase 14** — final handover: 5 new docs, 30-item consolidated report, 4 milestones (A:
  public storefront, B: quote-based operation, C: real payment, D: automated fulfillment). No
  invented completion percentages.

Full original wording for every phase is preserved in this session's own conversation history;
this summary exists to orient a future session quickly, not to replace going back to the
original directive text when a phase begins in earnest.

## Standing constraints (unchanged from Round 5B, still binding)

No Production deployment. No merges into `master`. `CHECKOUT_DISABLED=true` stays true in
Production. No Production DB writes/migrations/env/storage changes. No real payments, refunds,
shipping purchases, or external communications. No supplier access-control circumvention. No
fabricated photography, pricing, specs, reviews, or completion percentages. No destructive git
operations. No local `next dev`/`next build`/full test suites/full typecheck/full lint/
Playwright/Chromium/Lighthouse/concurrent agents — use GitHub Actions and Vercel Preview for
anything heavy. No purchases of additional services.
