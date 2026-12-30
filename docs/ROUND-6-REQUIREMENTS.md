# Round 6 — Final Engineering Completion and Release Acceptance (verbatim)

This is the owner's own text, pasted in full and preserved permanently so context compaction
cannot erase it, following the same pattern as `docs/ROUND-5C-FINAL-DIRECTIVE.md`. Live status
against every phase below is tracked in `docs/ROUND-6-PROGRESS.md`; read that file for "what's
actually done," not this one (this one is the fixed target, not a status report).

If a future session or context compaction makes this directive seem lost: it is not. Read this
file. Do not re-ask the owner. Do not say the requirements were lost.

---

MAPLE IMPRINT — ROUND 6
FINAL ENGINEERING COMPLETION AND RELEASE ACCEPTANCE

Continue on the existing branch:

round5/functional-completion-and-pricing-integrity

ChatGPT has independently reviewed the Round 5C final report, GitHub Actions results and recent commits.

Round 5C represents substantial progress.

However, several independently achievable engineering requirements remain unfinished.

Round 6 is dedicated to completing those requirements and preparing a genuine release candidate.

Do not restart previous work.

Do not introduce unnecessary new features.

Do not redesign successful sections.

Read the following first:

- ROUND-5C-FINAL-REPORT.md
- ROUND-5C-PROGRESS.md
- ROUND-5C-FINAL-DIRECTIVE.md
- ROUND-5B-OWNER-ACTIONS.md
- PROJECT-CONTINUITY.md
- Current migration reconciliation documents
- Current deployment and rollback documentation

Preserve this entire directive in:

docs/ROUND-6-REQUIREMENTS.md

Maintain:

docs/ROUND-6-PROGRESS.md

Update progress after every meaningful milestone.

==================================================
PHASE 1 — FIX THE CHECKOUT SERVER ERROR
==================================================

I explicitly approve fixing the missing service-role credential handling identified during Round 5C.

Investigate:

- src/lib/checkout/computeQuote.ts
- src/app/api/checkout/quote/route.ts
- Related checkout dependencies

Implement safe, controlled failure handling.

Requirements:

- No unhandled server crash.
- No sensitive configuration details exposed.
- No fabricated pricing.
- No fabricated shipping rates.
- No payment permitted without a valid authoritative quote.
- Preserve the customer's cart and designs.
- Provide a clear customer-friendly recovery message.
- Provide useful sanitized internal diagnostics.
- Return an appropriate structured API error.

IMPORTANT:

Review commit 0fdc41f.

The visual sweep currently allows generic messages including:

500 (Internal Server Error)

This could conceal unrelated checkout failures.

Remove overly broad error suppression.

Create dedicated tests for missing credentials and service failures.

Ensure the normal visual sweep exercises a functioning checkout quote path using isolated infrastructure.

Verify both successful and failed scenarios.

Do not weaken Production protections.

==================================================
PHASE 2 — COMPLETE THE SEVEN OUTSTANDING JOURNEYS
==================================================

The final report confirms:

13 fully verified.
20 verified with fixtures.
6 partially verified.
1 incomplete.

Complete the remaining engineering coverage.

Journey 1
Purchase one blank mug.

Journey 2
Purchase two blank mugs.

Journey 8
Customize an irregular product using Design Only Studio.

Journey 18
Create and complete a mixed-product cart journey.

Journey 21
Purchase blank apparel.

Journey 25
Select multiple colours where supported.

Journey 33
Complete a mobile homepage-to-checkout journey.

Extend these tests through their intended final outcomes wherever safely achievable.

For Journey 25 specifically:

- Select a real product with multiple colours.
- Change the selected colour.
- Verify the product image.
- Verify available sizes.
- Verify price differences where applicable.
- Verify Studio product configuration.
- Verify artwork preservation where appropriate.
- Verify cart colour information.
- Verify checkout colour information.
- Verify independent cart lines for different colours.
- Verify restored cart state.

Use the isolated checkout environment where appropriate.

Do not classify mocked payments as genuine Square Sandbox payments.

Reconcile Journeys 35, 36 and 38 against actual executed evidence, including the commit and environment tested.

A test file existing does not establish successful execution.

Produce a corrected 40-row journey matrix.

==================================================
PHASE 3 — ACTUALLY REVIEW THE 120 SCREENSHOTS
==================================================

Round 5C captured 120 screenshots but did not visually inspect them.

Complete the visual inspection.

Use lightweight remote-generated contact sheets and compressed previews where practical.

Inspect full-resolution regions when necessary.

Do not overload the local laptop.

Review every existing surface at:

375px
390px
430px
768px
1024px
1366px
1440px
1920px

Look for:

- Misalignment.
- Inconsistent spacing.
- Excessive whitespace.
- Overlapping elements.
- Poor typography.
- Text clipping.
- Unbalanced product cards.
- Incorrect image cropping.
- Missing photographs.
- Navigation problems.
- Mobile menu defects.
- Broken buttons.
- Confusing pricing presentation.
- Unclear customization options.
- Inconsistent loading states.
- Checkout usability problems.
- Mobile keyboard interference.
- Inaccessible controls.
- Poor contrast.
- Unexpected blank sections.

Maintain Maple Imprint's existing approved brand identity.

Premium black-led aesthetic.
Warm maple-yellow, orange and crimson accents.
Balanced off-white backgrounds.
Consistent typography.
Smooth, restrained interactions.

Implement confirmed improvements.

Provide actual before-and-after evidence.

Mark each screenshot combination as reviewed, pending or blocked.

Do not equate screenshot generation with visual inspection.

==================================================
PHASE 4 — HOMEPAGE PERFORMANCE OPTIMIZATION
==================================================

The current reported homepage baseline is:

Mobile performance 63/100.
Desktop performance 93/100.
Mobile loading time 5.5 seconds.

Improve this without upgrading any paid hosting plan.

Investigate:

- Oversized category photographs.
- Unnecessary JavaScript.
- Unused client components.
- Excessive hydration.
- Large catalogue imports.
- Animation dependencies.
- Render-blocking resources.
- Font loading.
- Duplicate image downloads.
- Incorrect image loading priority.
- Unnecessary preloads.
- Largest Contentful Paint.
- Layout shifts.
- Slow interaction readiness.

IMPORTANT:

Investigate build-time generation of optimized responsive WebP or AVIF image variants.

Where technically appropriate, use pre-generated static assets and responsive srcset/sizes to reduce network transfers without consuming additional Vercel image transformation quotas.

Preserve original high-quality source assets.

Do not overwrite originals.

Do not degrade the premium visual appearance.

Do not bypass supplier restrictions.

Do all heavy image processing remotely.

Targets where realistically achievable:

- Mobile homepage performance 90+.
- Desktop homepage performance 95+.
- Accessibility 95+.
- Meaningful improvement in LCP.
- Minimal layout shifts.

These are optimization targets, not permission to manipulate scores.

Run multiple comparable Lighthouse measurements.

Report the median before and after.

Investigate the actual cause of any remaining bottleneck.

==================================================
PHASE 5 — STUDIO PERFORMANCE AND RELIABILITY
==================================================

Round 5C did not measure the Studio pages.

Build a safe isolated measurement approach.

Measure:

- Apparel Studio.
- Drinkware Studio.
- Canvas Studio.
- Engraving Studio.
- Design Only Studio.

Use disposable test projects and isolated storage.

Do not create real customer records.

Investigate:

- Initial editor load time.
- Large artwork uploads.
- Repeated image replacements.
- Repeated Studio navigation.
- Browser memory growth.
- WebGL resource disposal.
- Canvas resource cleanup.
- Object URL cleanup.
- Autosave frequency.
- Unnecessary component rerenders.
- Mobile interaction responsiveness.
- Slow-network recovery.

Verify that switching products, changing designs and reopening saved projects do not cause continuous memory growth.

Fix genuine resource leaks.

Retain the functional 2D fallback.

==================================================
PHASE 6 — PRODUCT PHOTOGRAPHY AND DIMENSIONS
==================================================

The final report confirms that all 52 previously excluded products now have Studio access.

However, three products remain unidentified as missing photographs.

Identify them individually.

Also identify the five products using default template dimensions.

Perform a catalogue-wide reconciliation against previous photography reports.

Distinguish:

- Genuine product photography.
- Verified illustrative templates.
- Design Only mode.
- Missing photographs.
- Incorrect photographs.
- Supplier-restricted photographs.
- Missing verified dimensions.
- Incorrect product-to-image mapping.

Generate updated CSV and XLSX deliverables.

Include:

- Product name.
- Product ID.
- Category.
- Product URL.
- Studio mode.
- Current photographic reference.
- Missing asset.
- Required angle.
- Required dimensions.
- Reason for the exception.
- Recommended resolution.
- Owner action required.

Where verified assets already exist, integrate them.

Where verified dimensions already exist, apply them.

Never present guessed dimensions as production-ready specifications.

For unverified dimensions, preserve an honest quotation and staff-review workflow.

Do not activate the 28 draft engraving products.

==================================================
PHASE 7 — FINAL PRICING CONSISTENCY
==================================================

Verify actual customer-visible consistency between:

- Homepage.
- Shop.
- Search.
- Product pages.
- Studio.
- Review.
- Cart.
- Checkout.
- Order confirmation.
- Staff order information.

Pay particular attention to apparel and headwear, which the final report confirmed were not independently re-audited.

Test:

- Single quantities.
- Multiple quantities.
- Mixed garment sizes.
- Multiple colours.
- Multiple decoration locations.
- Volume thresholds.
- Revised designs.
- Existing saved carts.
- Server-side price recalculation.
- Rounded price displays.
- Tax-inclusive final totals.
- Quote-only classifications.

Preserve the approved engraving rule.

Blank engraving products remain purchasable where eligible.

Personalized engraving is quote-only.

Do not expose instant personalized engraving prices as payable amounts.

Preserve the existing engraving pricing configuration for future use.

Report any remaining commercial decisions separately.

Do not change approved pricing rates or margins.

==================================================
PHASE 8 — STAFF ORDER AND PRODUCTION HANDOFF
==================================================

Investigate the supplier-identification gap disclosed in the final report.

Determine the correct architecture for retaining supplier information on order items.

Where verified data exists, support:

- Supplier identifier.
- Supplier product reference.
- Supplier style number.
- Supplier SKU where genuinely available.
- Product name.
- Colour.
- Size.
- Quantity.
- Decoration type.
- Artwork references.
- Customer instructions.

Preserve historical order information if catalogue data changes later.

Use authoritative server-derived information.

Do not trust browser-submitted supplier details.

Where a database migration is genuinely necessary, prepare a backward-compatible migration and rollback documentation.

Test only against disposable isolated infrastructure.

Do not execute Production migrations.

Do not fabricate supplier SKUs.

Verify staff can identify what needs to be ordered and produced without unnecessary manual searching.

==================================================
PHASE 9 — FINAL CHECKOUT AND FULFILLMENT ACCEPTANCE
==================================================

Perform an integrated isolated rehearsal covering:

1. Customer discovers a product.
2. Customer customizes the product.
3. Design is saved.
4. Design is approved.
5. Product enters the cart.
6. Customer selects fulfillment.
7. Server recalculates pricing.
8. Payment succeeds in the isolated simulation.
9. Persistent test order is created.
10. Confirmation displays the correct information.
11. Staff retrieves the order.
12. Staff retrieves all artwork.
13. Fulfillment information is assembled.
14. Duplicate events are handled safely.
15. A simulated refund is processed correctly.

Repeat the appropriate equivalent journey for:

- Blank purchases.
- Customized apparel.
- Customized drinkware.
- Canvas quotations.
- Personalized engraving quotations.
- Mixed-product orders.
- Design Only quotations.

Verify original uploads, editable designs, previews and production exports independently.

Do not send real emails or trigger external automations.

==================================================
PHASE 10 — CORRECT THE LAUNCH SEQUENCE
==================================================

Review the launch sequence in ROUND-5C-FINAL-REPORT.md.

The current recommendation appears to enable checkout before merging and deploying the tested application branch.

Correct this.

Prepare a release sequence that keeps checkout disabled during deployment and initial verification.

The intended sequence must account for:

1. Verified encrypted backup and recovery readiness.
2. Tax and business configuration confirmation.
3. Migration compatibility and rehearsal.
4. Sandbox payment, refund and webhook verification.
5. Configuration and fulfillment readiness.
6. Explicit owner authorization for Production changes.
7. Approved database migration execution in the correct sequence.
8. Deployment of the reviewed application with checkout disabled.
9. Production smoke testing with checkout still disabled.
10. Separate explicit authorization to enable checkout.
11. Controlled payment activation.
12. Monitoring and rollback readiness.

Confirm whether migration 007 and migrations 009 through 028 are genuinely outstanding.

Verify migration 007's actual purpose and prerequisites before recommending its application.

Do not assume a missing migration number means it should automatically be applied.

Separate storefront deployment from payment activation as distinct decisions.

Do not perform any of these Production actions.

==================================================
PHASE 11 — FINAL RELEASE CANDIDATE
==================================================

Create a final release candidate on the existing branch.

Run complete remote validation:

- TypeScript.
- ESLint.
- Unit tests.
- Production build.
- Desktop Chrome.
- Mobile Chrome.
- Isolated checkout.
- Fulfillment simulation.
- Pricing integrity.
- Performance measurements.
- Visual regression.

Verify actual GitHub Actions conclusions.

Record the exact commit tested by each workflow.

If subsequent commits are documentation-only, state that accurately.

Verify the latest Vercel Preview.

Provide working links directly to representative pages and customer journeys.

==================================================
PHASE 12 — OWNER DELIVERABLES
==================================================

Produce the following:

docs/ROUND-6-FINAL-REPORT.md
docs/ROUND-6-OWNER-CHECKLIST.md
docs/ROUND-6-CUSTOMER-JOURNEYS.md
docs/ROUND-6-PERFORMANCE.md
docs/ROUND-6-VISUAL-REVIEW.md
docs/ROUND-6-RELEASE-PLAN.md

Also produce the outstanding product photography spreadsheets.

The owner checklist must be written for a non-technical business owner.

For each remaining action include:

- What needs to be done.
- Why it matters.
- Who is responsible.
- Where to complete it.
- What information is required.
- How to confirm success.
- Whether it blocks storefront deployment.
- Whether it blocks payment activation.

Keep credentials and commercially sensitive information out of public documentation.

==================================================
MANDATORY LAPTOP PROTECTION
==================================================

The local laptop has experienced repeated system freezes and complete memory exhaustion.

DO NOT RUN LOCALLY:

- next dev
- next build
- Playwright
- Chromium automation
- Lighthouse
- Full TypeScript checks
- Full ESLint checks
- Full test suites
- Heavy image processing
- Catalogue-wide processing
- Parallel development agents

Use GitHub-hosted Actions and Vercel Preview.

Keep local operations lightweight.

Use small screenshot batches and efficient artifact retrieval.

Do not start multiple heavy background processes.

Do not incur additional paid infrastructure costs.

==================================================
PRODUCTION RESTRICTIONS
==================================================

Do not merge into master.
Do not deploy to Production.
Do not activate checkout.
Do not modify Production databases.
Do not execute Production migrations.
Do not modify Production credentials.
Do not process real payments or refunds.
Do not purchase shipping labels.
Do not send real emails.
Do not trigger live fulfillment automation.
Do not bypass supplier restrictions.
Do not change approved pricing policies.
Do not expose confidential information.

==================================================
AUTONOMOUS EXECUTION
==================================================

You have approval for routine, reversible engineering decisions within this scope.

Continue through all independently achievable phases.

Do not stop after completing individual phases.

Do not pause for routine implementation decisions.

If one requirement is blocked, document the exact reason and proceed with other work.

While remote CI runs, complete independent work.

Maintain persistent progress documentation.

Commit and push meaningful milestones.

Do not repeatedly audit already-successful features while known defects remain open.

Prioritize actual implementation, customer reliability and measurable improvements.

Only conclude when the independently achievable work is complete or a genuine external limitation prevents further progress.

Provide one consolidated final report.

Begin immediately.
