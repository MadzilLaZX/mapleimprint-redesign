# Round 4B progress checkpoint (lightweight, session-independent)

Purpose: let a fresh Claude Code session resume this work without replaying the full prior
conversation. Update this file at the end of every work batch. See also
`docs/round4b-acceptance-requirements.md` (the authoritative phase-by-phase checklist this
checkpoint summarizes) and `docs/LOW-MEMORY-DEVELOPMENT.md` (binding resource rules).

Last updated: 2026-12-28.

## Branch / latest commit

- Branch: `feature/wall-art-unit-pricing-universal-studio`
- Latest commit: `f915dc3` — "Round 4B Phase 7: reconcile missing-photography figures and add
  supplier/category breakdown reports"
- No merges into `master`. No Production deploys. `CHECKOUT_DISABLED=true` unchanged.

## Completed and committed this round

- Phase 4 (prior commits `3736eba`..`54d40e7`, `d1b6a26`, `3df3343`): canvas collage
  templates, safe-area guide, PPI warnings, frame/depth 3D visualization, non-destructive
  depth/frame reconfiguration, WebGL crash fix, owner-approved Wall Arts imagery live on
  Preview.
- Phase 5 (`8b12508`): restored Mode A/B/C Studio badges + explanation text
  (`src/lib/studio/studioModes.ts`), wired into `CanvasStage`/`StudioClient`/`PreviewMode`/
  `ReviewPanel`. Unit + e2e tests passing (`studioModeClassification.spec.ts`).
- Phase 6 (`7a666a7`, `4798ca4`): Monogram/Name & Date Studio templates for engraving gifts;
  per-product status spreadsheet for the 28 still-draft engraving products
  (`docs/reports/engraving-draft-catalogue-status.xlsx`/`.csv`).
- Phase 7 (`f915dc3`): reconciled the "35/36 missing SKUs" figure against "669 SanMar
  supplier-restricted" figure — confirmed zero overlap, two different measurements. Added
  three-way products/variants/image-views counts, new By-Category/By-Supplier/
  Supplier-Blocked report sheets and CSVs. No live supplier-image fetches performed.

## Current task (in progress, not yet committed)

Phase 8 — the restored 20 customer journeys. New file `e2e/restoredCustomerJourneys20.spec.ts`
(uncommitted) covers journeys 1–8, 16, 17, 18. Status as of last run:

- **Passing**: Journey 1 (buy 1 blank mug), 3 (customize mug → quote), 4 (customize two
  tumblers → quote), 6 (engrave passport holder), 7 (engrave bamboo cutting board), 17 (cross
  a real volume-discount threshold).
- **Needs a real fix, not yet applied**:
  - Journey 2 ("purchase two blank mugs") — test asserts `input[type="number"]` on `/cart`,
    but the real cart UI (`src/components/cart/CartView.tsx`) uses a `<span>` quantity readout
    with separate "Increase/Decrease quantity of {name}" buttons for blank items. Fix the
    selector, not the app.
  - Journey 5 ("customize one canvas tote bag") — picked
    `q-tees-34-6l-large-canvas-deluxe-tote`, but **every** `bags` subcategory product (92/92,
    confirmed via `products.json`) has `startingPrice: null`/`priceTiers: null`, so
    `ProductCustomizer.tsx` renders `quoteOnly` and shows only "Request a quote" — there is no
    "Customize This Product →" button and no Studio entry point for any tote bag today. This
    is a real, pre-existing catalogue-pricing gap (owner-action item: the whole `bags`
    subcategory needs price-chart data), not a test bug. Decide: either pick a different,
    actually-priced product to represent "canvas tote bag" (none currently exist in `bags`),
    or rewrite the test to exercise the real quote-only path honestly and log the pricing gap
    in the Phase 8 table and the final owner-action inventory.
  - Journey 8 (irregular product via Blank Studio) and Journey 18 (cart with apparel+mug+gift)
    both use `engraving-marble-wood-coaster-round-square-pack-4` — button-click timeouts were
    observed, but the run(s) that produced them coincided with the system-wide OOM crisis
    below; the real button text/selector on that product page has not yet been re-verified
    against a clean run. Re-run in isolation before concluding anything is actually broken.
  - Journey 16 ("change quantities after customization") — investigated the real architecture:
    once a Studio design is approved, quantity is **deliberately frozen**
    (`CartView.tsx`: "Set in Studio — remove and redesign to change quantity"; no quantity
    control exists anywhere in `StudioClient.tsx`/`ReviewPanel.tsx`). This is a considered
    pricing-integrity decision, not a bug — parallel to the already-logged journey #10/#11
    judgment call. The test as originally written (expecting an editable
    `input[type="number"]` inside Review) tests something that was never built. Rewrite it to
    verify the real supported mechanism instead: quantity is set before Studio entry, shown
    read-only ("Qty N") after approval, and changed only via remove-and-redesign.
- **Not yet written**: honest status write-up for journeys #10/#11 (canvas size/orientation
  change). Already confirmed via code reading that `CanvasPrintConfigurator.tsx` DOES support
  picking size/orientation **before** entering Studio (a real, working, already-built path —
  size is parsed from `product.quoteOnlyInfo.sizes`, orientation toggled, both feed real
  `widthIn`/`heightIn` into the `/api/studio` POST). The earlier "deliberately deferred, too
  risky" judgment call in `CanvasOptionsEditor.tsx` is about a *different, narrower* case —
  changing size *after* a photo is already placed mid-edit, which stays correctly excluded.
  Journeys #10/#11 as literally phrased ("upload a photograph and change canvas sizes" /
  "change canvas orientation") are satisfied by the pre-Studio configurator and can be tested
  directly — this has not yet been written up or turned into a passing e2e test.

## Remaining (not started this round)

- Phase 9 — design-to-quote and staff handoff verification.
- Phase 10 — eight-breakpoint visual/responsive sweep + defect checklist.
- Phase 11 — full validation suite, commit, push, new Preview deploy + verification.
- Final consolidated report (22 items requested).
- Whole-project remaining-work inventory (7 categories) with effort estimate.
- Production launch preparation materials (migrations/backups/deployment procedure/checkout
  activation) — to be **prepared only, never executed**, then brought to the owner as one
  consolidated go-live checkpoint.

## Known issues (environment, not app)

- This machine has repeatedly hit full-system OOM (`FATAL ERROR: Zone Allocation failed`,
  `The paging file is too small`) running `next dev` + Playwright, even right after a clean
  process slate. Root cause investigated: NOT simply leaked processes every time — on
  2026-12-28 a clean 0-`node.exe` state still OOM'd on the very next single-test Playwright
  run. Treat every local test run as memory-risky; see `docs/LOW-MEMORY-DEVELOPMENT.md`.
  `playwright.config.ts` `workers` dropped from 2 to 1 as a standing mitigation.
- One `export trigger failed: SUPABASE_SERVICE_ROLE_KEY is not set` warning appears in dev
  server logs during Studio-approve flows. Pre-existing, non-fatal (expected in local dev
  without that key configured), does not block the approve/cart flow itself.

## Next safe action

1. Re-check memory (`docs/LOW-MEMORY-DEVELOPMENT.md` thresholds). If under 70%, run **one**
   targeted Playwright test at a time (`-g "JOURNEY N"`, `--workers=1`) — never the whole
   spec file at once while memory is uncertain.
2. Fix Journey 2's cart-quantity selector (CartView uses buttons + a `<span>`, not
   `input[type=number]`).
3. Re-verify Journeys 8 and 18 against the real coaster product page in isolation (clean
   process slate first) before changing any selector — last failures may have been
   OOM-induced, not real selector mismatches.
4. Decide Journey 5's product pick (see "needs a real fix" above) and rewrite it.
5. Rewrite Journey 16 against the real frozen-quantity/remove-and-redesign mechanism.
6. Write the two new Journey #10/#11 tests against `CanvasPrintConfigurator.tsx`'s real
   pre-Studio size/orientation picker.
7. Once the full `restoredCustomerJourneys20.spec.ts` file passes on Desktop Chrome, run it on
   Mobile Chrome too, then commit it and update the Phase 8 table in
   `docs/round4b-acceptance-requirements.md` with real evidence.
