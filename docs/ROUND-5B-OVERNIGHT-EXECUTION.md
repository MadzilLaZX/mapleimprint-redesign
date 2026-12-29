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
- Frame/depth-aware 3D visualization with an illustrative room backdrop — Round 4B's own report
  claims this exists (`Studio3DViewport.tsx`, `studio-room-plate.webp`); Round 5's checklist called
  room/angled visualization the one remaining gap. **Reconciliation not yet re-verified this
  phase** — next action below.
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

**Current implementation:** the floor itself is merged and unit-tested (monotonicity only).
**Not yet done:** the side-effect analysis Section 09 explicitly asks for.

**Remaining work:** write/run numerical scenarios at each named boundary, checking specifically
for (a) how wide the resulting price plateau is in real units, (b) whether the displayed
per-unit-equivalent at the boundary reads as a mismatch a customer could notice/dispute, (c)
whether margin at the floor price stays non-negative, (d) whether tier labels shown to the
customer still describe the price actually charged.

**Files/commits/CI/Preview:** none yet this phase.

**External blockers:** none — this is pure numerical analysis of already-shipped code, doable
without any external access.

**Next safe action:** this is priority #2 in Section 21's list (right after data-loss
prevention) — take it up immediately after Phase 04's next action above, before continuing
further into Canvas Studio's larger unscoped items.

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
