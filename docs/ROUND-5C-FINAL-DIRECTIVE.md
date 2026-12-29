# Round 5C — Final Completion Directive (verbatim)

This is the owner's own text, pasted in full and preserved permanently so context compaction
cannot erase it. It supersedes nothing in `docs/ROUND-5C-REQUIREMENTS.md` or the "ADDITIONAL
ROUND 5C DIRECTIVE" from the prior session segment — it is the next, final layer on top of both.
Live status against every phase below is tracked in `docs/ROUND-5C-PROGRESS.md`; read that file
for "what's actually done," not this one (this one is the fixed target, not a status report).

If a future session or context compaction makes this directive seem lost: it is not. Read this
file. Do not re-ask the owner. Do not say the requirements were lost.

---

MAPLE IMPRINT — ROUND 5C FINAL COMPLETION DIRECTIVE

Continue your existing work without restarting.

I acknowledge and approve the latest progress, including Journey 39, product search, mobile
Studio testing, the Vercel build correction and the payment-test investigation.

Continue through every remaining Round 5C requirement.

The objective is to complete as much engineering work as independently possible before entering
final release acceptance.

Do not introduce unnecessary new features or redesign already successful components.

==================================================
PHASE 1 — RESOLVE THE PAYMENT TESTING GAP
==================================================

The Square payment mock being skipped is an honest classification, but it remains an outstanding
testing gap.

Build a dedicated, isolated checkout testing workflow using GitHub-hosted Actions.

Keep the existing e2e workflow's CHECKOUT_DISABLED=true protection unchanged.

Create a completely isolated test environment where:

- Checkout functionality can be exercised.
- Square SDK behavior is mocked.
- Payment success can be simulated.
- Payment failure can be simulated.
- No Production credentials are available.
- No real payment can occur.
- No real customer data is accessed.
- No external fulfillment automation can execute.
- No real emails or notifications are dispatched.
- No real shipping labels can be purchased.

Use disposable test storage and database infrastructure where required.

Ensure unexpected external requests fail safely.

Do not weaken any Production guard or introduce a publicly accessible checkout bypass.

Verify:

1. Successful simulated payment.
2. Declined payment.
3. Recovery after decline.
4. Duplicate payment prevention.
5. Repeated payment-button clicks.
6. Interrupted network recovery.
7. Refresh during checkout.
8. Correct server-authoritative pricing.
9. Correct tax calculation.
10. Correct pickup handling.
11. Correct shipping handling.
12. Order confirmation.
13. Cart clearing after confirmed success.
14. Cart preservation after failure.
15. Correct artwork association.
16. Prevention of payment for quote-only products.

Complete Journey 35 using this environment.

Clearly distinguish mocked payment verification from genuine Square Sandbox verification.

Do not claim that mocked testing proves live payment readiness.

==================================================
PHASE 2 — FINALIZE ALL 40 JOURNEYS
==================================================

Reconcile the complete customer journey matrix against actual executed tests.

Every journey must have a documented outcome.

Classify each as:

- Verified end-to-end.
- Verified with disclosed mocks or fixtures.
- Partially verified.
- Implemented but unverified.
- Externally blocked.
- Incomplete.

Independently confirm that every cited test actually executes.

Check for:

- Skipped tests.
- Conditional test exclusions.
- Incorrect workflow defaults.
- Tests accidentally running on Desktop only.
- Assertions that no longer validate the intended behavior.
- Mocked responses hiding genuine application defects.
- Tests that stop before completing the stated journey.

Resolve all independently achievable gaps.

Provide exact counts for every status.

==================================================
PHASE 3 — COMPLETE THE FULFILLMENT SIMULATION
==================================================

Complete the original 10-step fulfillment simulation:

1. Customer completes an order.
2. Order becomes legitimately paid within an isolated test scenario.
3. Fulfillment information is assembled.
4. Correct artwork references are included.
5. Unique order folder information is prepared.
6. Staff receives correct production instructions through a simulated handoff.
7. Duplicate events do not duplicate fulfillment.
8. Retry behavior is safe.
9. Cancelled orders are handled correctly.
10. Refunded orders are handled correctly.

Additionally verify:

- Original customer uploads.
- Editable design data.
- Approved design previews.
- Production artwork where supported.
- Multiple decoration locations.
- Multiple products.
- Multiple independent designs.
- Size and colour information.
- Quantity information.
- Customer order notes.
- Pickup versus delivery.
- Quote artwork handoff.
- Missing artwork recovery.
- Secure staff download access.
- ZIP file contents and integrity.

Do not trigger live n8n, Google Drive, Google Sheets, email or shipping integrations.

Implement missing engineering functionality wherever independently achievable.

==================================================
PHASE 4 — FINAL PRODUCT CUSTOMIZATION AUDIT
==================================================

Reconcile all 52 live products previously identified as having no Studio access.

For every product determine:

- Product name.
- Product URL.
- Category.
- Current customization capability.
- Reason for exclusion.
- Whether customization is appropriate.
- Whether a verified photographic reference exists.
- Whether a verified illustrative template exists.
- Whether Design Only mode is appropriate.
- Whether owner approval is required.

Where customization is appropriate, implement the correct route.

Preserve the three supported Studio approaches:

A. Verified product photograph.
B. Verified illustrative product template.
C. Clearly disclosed Design Only workspace with staff review.

Do not fabricate product photographs or production specifications.

Do not activate genuinely draft-gated products.

Update the missing-photography and customization exception reports.

==================================================
PHASE 5 — FINISH CANVAS STUDIO
==================================================

Review actual working functionality against the previous requirements.

Complete any remaining achievable gaps involving:

- Interactive zoom.
- Drag repositioning.
- Mobile pinch-to-zoom.
- Mobile touch editing.
- Independent collage-photo adjustment.
- Crop-aware print-quality warnings.
- Safe-area and bleed guides.
- Frame visualization.
- Depth visualization.
- Angled canvas preview.
- Room visualization using approved illustrative assets.
- Non-destructive size and orientation changes.
- Undo and redo where supported.
- Design persistence.
- Quote submission.
- Staff artwork retrieval.

Retain the functional 2D fallback when WebGL is unavailable.

Preserve honest quote-only pricing.

Do not rebuild features that are already complete and working.

==================================================
PHASE 6 — FINAL PRICING INTEGRITY
==================================================

Perform a final catalogue-wide pricing verification remotely.

Check:

- Negative prices.
- Zero-price purchasable items.
- Incorrect unit conversions.
- Wholesale pack labels.
- Double division of pack prices.
- Product quantity minimums.
- Volume pricing boundaries.
- Incorrect decoration charges.
- Incorrect size surcharges.
- Studio versus cart discrepancies.
- Cart versus checkout discrepancies.
- Quote-only products entering payment.
- Incorrect rounding.
- Orders becoming cheaper when quantities increase.

Investigate the previously identified monotonic-floor impact of up to $201 per order.

Quantify representative customer-facing examples and identify any commercial decisions requiring
my approval.

Do not silently change approved pricing policies, margins or supplier costs.

Keep confidential pricing information out of public repository documentation and public CI
artifacts.

==================================================
PHASE 7 — PERFORMANCE OPTIMIZATION
==================================================

Implement Lighthouse CI or an equivalent reliable remote performance measurement workflow.

Establish actual performance baselines for:

- Homepage.
- Shop.
- Category pages.
- Product pages.
- Search.
- Apparel Studio.
- Drinkware Studio.
- Canvas Studio.
- Cart.
- Checkout where safely testable.

Measure both Desktop and Mobile.

Investigate:

- Excessive JavaScript.
- Unnecessary client-side rendering.
- Oversized images.
- Unnecessary network requests.
- Large catalogue payloads.
- Slow initial loading.
- Layout shifts.
- Animation performance.
- Unnecessary component rerenders.
- Studio memory consumption.
- WebGL resource disposal.
- Image object URL cleanup.
- Repeated Studio navigation.

Implement safe improvements and measure before and after.

Preserve visual quality and functionality.

Do not fabricate performance scores or chase artificial scores by removing important customer
functionality.

==================================================
PHASE 8 — FINAL CUSTOMER EXPERIENCE SWEEP
==================================================

Perform a genuine visual and interaction review using remote CI.

Review at:

375px
390px
430px
768px
1024px
1366px
1440px
1920px

Focus on:

- Navigation.
- Search.
- Product discovery.
- Product cards.
- Product details.
- Customization entry points.
- Studio editing.
- Mobile controls.
- Design review.
- Approval.
- Cart.
- Quotes.
- Checkout.
- Confirmation pages.
- Loading states.
- Error recovery.
- Empty states.
- Keyboard accessibility.
- Reduced motion.
- Text clipping.
- Overlapping elements.
- Horizontal overflow.
- Buttons that appear functional but do nothing.

Inspect genuine rendered screenshots.

Do not rely exclusively on HTTP status codes or DOM assertions.

Fix confirmed customer-facing defects.

Maintain Maple Imprint's approved premium visual identity.

==================================================
PHASE 9 — PRODUCTION READINESS PREPARATION
==================================================

Prepare the complete remaining launch plan without executing Production changes.

Reconcile:

- Current feature branch versus master.
- Outstanding migrations.
- Migration dependencies.
- Backup and restoration requirements.
- Supabase storage configuration.
- Rate limiting.
- Admin authentication.
- Square configuration.
- Square webhook delivery verification.
- Tax configuration.
- Customer notifications.
- Chit Chats integration.
- Packaging measurements.
- Shipping fallback.
- Order fulfillment.
- Supplier limitations.
- Rollback procedures.
- Post-launch monitoring.

Separate the remaining work into four groups:

A. Engineering work you can complete independently.
B. Work requiring my credentials or physical access.
C. Business decisions requiring my approval.
D. Work requiring external suppliers or third parties.

Complete Group A wherever possible.

Prepare clear, beginner-friendly instructions for Groups B, C and D.

Do not request passwords or confidential credentials in chat.

==================================================
PHASE 10 — FINAL INTEGRATED VALIDATION
==================================================

Once implementation is complete, run remotely:

- Full TypeScript validation.
- Full ESLint validation.
- Complete unit-test suite.
- Production build.
- Desktop Chrome e2e suite.
- Mobile Chrome e2e suite.
- Isolated checkout integration suite.
- Fulfillment simulation.
- Catalogue pricing audit.
- Visual regression.
- Performance measurement.

Investigate failures properly.

Do not dismiss failures as pre-existing without evidence.

Do not weaken assertions or skip meaningful tests merely to achieve green CI.

Verify that the latest Vercel Preview corresponds to the final application commit.

Provide working Preview links to representative customer journeys.

==================================================
CRITICAL LAPTOP PROTECTION
==================================================

My laptop has repeatedly frozen and reached 100% memory usage.

All previous local resource restrictions remain mandatory.

DO NOT RUN LOCALLY:

- next dev
- next build
- Playwright
- Chromium automation
- Lighthouse
- Full TypeScript checks
- Full lint
- Full test suites
- Heavy catalogue processing
- Parallel development agents

Use existing GitHub-hosted Actions and Vercel Preview infrastructure.

Keep local operations limited to lightweight inspection, editing, Git and remote monitoring.

Use bounded monitoring and download timeouts.

Avoid duplicate workflows, excessive artifact downloads and unnecessary CI usage.

Do not incur additional paid infrastructure expenses.

==================================================
PRODUCTION SAFETY
==================================================

Remain on:

round5/functional-completion-and-pricing-integrity

Do not merge into master.
Do not deploy to Production.
Do not enable Production checkout.
Do not modify Production databases.
Do not execute Production migrations.
Do not modify Production environment variables.
Do not process real payments or refunds.
Do not purchase shipping labels.
Do not trigger live automation.
Do not send real customer communications.
Do not circumvent supplier access restrictions.
Do not expose secrets.
Do not make irreversible infrastructure changes.

==================================================
AUTONOMOUS EXECUTION
==================================================

I authorize routine, reversible engineering decisions within the existing approved scope.

Continue without asking me whether to proceed after each phase.

Do not stop at progress summaries.

When one task is externally blocked, document it and immediately continue with the next
independent task.

While remote CI runs, continue useful independent work.

Maintain persistent progress documentation throughout the session.

Preserve this complete directive in the repository's development documentation so context
compaction cannot erase the requirements.

Commit and push logical milestones.

Do not spend excessive time repeatedly auditing completed functionality while substantial
implementation work remains.

==================================================
FINAL DELIVERABLE
==================================================

Produce a comprehensive final report containing:

1. Final branch and commit.
2. Working Preview URL.
3. Complete implementation summary.
4. All defects discovered and resolved.
5. All 40 customer journey results.
6. All 10 fulfillment simulation results.
7. Payment testing results.
8. Complete customization exception list.
9. Remaining missing product photography.
10. Pricing integrity results.
11. Performance before and after.
12. Desktop and Mobile verification.
13. Visual evidence.
14. Complete CI results.
15. Remaining engineering work.
16. Remaining owner actions.
17. Remaining supplier dependencies.
18. Exact Production launch sequence.
19. Rollback plan.
20. Honest storefront launch recommendation.
21. Honest payment activation recommendation.
22. The shortest realistic path to commercial operation.

Do not invent completion percentages.

Do not declare the website commercially ready while genuine launch blockers remain.

Continue until every independently achievable requirement has been completed or a genuine
execution limit prevents further progress.

Begin immediately.
