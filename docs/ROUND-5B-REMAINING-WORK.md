# Round 5B — remaining work

Honest punch list of what is NOT done, as of the close of the Round 5B overnight session
(2026-12-29). Organized by directive section. Items the owner specifically needs to act on
(rather than an engineer) are cross-referenced into `docs/ROUND-5B-OWNER-ACTIONS.md`, not
duplicated in full here.

**No progress percentage is given anywhere in this document, deliberately** — a percentage
invites treating partial, uneven coverage as a single number, which this session's own findings
(e.g. a stale "15/16 DONE" claim from the immediately prior round that turned out to hide two
wrong "not yet done" assessments) argue directly against.

## Canvas Studio (Section 04)

- **04-C, non-destructive product reconfiguration (size/orientation/frame/depth) after
  artwork upload** — not attempted this phase. Round 4B explicitly scoped this out as "too
  risky"; Round 5B's directive asks for it explicitly, but no work has started.
- **04-E, multiple room environments** — owner action, not engineering; see owner-actions doc.
- **04-G, design persistence** — one real, narrow test-coverage gap: no e2e test exercises
  genuine browser back-button navigation away from and back into Studio. Likely already works
  (autosave + revisit-by-URL should cover it, by the same mechanism the existing reload test
  proves), but that's an inference, not a direct test.
- **04-H, mobile-specific Canvas Studio fixes** — not specifically re-checked against this
  round's exact wording (keyboard obstruction, bottom-nav overlap, off-viewport controls).
  Pinch/pan/touch-cancel recovery is already tested; these three specific concerns are not.

## Universal Studio completion (Section 05)

- The 92-bag and QR-scannability items are closed (re-confirmed, not rebuilt).
- The 18-engraving-product dimension-disclosure fix is closed.
- **Not yet done:** nothing else identified as a confirmed gap this phase, but the catalogue-
  wide exception report covers only the Studio-access axis (which products reach Studio at
  all) — it does not audit every product's customization experience once inside Studio.

## Shared design-studio quality (Section 06)

Not deeply re-audited against the directive's exact wording beyond the QR-specific asks (which
are closed). Apparel decoration locations, text/artwork editing quality, and anything else
Section 06 names beyond QR were not independently re-checked this phase.

## Customer journeys (Section 07)

**Not started.** The directive's "all 40 customer journeys" uses new numbering, distinct from
Round 4B's old 20 — a full mapping of those 40 journeys against current evidence was not
attempted this phase (the exact 40-item list wasn't available to re-derive from this session's
context without risking fabrication of items that were never actually specified).

## Cart/checkout quality (Section 08)

- The empty-cart-flash bug is fixed.
- **Real, disclosed test-coverage gap:** no e2e test proves this fix, or could prove any future
  checkout-success behavior, because no e2e test in this suite drives a full successful payment
  through the real `SquarePaymentSection` component — every existing checkout e2e test exercises
  the disabled/blocked or quote-calculation paths only. Building a `window.Square` SDK mock
  (card `tokenize()`, `/api/checkout/pay`) is real, valuable, reusable future work, not attempted
  this phase because of the no-local-Playwright-iteration risk.

## Pricing integrity (Section 09)

Substantively addressed. One intentionally-unfixed cosmetic nit, disclosed for the owner's
awareness rather than treated as a defect: quantity-tier labels (e.g. "11–35") describe the
tier whose *rate* applies, not the floored total — accurate, but a customer doing their own
per-unit mental math during a floor plateau could be momentarily confused. Not changed because
it isn't actually wrong.

## Design-to-quote artwork handoff (Section 10)

Closed — the ZIP-assembly step now has isolated test coverage.

## Admin dashboard / order management (Section 11)

Only lightly surveyed this phase (order list has search/filter/pagination with injection-safe
free-text search; order detail has fulfillment-status/tracking-number/refund controls; quote
detail and bulk-download routes exist). **Not assessed against Round 5B's specific, named asks**
for this section — only a general "does the obvious core workflow exist" check was done, not a
feature-by-feature audit.

## Backend automation / fulfillment (Section 12)

**Not started.** The directive asks for a "10-step isolated simulation" — the exact 10 steps
weren't available to re-derive from this session's context, so nothing was built rather than
risk inventing a simulation that doesn't match what was actually specified.

## Supplier/inventory readiness (Section 13)

**Not started, correctly blocked, not silently skipped.** Searched the full codebase for any
Condé (or Joto) supplier integration: none exists. A prior document
(`docs/canada-post-activation-plan.md`) already confirms this explicitly ("`joto`/`conde`
supplier rows: none exist in `SupplierProduct` yet"). This needs the owner's own scope/spec for
what a Condé integration should actually look like before any code can be written — there is
nothing to audit or extend yet.

## Shipping/pickup completion (Section 14)

Lightly surveyed (Canada Post + Chit Chats shipping providers and a pickup-location module all
exist, matching what Round 5's own prior work already built and documented in
`docs/canada-post-activation-plan.md`). Not independently re-audited against this round's exact
wording.

## Visual polish (Section 15)

Closed — re-confirmed, not rebuilt.

## Performance baselines (Section 16)

**Confirmed gap, not closed.** No Lighthouse CI, `web-vitals`, or any other performance-
measurement tooling exists anywhere in this repository. Building this from scratch, with no way
to iterate on it locally (standing laptop-protection rules prohibit `next build`/`next dev`
here), was judged too risky to attempt blind against remote-only CI this phase. A real, disclosed
remaining gap — the single largest unambiguous engineering gap this session found.

## SEO/accessibility (Section 17)

Already substantially covered (real axe-core auditing in the e2e suite; sitemap/robots tests).
Not a full audit against this round's exact wording, but not a blank-slate gap either.

## Database/migration readiness (Section 18)

The one specifically-named item (Production bucket reconciliation) is closed with a fresh live
check. The broader "database/migration readiness" scope beyond that one question was not
otherwise audited this phase.

## Final integration / remote validation (Section 19)

The specifically-named PGlite flakiness pattern is fixed and confirmed on the real CI runner.
The broader "final integration/remote validation milestone" scope beyond this one flakiness fix
was not otherwise addressed.

## Documentation cleanup (not separately itemized here)

Two stale claims were found and corrected in place this session (3D/room visualization in
`docs/ROUND-5-MASTER-EXECUTION.md`; the Production bucket's public/private status in
`docs/round4b-whole-project-inventory-2026-12-28.md`). No broader documentation cleanup pass
(e.g. consolidating or archiving older, superseded reports) was attempted.
