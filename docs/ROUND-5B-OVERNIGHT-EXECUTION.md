# Round 5B — Overnight autonomous execution checklist

Living document for the "ROUND 5B — OVERNIGHT AUTONOMOUS DEVELOPMENT, FUNCTIONAL COMPLETION AND
LAUNCH PREPARATION" directive (received 2026-12-29, while the owner is asleep for several hours,
with explicit broad overnight authorization — see that directive's own Section 22 allow/deny
list). This supersedes/extends `docs/ROUND-5-MASTER-EXECUTION.md` (Round 5's own checklist, which
reached 15/16 phases DONE before this directive arrived) as the primary tracking document going
forward. If context compacts, read this file first and resume directly from "Next safe action" on
whichever phase is still open — do not restart the investigation from scratch.

**Branch:** `round5/functional-completion-and-pricing-integrity`. **No merge into master. No
Production deployment.** Standing laptop-protection rules (`docs/LOW-MEMORY-DEVELOPMENT.md`): one
task at a time, no local builds/full test runs/Playwright, everything heavy goes through GitHub
Actions (`validation.yml`, `e2e-playwright.yml`) triggered via
`gh workflow run <file> --ref round5/functional-completion-and-pricing-integrity`.

**Orientation reading completed before starting implementation** (per Section 01): confirmed clean
branch state at commit `d773f70`; read `docs/PROJECT-CONTINUITY.md`, `docs/round4b-consolidated-
report.md`, `docs/round4b-acceptance-requirements.md`, `docs/round4b-whole-project-inventory-2026-
12-28.md`, `docs/OWNER-GO-LIVE-ACTIONS.md`, `docs/LOW-MEMORY-DEVELOPMENT.md` in full. Key
reconciliation note carried forward: the whole-project inventory (2026-12-28) still lists the
Production `design-uploads` bucket as public, but Round 5's own Phase 11 work (this session,
same date) independently re-checked live Supabase and found it **private** (`public: false`) —
the inventory doc is now stale on that specific point; trust the live re-check, not the doc.
Likewise `OWNER-GO-LIVE-ACTIONS.md` step 1 (grant Supabase access) may already be satisfied, since
this session has demonstrated live Supabase MCP access to the real project — worth re-confirming
explicitly in the Section 18 database-readiness pass rather than assumed.

Windows memory checked before starting: ~72% used (LOW-MEMORY doc's "70–80%: lightweight editing
and targeted checks only" band) — consistent with everything done this phase (file edits, git,
single-file `eslint`/targeted `node --test`, no local builds/Playwright).

---

## Phase 04 — Canvas Studio completion (PRIMARY PRIORITY, Section 04)

**Original requirement:** A–H sub-items — real interactive editing, multi-photo collage
completion, non-destructive product reconfiguration, angled/3D visualization, room
visualization, print-quality warnings, design persistence, mobile experience. See the directive's
full text (preserved in the prior conversation summary) for the complete verbatim list.

**Current implementation (verified by direct code reading this session, not assumed):**
- Upload/replace, drag reposition, touch drag, dedicated zoom controls (`ZoomControls.tsx`),
  touch pinch-zoom (`CanvasStage.tsx` touch handlers, tested in `e2e/studioTouchGestures.spec.ts`),
  Fit/Fill (`fitMode`), rotation, Flip H/V (`Inspector.tsx` lines ~641-653, confirmed present —
  an earlier case-sensitive grep this session wrongly suggested it was missing), non-destructive
  crop (`CropModal.tsx` stores fractions, never bakes a new file), center alignment
  (`PositionAlignControl`), smart-guide snapping (`onDragMove`'s snap logic in `CanvasStage.tsx`),
  undo/redo (`pushHistory`/`undo`/`redo` in `StudioClient.tsx`), non-destructive resize (Konva
  Transformer + `commitObjectPatch`), original-image preservation — **all confirmed already built**
  before this directive arrived.
- **Mouse-wheel zoom — confirmed genuinely missing** (zero "wheel" matches anywhere in
  `src/components/studio/` before this phase). **Fixed this phase**: `CanvasStage.tsx`'s new
  `handleStageWheel` (Ctrl/Cmd+wheel only, to avoid colliding with the existing plain-wheel
  scroll-to-pan behavior the `overflow-auto` container already relies on at zoom > 1).
- **Collage test-robustness concern (Section 04-B) — investigated and resolved, not just
  patched.** Root cause confirmed by reading `templates.ts`'s `photoSlot()` and
  `LayersPanel.tsx` directly: the shape placeholder and its paired text label were seeded with
  the IDENTICAL `name`, and `LayersPanel` renders one row per top-level object with no
  type-based branching — so the Layers panel genuinely has two rows named "Photo slot 1" after
  applying a collage template. This is a **real, disclosed UX hazard**, not just a test-locator
  nuisance: a customer could click the decorative label row instead of the fillable shape row
  with zero error feedback (`handleUploadFile`'s `fillingSlot` check requires `type === "shape"`,
  so clicking the text row silently falls through to a whole-canvas auto-fit instead of filling
  that slot). Fixed by suffixing the text label's name (`"Photo slot 1 label"`), updating the
  removal filter to match both halves of the pair, and adding `exact: true` to the existing
  e2e test's locator (Playwright's `getByRole` name matching is substring-by-default, so the two
  rows would otherwise still collide even with the new distinct names).
- **3D/angled/room visualization (Section 04-D/E) — reconciled this phase: Round 4B's report was
  right, Round 5's own checklist claim ("not yet done... a realistic angled preview / room
  visualization") was wrong and had not actually re-read the code it was describing.** Confirmed
  by reading `Flat3DPreview.tsx` and `Mug3DPreview.tsx` directly: both already have real
  `OrbitControls` (freeform drag-to-rotate, `enablePan={false}`, clamped polar angle so it can't
  flip upside-down, plus ambient `autoRotate`) — this already covers "interactive rotation" and
  "front/left/right angled views" as a continuous gesture, not discrete preset buttons, which is a
  reasonable (arguably better) way to satisfy that requirement. Also already real: perspective-
  correct 3/4 product-shot camera framing (computed from azimuth/elevation per accessory `kind`),
  visible depth changes (`depthIn` scales the box geometry by the customer's actual selected
  canvas depth, confirmed proportional — 1.5" Gallery Depth really does render thicker than 0.75"
  Slim Depth on the same canvas), frame-aware rendering (`frameColor`, parsed from the customer's
  real selected frame option, never invented), realistic contact shadows (`ContactShadows`) and
  anti-aliased/anisotropic-filtered decal textures. The room backdrop is real too — a textured
  plane loading the actual `studio-room-plate.webp` asset, shown only for framed canvas prints
  (`kind === "flat" && frameColor`), with the honest "Illustrative preview — not an actual photo
  of your space" disclaimer Section 04-E explicitly requires when scale isn't verified. **One real,
  narrower gap confirmed, not fabricated:** only ONE room environment asset exists today
  (`studio-room-plate.webp`; `canvas-prints-room.webp` is a second file but the same single room,
  used elsewhere as a static marketing image) — Section 04-E asks for "multiple distinct room
  environments... where authorized assets permit." Per the directive's own image-authorization
  rules (no invented/fabricated product photography, no unrelated stock photos), this is a genuine
  **owner action** (commission/approve 2-3 more room photos in the same style), not something to
  build around by fabricating placeholder scenes — recorded in the owner-actions list, not coded
  around.
- Full-size reconfiguration after artwork upload — Round 4B explicitly scoped this OUT as "too
  risky." Section 04-C now asks for it explicitly, including size. **Not yet attempted.**

**Remaining work:**
1. Reconcile the 3D/angled-visualization contradiction by re-reading `Studio3DViewport.tsx`,
   `Mug3DPreview.tsx`, `Flat3DPreview` directly against both reports' specific claims, then decide
   what (if anything) is genuinely missing before building new code.
2. Non-destructive size/orientation reconfiguration after upload (04-C) — currently unscoped.
3. Room visualization — multiple distinct environments (04-E) — currently unscoped.
4. Print-quality/resolution warnings across collage slots specifically (04-F) — unscoped.
5. Mobile-specific Canvas Studio fixes (04-H) — unscoped.

**Files changed this phase:** `src/components/studio/CanvasStage.tsx`,
`src/components/studio/StudioClient.tsx`, `src/lib/studio/templates.ts`,
`e2e/canvasCollageTemplates.spec.ts`, `e2e/studioWheelZoom.spec.ts` (new).

**Commit references:** `306dd9c` (wheel zoom + collage name-collision fix), `815ab94` (new
wheel-zoom e2e coverage).

**CI run references:** `validation.yml` run `52413738487`, `e2e-playwright.yml` run `52413743488`
— both triggered against `815ab94`, in progress as of this writing (poller running in background).

**Preview references:** none yet this phase.

**External blockers:** none for items done so far. Room/angled visualization reconciliation and
the 3D-support judgment call may benefit from a visual Preview check once one exists.

**Next safe action:** read the CI results for `52413738487`/`52413743488` once they land; if
clean, move to the 3D/angled-visualization reconciliation (item 1 above) as the next concrete
Canvas Studio task, per Section 21's priority order (Canvas Studio is priority #3, right after
pricing integrity and data-loss prevention).

---

## Phase 09 — Pricing integrity: monotonic-floor side-effect review (Section 09)

**Original requirement:** re-examine the monotonic-floor fix (this session, commit `136ddfc`) for
its own commercial side effects — plateaus, unit-price display mismatches, misleading discounts,
rounding, margins, tier labels — specifically at the 11oz mug's 2,159/2,160 boundary, the
Pro-Lock T-shirt's 10/11 boundary, and the 29 previously-affected price-list products.

**Findings (apparel/headwear chart — `calculateCustomizePrice`'s printing-cost floor):**
- The floor is mathematically necessary, not a bug: given the chart's nominal per-unit rate
  legitimately DROPS at each tier boundary, any floor that guarantees the total never decreases
  must make the first quantity (or few) inside a new tier pay more per unit than that tier's own
  displayed rate implies. This is a real, quantified tradeoff, not a defect to "fix" — the
  alternative (no floor) is the original, worse bug (total decreasing as quantity rises).
- **Concrete magnitude, computed and test-locked (`pricing.test.ts`):** at the apparel chart's
  10→11 boundary (the Pro-Lock T-shirt case), the gap between the tier's displayed $15/unit rate
  and the real floored charge is **$15** (qty 11: $165 naive vs $180 floored; plateau is exactly
  2 units wide — qty 11 and 12 both floor to $180, qty 13 is the first quantity to naturally
  exceed it). At the 71-unit boundary, the gap is **$201** (naive $639 vs floored $840 at 1 print
  location — scales further with more locations) — genuinely "far more than a few dollars," which
  is what an earlier disclosure comment in `StudioClient.tsx` understated before this phase.
- **Real display bug found and fixed, not just disclosed:** `StudioClient.tsx`'s live Studio-page
  price estimate (shown to the customer WHILE designing, before Add to Cart) was reconstructing
  the printing subtotal from the tier's raw nominal rate with **no floor applied at all** — so a
  customer at, say, 71 units would see a live estimate of $639 for printing, then see cart/
  checkout jump to the real $840 once `calculateCustomizePrice()` (which always had the floor)
  recomputed it server-side. That's a genuine "price changed at checkout" trust problem, not a
  money-safety bug (checkout's number was always correct and always what's charged) — but still a
  real, disclosed-as-"a few dollars" gap that was actually up to $201+ per order. **Fixed** by
  extracting the floor loop into a new exported `floorPrintingSubtotal()` (and a new exported
  `chartForFamily()` so a client component holding only `categorySlug`/`subcategorySlug` — not a
  full `CatalogueProduct` — can pick the right chart) and having `StudioClient.tsx`'s live
  estimate call the exact same function `calculateCustomizePrice()` uses. The two numbers can no
  longer diverge at any boundary (locked in by a new cross-check test iterating every real
  boundary quantity).
- Tier labels (`quantityTierLabel`, e.g. "11-35") still describe the tier whose RATE applies, not
  the floored total — this is accurate (the customer IS in that tier), it's only the per-unit
  arithmetic implied by the rate that doesn't reconstruct the total during a plateau. No change
  made here; flagging as the one remaining cosmetic nit for the owner's awareness, not a defect.
- **Margins:** the floor only ever increases what's charged relative to the naive (lower, buggy)
  value — it can only improve margin at any given quantity, never create a negative one from a
  previously-positive one.

**Findings (11oz mug bundle/pallet boundary, 2,159/2,160 units):** already fixed in a **prior**
round (Round 5 Phase 3, commit referenced in `bundles.ts`'s own header comment), with the exact
dollar figures already documented there ($4,728.21 pre-fix cliff, a $645.81 swing) and already
covered by `retailBundlePricingMonotonicity.test.ts`'s exhaustive, catalogue-wide scan — re-ran
this phase, still 14/14 passing, no new gap found. `BundleConfigurator.tsx` already keeps its
headline per-unit price (`bundleUnitPrice`, explicitly "display-only, never multiply back out")
and its Total (`bundleTotalPrice`, the real floored figure) as two independently-sourced numbers,
never reconstructing one from the other — the same class of display bug already avoided here that
had to be fixed fresh in Canvas/apparel Studio above. One disclosed, non-blocking cosmetic
observation for the owner: during a floored plateau, the prominent "$X.XX / case" headline and the
real Total can imply different effective per-case rates if a customer does the mental division —
both numbers are independently correct, this is a possible future UX polish item (e.g. a small
note during a plateau), not a pricing defect, and no live mug product currently sells through this
exact path (per this engagement's standing "no live mug product yet" note) so there's no live
customer exposure today.

**Files changed this phase:** `src/lib/studio/pricing.ts` (new exports `chartForFamily`,
`floorPrintingSubtotal`; `calculateCustomizePrice` now calls the shared helper),
`src/components/studio/StudioClient.tsx` (live estimate now floored, matches checkout exactly),
`src/lib/studio/pricing.test.ts` (3 new tests: the $201/$15 magnitude findings, the plateau-width
check, and a live-estimate-vs-checkout cross-check over every real boundary quantity).

**Verification:** targeted `node --test` — `pricing.test.ts` 38/38 pass,
`priceCartItem.test.ts` combined run also clean; `retailBundlePricingMonotonicity.test.ts` +
`bundles.test.ts` re-run 14/14 pass (mug boundary, unchanged). `eslint` clean on every touched
file. Full CI (`validation.yml`/`e2e-playwright.yml`) pending — see commit/CI references below.

**Commit references:** committed together with the Canvas Studio work above (see Phase 04).

**External blockers:** none.

**Next safe action:** Section 09 is now substantively addressed (apparel/headwear floor's side
effects quantified and the real display-divergence bug fixed; mug boundary reviewed, no new gap).
Resume at Phase 04's "Next safe action" (3D/angled-visualization reconciliation) per Section 21's
priority order.

---

## Phases not yet started this round

Tracked here by directive section number so none are lost to a future compaction. Each needs its
own "current implementation" pass (much may already be covered by Round 5's own 15/16-DONE work —
see `docs/ROUND-5-MASTER-EXECUTION.md` for what that round already verified) before any new work:

- **Section 05** — Universal Studio completion (92-bag reconciliation likely already satisfied by
  Round 5 Phase 2's commit `778d7cd` — needs re-confirmation, not rebuilding; 18 live engraving
  products' unverified physical dimensions still needs a design-only-labeling fix; new
  catalogue-wide exception report not yet generated).
- **Section 06** — Professional design studio quality (text/artwork/QR editing, apparel
  decoration locations) — largely covered by Round 5's Phase 6/7, needs confirmation against the
  specific new asks (QR scannability after export, editable-after-reopen).
- **Section 07** — All 40 customer journeys (NEW numbering, distinct from Round 4B's old 20) —
  not yet mapped against evidence.
- **Section 08** — Cart/checkout quality: the "empty-cart flash between payment and confirmation"
  is explicitly new and not yet located.
- **Section 10** — Design-to-quote artwork handoff — Round 4B covered by source audit; Section 10
  asks for isolated testing infrastructure, which doesn't yet exist.
- **Section 11** — Admin dashboard/order management — not yet assessed against Round 5B's specific
  asks.
- **Section 12** — Backend automation/fulfillment — the 10-step isolated simulation not yet built.
- **Section 13** — Supplier/inventory readiness, including Condé (newly named, not yet
  investigated this engagement).
- **Section 14** — Shipping/pickup completion.
- **Section 15** — Visual polish — the 375px onboarding-hint overlap was already fixed in Round 5
  (commit `508cb00`); needs re-confirmation only, not new work, per this round's own "reconcile
  stale reports" discipline.
- **Section 16** — Performance baselines.
- **Section 17** — SEO/accessibility.
- **Section 18** — Database/migration readiness, including the Production bucket reconciliation
  noted above.
- **Section 19** — Final integration/remote validation milestone, including the PGlite
  resource-contention investigation.
- **Section 20** — The four final report files (`ROUND-5B-OVERNIGHT-REPORT.md`,
  `ROUND-5B-REMAINING-WORK.md`, `ROUND-5B-OWNER-ACTIONS.md`, `ROUND-5B-LAUNCH-CHECKLIST.md`) — not
  yet created; write these last, once enough phases above have real findings to report honestly.
