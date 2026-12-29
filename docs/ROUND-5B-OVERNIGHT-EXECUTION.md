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

- 3D/angled/room visualization (04-D/E) — **reconciled, see below: already built**, except one
  owner-gated photography gap (multiple room environments).
- Print-quality warning (04-F) — **real gap found and fixed**: the warning ignored crop entirely
  (see below).

**Remaining work:**
1. Design persistence (04-G) — **reviewed this phase, substantially already covered, no new gap
   found for the parts checked.** `e2e/canvasCollagePersistenceAndQuote.spec.ts` proves a real
   reload survives a multi-slot collage layout (waits for the real debounced autosave PATCH to
   land first, not a Playwright-bypassed reload); `revise.test.ts`/`freeze.test.ts` cover
   revision/quote-submission persistence separately. **One real, narrower gap confirmed absent**:
   no test exercises genuine BROWSER BACK-BUTTON navigation away from and back into Studio
   (searched every e2e spec for "back"/"popstate" — only garment front/back-SIDE switching exists,
   which is a different thing) — a real, disclosed test-coverage gap, not confirmed as a product
   defect (autosave + revisit-by-URL should cover it by the same mechanism the reload test already
   proves, but that's an inference, not a direct test).
2. Mobile-specific Canvas Studio fixes (04-H) — not yet verified this phase; `e2e/
   studioTouchGestures.spec.ts` already covers pinch/pan/touchcancel recovery (confirmed earlier
   this session), but keyboard obstruction, bottom-nav overlap, and off-viewport controls haven't
   been specifically re-checked against the directive's exact wording this phase.
3. Multiple room environments (04-E) — owner action (new approved photography), not engineering.

**3D/angled/room visualization reconciliation (04-D/E):** confirmed by reading
`Flat3DPreview.tsx`/`Mug3DPreview.tsx` directly that Round 4B's report was correct and Round 5's
own checklist claim ("not yet done... realistic angled preview/room visualization") was wrong —
it had never actually re-read this code before being written. Real, already-working: freeform
`OrbitControls` drag-to-rotate (clamped polar angle, ambient `autoRotate`), perspective-correct
camera framing per accessory kind, depth that genuinely scales with the customer's selected canvas
depth, frame-aware rendering, `ContactShadows`, and a real room backdrop
(`studio-room-plate.webp`) with the required "Illustrative preview" disclaimer — all for framed
canvas prints specifically (`kind === "flat" && frameColor`). The one real remaining gap: only
ONE room environment asset exists today, not the several Section 04-E asks for — per the
standing no-fabricated-photography rule, this is an owner action (commission 2-3 more approved
room photos), not something to build around. Corrected the stale claim in both this file and
`docs/ROUND-5-MASTER-EXECUTION.md` (which had called it Phase 4's one remaining gap).

**Print-quality warning fix (04-F):** `Inspector.tsx`'s `QualityFeedback` divided the image's
FULL source pixel width by the printed width, with no crop awareness at all — a customer
cropping in tight on a small region of a large photo got a falsely optimistic "looks good."
Extracted the math into a new pure, unit-tested module (`src/lib/studio/printQuality.ts`) and
multiplied in the visible-crop fraction. Regression test reproduces the exact false-positive this
fixes (a 3000px photo cropped to 10% width now correctly reads 30ppi and fails, not 300ppi/pass).

**Files changed this phase:** `src/components/studio/CanvasStage.tsx`,
`src/components/studio/StudioClient.tsx`, `src/lib/studio/templates.ts`,
`e2e/canvasCollageTemplates.spec.ts`, `e2e/studioWheelZoom.spec.ts` (new),
`src/components/studio/shell/Inspector.tsx`, `src/lib/studio/printQuality.ts` (new),
`src/lib/studio/printQuality.test.ts` (new), `package.json` (registered the new test file).

**Commit references:** `306dd9c` (wheel zoom + collage name-collision fix), `815ab94` (wheel-zoom
e2e coverage), `8aadfff` (3D/room reconciliation docs), `a52a246` (print-quality crop fix).

**CI run references:** `validation.yml` run `52413738487` — **success**; `e2e-playwright.yml` run
`52413743488` — **success** (both against `815ab94`; later commits not yet independently CI-run
as of this writing — see Next safe action).

**Preview references:** none yet this phase.

**External blockers:** none for items done so far.

**Next safe action:** trigger a fresh `validation.yml`/`e2e-playwright.yml` run against the
latest commit (`a52a246`) to cover the pricing-display fix, docs reconciliation, and print-
quality fix together; then move to 04-G (design persistence) and 04-H (mobile) verification, or
— per Section 21's priority order — Universal Studio completion (Section 05, priority #4) if
Canvas Studio's remaining items are judged lower-value than the catalogue-wide gap closure.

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

## Phase 05 — Universal Studio completion: unverified engraving dimensions (Section 05)

**Original requirement:** "For the 18 live engraving products with unknown physical engraving
dimensions: do not display misleading production-scale/resolution info based on a generic
12×16in workspace — use clearly-identified design-only behavior until dimensions are verified."

**Findings:** confirmed by direct code reading that the 18 real, live engraving/sublimation
gift products (`slug.startsWith("engraving-")`, the same convention `BundleConfigurator.tsx`'s
own `isLaserEngravingGift()` already uses — confirmed exactly 18 such live, non-draft products in
the real catalogue via a new audit test) reuse the generic accessory family's `front`/`back`
print area, `{widthIn: 12, heightIn: 16, confirmed: true}` — a real, confirmed dimension for
genuine apparel, but an arbitrary placeholder for a passport holder, cutting board, slate
ornament, etc. `Inspector.tsx`'s print-quality (PPI) warning was computing and displaying a
specific percentage/pass-fail claim against that unverified box for these 18 products too,
which is exactly the misleading "production-scale info" the directive names.

**Fix:** added `isUnverifiedEngravingDimensionProduct(productSlug)` (`src/lib/studio/
engravingCustomization.ts`) and short-circuited `QualityFeedback` (inside `ImageInspector`, in
`Inspector.tsx`) to an honest "Design-only preview — our team will confirm placement, scale and
image quality before production" message for exactly these 18 products, before it ever reaches
the PPI calculation. Every other product's real PPI check is untouched.

**Caught and fixed a real bug while wiring this through, not just a lint nuisance:**
`QualityFeedback` is rendered by `ImageInspector`, a separate component from the outer
`Inspector` — not a nested closure inside it. The first attempt threaded `productSlug` through
`Inspector`'s own props and called it from the `<QualityFeedback>` JSX, but that JSX actually
lives inside `ImageInspector`'s own, separate scope, which had no `productSlug` binding of its
own at all. ESLint's `no-unused-vars` on `Inspector`'s own (genuinely unused) `productSlug`
flagged this correctly — it was not a tooling quirk, it was pointing at a real out-of-scope
reference that would have been a TypeScript compile error. Root-cause fixed by adding
`productSlug` to `ImageInspector`'s own prop list and threading it from `Inspector`'s existing
`<ImageInspector ... />` call site. **Lesson for future phases: when ESLint flags an "unused"
binding that looks obviously used nearby, check which function's scope that usage is textually
inside before dismissing the warning — a large file with multiple sibling sub-components makes
this easy to get wrong by matching on proximity instead of actual lexical scope.**

**Deliberately out of scope:** `CanvasStage.tsx`'s safe-margin dashed-guide rendering for these
same 18 products was NOT touched — the guide is a usability aid, not a literal resolution/PPI
claim, and the directive's wording targets "production-scale/resolution info" specifically. Left
as-is to avoid touching the shared core render path (used by every product) without local visual
verification, for a change the directive's own wording doesn't require.

**Files changed:** `src/lib/studio/engravingCustomization.ts` (new export), `src/lib/studio/
engravingCustomization.test.ts` (4 new tests, including a real-catalogue audit asserting all 18
live `engraving-` products are flagged), `src/components/studio/shell/Inspector.tsx`
(`ImageInspector` now takes `productSlug`, short-circuits to the design-only message),
`src/components/studio/StudioClient.tsx` (passes `productSlug={project.productSlug}` to
`Inspector`).

**Verification:** `npx eslint` clean on all four files. `node --test` on `engravingCustomization.
test.ts` — 10/10 pass, including the real-catalogue audit confirming exactly 18 live products are
flagged. Combined with `pricing.test.ts`/`printQuality.test.ts`/`templates.test.ts` — 58/58 pass.

**Commit references:** `de67935`.

**CI run references:** `validation.yml`/`e2e-playwright.yml` runs `52561156330`/`52561163348`
(against `de67935`/`b5ad1b3`) — validation passed; e2e failed, root-caused below, now fixed in
`0a53942`. A further fresh run is needed to confirm green — see Next safe action.

**Correction — JOURNEY 16's failure was found and traced to a REAL consequence of this
session's own earlier pricing fix, not flakiness, not unrelated:** initial triage (reading only
the failing assertion) wrongly judged this "completely independent of any pricing-chart code
touched this session." Deeper investigation (reproduced identically across two separate CI runs,
`52415564933` and `52561163348` — deterministic, not the PGlite-style flake Section 19 describes)
found the real mechanism: `installStudioMocks`'s synthetic `pricingSnapshot` for this test uses a
flat, chart-unrelated $4/location printing rate that happened to combine with its $12/unit blank
price into a clean $16/unit figure under the OLD naive `priceBreakdown` computation (Phase 09's
"before" state). Phase 09's own fix (`ab131a2`) correctly made the printing component price from
the REAL apparel chart instead (`floorPrintingSubtotal`/`chartForFamily`, matching
`calculateCustomizePrice()`'s checkout-authoritative math) — right for production, where a real
snapshot's rate always matches the live chart it was generated from, but it means this mock's
fictional rate no longer applies, and the test's hardcoded `$400.00` was simply stale. Recomputed
the real total directly against the actual chart (qty 25, 1 location: $300 blank + $375 floored
printing = **$675.00**) and corrected the test's assertion and explanatory comment in `0a53942`,
after confirming (via grep across every e2e spec with a hardcoded `$` assertion) this was the
ONLY test resting on that now-superseded mock convention — `studioQrCodeJourney.spec.ts`'s
`$52.99` assertion uses a REAL product's REAL chart-derived snapshot, unaffected.

**Lesson for future phases, stated plainly: an e2e failure against a mock must be checked for
whether the MOCK'S OWN fixture data is still realistic after a pricing-logic change, not just
whether the production code crashed or behaved illogically.** The first-pass judgment ("uses a
flat mocked price, unrelated to any pricing-chart code touched this session") was the wrong
conclusion reached too quickly — the mock's numbers were exactly the chart-shaped data this
session's own fix changed the meaning of, even though the mock itself wasn't literally edited.

**External blockers:** none.

**Confirmed green:** fresh consolidated `validation.yml`/`e2e-playwright.yml` run (`52563718988`/
`52563727497`, against `5dc8a46`) — both **success**. Covers the engraving-dimension fix, the
checkout empty-cart-flash fix, and this JOURNEY 16 test correction together. The catalogue-wide
exception report (`docs/ROUND-5B-SECTION-05-CATALOGUE-EXCEPTION-REPORT.md`) and Section 10's new
artwork-handoff test coverage (`src/lib/admin/buildZipArchive.test.ts`, commit `46c6690`) landed
after this CI run (docs/test-only, no app code touched by either) — covered by the targeted local
`node --test`/`eslint` runs recorded in their own sections above, not re-run through a fresh full
CI cycle given neither changes application behavior.

**Next safe action:** move to the next unstarted items per Section 21's priority order — Section
07 (40 customer journeys) or Section 11 (admin dashboard), both not yet mapped against evidence.

---

## Phase 08 — Cart/checkout quality: the empty-cart flash (Section 08)

**Original requirement:** "Review and fix the previously disclosed empty-cart flash between
successful payment and confirmation."

**Root cause found:** `CheckoutClient.tsx` renders "Your cart is empty" whenever
`items.length === 0`, with nothing distinguishing a genuinely empty cart from the one-render
window between a successful payment's `clearCart()` call and `router.push()` actually swapping
in the confirmation page — `router.push()` does not unmount the current component
synchronously, so a render can land in between with `items = []`, flashing the empty-cart
message for a frame.

**Fix:** added `justCompletedCheckout` state, set in the same `onSuccess` handler alongside
`clearCart()` so React's automatic batching lands both updates in one render — there is no
render where `items.length === 0` is true and `justCompletedCheckout` is still false. A first
attempt used a `useRef` instead of state; `eslint`'s `react-hooks/refs` rule correctly rejected
it (reading a ref during render is disallowed under this project's React rules) — caught before
it ever reached CI, not a cosmetic nuisance, since a ref read during render here would have
silently failed to prevent the flash on the very next render after being set.

**Files changed:** `src/components/checkout/CheckoutClient.tsx`.

**Verification:** `npx eslint` clean. Verified by direct code reasoning (no automated test
proves this, see gap below): every `items.map(...)` call site in the component is
empty-array-safe, so the extra render this fix tolerates (`items = []`,
`justCompletedCheckout = true`) cannot crash; the two existing e2e assertions on the literal
text "Your cart is empty" are both on `/cart` (`CartView.tsx`), a different component, so this
fix cannot affect them.

**Disclosed test-coverage gap:** no e2e test reproduces this flash or proves the fix, because
no e2e test in this suite drives a full successful payment through the real `SquarePaymentSection`
component at all (every existing checkout e2e test exercises the disabled/blocked or
quote-calculation paths only — confirmed by searching for any existing `window.Square` mock,
found none). Building one needs new test infrastructure (mocking `window.Square.payments()`,
card `tokenize()`, and `/api/checkout/pay`) that doesn't exist yet. Not attempted this phase:
this project's standing laptop-protection rules mean Playwright can't be iterated on locally, so
building unfamiliar SDK-mocking infrastructure for the first time against remote-only CI carries
real risk of several slow, failed round trips for a fix that is already small, low-risk, and
verifiable by direct reasoning. Recorded as real remaining work, not silently skipped.

**Commit references:** `c2778c9`.

**CI run references:** covered by the same fresh `validation.yml`/`e2e-playwright.yml` runs
triggered for Phase 05 (`52561156330`/`52561163348`) — the existing e2e suite will at least
confirm no regression, even though it cannot prove the fix itself.

**External blockers:** none.

**Next safe action:** if a future phase has room, build the `window.Square` mock as new,
reusable e2e infrastructure (benefits every future checkout test, not just this one) and add a
real regression test for this exact flash. Otherwise move on per Section 21's priority order.

---

## Phases not yet started this round

Tracked here by directive section number so none are lost to a future compaction. Each needs its
own "current implementation" pass (much may already be covered by Round 5's own 15/16-DONE work —
see `docs/ROUND-5-MASTER-EXECUTION.md` for what that round already verified) before any new work:

- **Section 05** — Universal Studio completion. The 18 live engraving products' unverified
  physical-dimension fix is **done, see Phase 05 above**. The 92-bag reconciliation is
  **re-confirmed this phase, no rebuilding needed**: Round 5 Phase 2's commit `778d7cd` gave
  every apparel-capability product with no print-cost chart (bags, aprons, etc.) a real "Design
  This Product →" Studio entry via `ProductCustomizer.tsx`'s `quoteOnly` branch — confirmed still
  present and unmodified in the current file, and the real catalogue now has 94 live bag-ish
  products (`categorySlug === "bags"` or a `bags`-containing `subcategorySlug`), all reachable
  through that same branch. Also re-confirmed this phase: Section 06's "QR scannability after
  export" and "editable after reopen" asks are already substantially built —
  `src/lib/studio/qr.ts`'s `validateQrScans()` actually decodes the rendered QR with `jsqr` (not
  just a visual-only check) and is called live from `StudioClient.tsx`, with an automatic "Fix QR"
  fallback to the known-safest configuration when it fails; `QRInspector.tsx`'s destination field
  is a normal non-destructive object patch, editable on reopen the same way every other object
  property already is (per Phase 04-G's design-persistence findings). The catalogue-wide
  exception report is **done**: `docs/ROUND-5B-SECTION-05-CATALOGUE-EXCEPTION-REPORT.md` —
  headline finding: 52 live products (50 `price-list` + 2 `quote-only` `houseProductKind`) have
  zero in-browser Studio access, by deliberate pre-existing design (own code comments confirm
  "not yet"/"that's the whole reason this component exists"), never surfaced catalogue-wide as a
  single consolidated count before. Every other `houseProductKind` confirmed to have real Studio
  access by direct code check.
- **Section 06** — Professional design studio quality (text/artwork/QR editing, apparel
  decoration locations) — largely covered by Round 5's Phase 6/7, needs confirmation against the
  specific new asks (QR scannability after export, editable-after-reopen).
- **Section 07** — All 40 customer journeys (NEW numbering, distinct from Round 4B's old 20) —
  not yet mapped against evidence.
- **Section 10** — Design-to-quote artwork handoff — **done this phase**: the actual completing
  half of the handoff (`buildZipArchive.ts`, shared by both the admin order and quote bulk-
  download routes) had zero dedicated tests — `fileInventory.test.ts` only proves which files get
  resolved, never that they land in the final archive correctly. Added
  `src/lib/admin/buildZipArchive.test.ts` (5 tests, faking the real `archiver` package via
  `node:test`'s `mock.module`): manifest accuracy, per-line folder naming, a null/failed fetch
  silently skipped rather than crashing the whole download, and no folder-name collision between
  two lines sharing an identical product name. Commit `46c6690`.
- **Section 11** — Admin dashboard/order management — not yet assessed against Round 5B's specific
  asks.
- **Section 12** — Backend automation/fulfillment — the 10-step isolated simulation not yet built.
- **Section 13** — Supplier/inventory readiness, including Condé (newly named, not yet
  investigated this engagement).
- **Section 14** — Shipping/pickup completion.
- **Section 15** — Visual polish — the 375px onboarding-hint overlap fix (Round 5 commit
  `508cb00`) is **re-confirmed this phase**: `StudioClient.tsx`'s `top-10 lg:top-3` / `top-14
  lg:top-3` branching is still present and intact, unaffected by this phase's own
  `priceBreakdown` edits to the same file. No new work needed here.
- **Section 16** — Performance baselines. **Confirmed gap, not yet closed**: no Lighthouse CI,
  `web-vitals`, or any other performance-measurement tooling exists anywhere in this repo
  (checked `package.json` and both workflow files — zero matches for "lighthouse" or
  "web-vitals"). Not attempted this phase: building a new Lighthouse CI workflow from scratch,
  with no way to iterate on it locally (standing laptop-protection rules prohibit `next build`/
  `next dev` here), carries real risk of several failed remote round-trips for unfamiliar new
  infrastructure — same reasoning Section 08's Square-mock e2e gap was left for a dedicated future
  pass rather than attempted blind. A real, disclosed remaining gap, not silently skipped.
- **Section 17** — SEO/accessibility. Already substantially covered, re-confirmed this phase:
  real axe-core accessibility auditing exists and runs in the e2e suite
  (`e2e/accessibilityAxeAudit.spec.ts`, `e2e/reflowAndNewContrast.spec.ts`, using
  `@axe-core/playwright`), plus `src/app/sitemap.test.ts`/`src/app/robots.test.ts` for basic SEO
  infrastructure. Not a full audit against Round 5B's exact wording for this section, but not the
  complete-blank-slate gap Section 16 is.
- **Section 18** — Database/migration readiness. **The Production bucket reconciliation is
  done, confirmed with a fresh live query this phase** (not inferred from either doc): queried
  `storage.buckets` on the real `maple-imprint-catalogue` project (`ovqkwedpwmuusnijbxro`)
  directly — `design-uploads` is `public: false`, `product-images` is `public: true` (correctly
  public — it's catalogue imagery, not customer uploads). Confirms Round 5's own Phase 11
  re-check was right and `round4b-whole-project-inventory-2026-12-28.md`'s "still public" claim
  is the stale one. Also checked `storage.objects`' RLS: enabled, exactly one policy
  (`session_scoped_insert_design_uploads`, INSERT only) — no public or broad SELECT policy exists,
  so reads only ever happen through the service-role-signed-URL path (`signedStorageUrl.ts`),
  never a raw public URL. The broader "database/migration readiness" scope beyond this one bucket
  question is still open.
- **Section 19** — **The PGlite resource-contention investigation is done, acted on, not just
  re-diagnosed.** Round 5's own report (`docs/ROUND-5-MASTER-EXECUTION.md`) already found the
  real root cause (several real in-process WASM Postgres instances starting at once under
  `node --test`'s default per-file concurrency, causing native V8/allocator crashes on a GitHub
  Actions runner's limited cores) and a recommended fix (`--test-concurrency=1`), but declined to
  apply it because a blanket flag would slow all ~94 ordinary unit tests too, not just the ~11
  `.pglite.test.ts` files. Applied the scoped version this phase instead (commit `4023d58`):
  `package.json`'s `test` script is now two sequential `node --test` invocations — the 94
  non-pglite files at default concurrency, then the 11 `.pglite.test.ts` files with
  `--test-concurrency=1` — verified the split carries over all 105 files exactly (none dropped or
  duplicated) and smoke-tested the flag locally. Confirmed on the real runner too: fresh
  `validation.yml` run `52567373371` (against `4023d58`) — **success**, `unit-tests` job
  completed in ~2m24s, no timeout or meaningful slowdown from the added serialization. The
  broader "final integration/remote validation
  milestone" scope beyond this specific flakiness fix is still open.
- **Section 20** — The four final report files (`ROUND-5B-OVERNIGHT-REPORT.md`,
  `ROUND-5B-REMAINING-WORK.md`, `ROUND-5B-OWNER-ACTIONS.md`, `ROUND-5B-LAUNCH-CHECKLIST.md`) — not
  yet created; write these last, once enough phases above have real findings to report honestly.
