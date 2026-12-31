# Round 6 Phase 3/12 — Visual Review

Satisfies the Phase 12 `docs/ROUND-6-VISUAL-REVIEW.md` deliverable, covering Phase 3 ("actually
review the 120 visual-sweep screenshots"). See `docs/ROUND-6-PROGRESS.md`'s own Phase 3 section
for the full working notes; nothing here is a new claim.

## Status: DONE

Every one of the 15 surfaces × 8 breakpoints (120 combinations) was genuinely visually inspected
— not just generated and assumed clean — against the governing directive's full checklist.

## Method

All 120 screenshots were regenerated fresh against this branch's current code (CI run
`52837341788`, both Desktop and Mobile Chrome, both successful) rather than reusing an older
round's stale captures. The images were downloaded and assembled into masonry-packed contact
sheets (one per breakpoint, all 15 surfaces as true-aspect-ratio thumbnails) for efficient review,
with full-resolution images read directly whenever a thumbnail couldn't resolve a detail.
Breakpoints reviewed: 375, 390, 430, 768, 1024, 1366, 1440, 1920px — all 8. Desktop Chrome's
capture set was treated as the primary reviewed set; Mobile Chrome was spot-checked and confirmed
structurally identical (same CSS viewport, higher device pixel ratio only).

Checklist applied to every combination: misalignment, inconsistent spacing, overlapping elements,
typography problems, text clipping, unbalanced product cards, incorrect image cropping, missing
photographs, navigation problems, mobile menu defects, broken buttons, confusing pricing,
unclear customization options, unclear loading states, checkout usability problems,
mobile-keyboard interference, inaccessible controls, poor contrast, and unexpected blank sections.

## Finding 1 — real defect, found and fixed

**Text clipping in Studio's Designs-panel template cards.** At 768px, the `studio-editor-mug`
surface's template picker showed a generated mug-template label clipped mid-word inside its own
card, while a neighboring card's similarly-long text rendered in full.

- **Root cause**: the card's shrink-to-fit logic compared the text's estimated length against the
  card's declared box width, but never accounted for where the text actually starts rendering
  relative to the card's own clipped edge — a structural gap in one specific template layout
  generator, confirmed algebraically (not guessed) before the fix was written.
- **Fix**: the real remaining room between the text's anchor point and the clipped edge is now a
  hard cap alongside the existing budget.
- **Verified**: before/after screenshots from two separate CI runs (`52837341788` pre-fix,
  `52844568157` post-fix) directly confirm the label now renders in full; both the full validation
  suite and the full Playwright suite (including the visual sweep itself) passed green, on both
  platforms, after the fix.

## Finding 2 — investigated, explained, not a real defect

A small black circular badge appears in the bottom-left corner of every screenshot across every
surface. Confirmed (by cropping the same screen-relative position on several unrelated surfaces)
to be Next.js's own development-mode route indicator — it exists only because this repo's CI
runs `next dev` to capture these screenshots (a deliberate, documented choice made specifically to
avoid running a dev server locally on this machine's limited memory) and never renders in a real
production build. On one screenshot (`checkout-with-items`) this badge expanded to show an error
count; the underlying error was confirmed, from that same CI run's raw logs, to be an already-known
`SUPABASE_SERVICE_ROLE_KEY is not set` message from an unrelated surface sharing the same
dev-server process — not a checkout-specific defect.

## Everything else

No misalignment, inconsistent spacing, overlapping elements, further text clipping, unbalanced
product cards, incorrect cropping, missing photographs, navigation problems, mobile menu defects,
broken buttons, confusing pricing, unclear customization options, checkout usability problems,
mobile-keyboard interference, inaccessible controls, poor contrast, or unexpected blank sections
were found across any of the remaining 119 combinations. Brand identity (the premium black-led
aesthetic, warm maple accent colours, balanced off-white backgrounds, consistent typography,
restrained interactions) held consistently across every breakpoint reviewed. The automated
horizontal-overflow and console-error assertions already built into the visual-sweep test itself
— checked on every one of the 120 combinations, every CI run — independently back this finding; it
is not manual review alone.

## Product photography note

Separately from this visual-defect review, the real state of product photography and Studio
dimension exceptions (missing photos, default dimensions) is tracked in its own dedicated
deliverable: `docs/reports/ROUND-6-PHOTOGRAPHY-RECONCILIATION.xlsx` (see
`docs/ROUND-6-PROGRESS.md`'s Phase 6 section). That is a cataloguing exercise against real product
data, not a visual-layout defect review, and is kept separate from this document on purpose.
