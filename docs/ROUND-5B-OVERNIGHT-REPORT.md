# Round 5B — Overnight autonomous development report

Written 2026-12-29, at the close of the "ROUND 5B — OVERNIGHT AUTONOMOUS DEVELOPMENT, FUNCTIONAL
COMPLETION AND LAUNCH PREPARATION" session. Full, section-by-section working notes with code
references, commit hashes, and CI run IDs for every claim below live in
`docs/ROUND-5B-OVERNIGHT-EXECUTION.md` — this document is the honest executive summary; that one
is the evidence.

**This is not a claim that the project is complete.** Several directive sections are not yet
closed, and a few require the owner's own input (new photography, supplier decisions, live
payment/shipment tests) before they can be closed at all — see
`docs/ROUND-5B-REMAINING-WORK.md` and `docs/ROUND-5B-OWNER-ACTIONS.md`. Automated tests passing
is not treated here as proof the whole product is ready to launch.

## What actually happened this session, in one paragraph

Started from Round 5's own 15/16-phases-DONE state. Found and corrected two stale "not yet
done" claims in Round 5's own checklist (3D/room visualization was already built; the 375px
onboarding-hint fix already held) before building anything new on top of them. Built the one
genuinely missing Canvas Studio interaction (Ctrl/Cmd+wheel zoom) and root-caused a real UX
hazard in the collage tool (two Layers-panel rows sharing one name). Quantified the commercial
side effects of a prior pricing-floor fix with real dollar figures and fixed a real display-
divergence bug it had introduced. Closed a real, misleading-pricing-claim gap for 18 live
engraving products. Found and fixed a real empty-cart UI flash between payment and order
confirmation. Caught, root-caused, and correctly fixed (in the test, not the already-correct
production code) a CI failure that a first-pass read wrongly dismissed as unrelated. Added
isolated test coverage for the order/quote artwork handoff, which had none. Reconciled the
Production storage bucket's real configuration with a live query, correcting a stale report.
Applied — not just re-diagnosed — the fix for a previously-documented, previously-deferred CI
flakiness pattern. Generated a new, evidence-based catalogue-wide exception report. Every
substantive code change was verified through real CI (`validation.yml`/`e2e-playwright.yml` on
GitHub Actions), never assumed from a local shell exit code alone, consistent with the standing
laptop-protection rules that forbid local builds/Playwright on this machine.

## Findings and fixes, by Section 21 priority order

### 1–2. Data-loss prevention / Pricing integrity

No data-loss issue found or introduced. Pricing integrity (Section 09): the monotonic-floor
fix from earlier in Round 5B was reviewed for its own side effects, as the directive asked.
Found it is mathematically necessary (not a bug) but had been understated — the real gap
between a tier's displayed rate and the floored charge is as much as **$201** at the apparel
chart's 71-unit boundary, not "a few dollars." More importantly, found and fixed a real
display-divergence bug: the live Studio-page price estimate (shown to a customer while
designing) wasn't applying the floor at all, so it could show a lower number than what checkout
actually charged. Checkout's own number was always correct — this was a "the total changed at
checkout" trust problem, not a money-safety bug — but it's fixed now, and the two numbers are
locked together by a new test that can't let them drift apart again.

### 3. Canvas Studio

Added the one confirmed-missing interaction (Ctrl/Cmd+wheel zoom). Root-caused and fixed a real
collage-tool UX hazard (a decorative label and its fillable photo slot shared an identical name
in the Layers panel — a customer could click the wrong one with no error feedback). Found and
fixed a real print-quality-warning bug: it ignored the customer's own crop, so a tight crop on a
large photo could show a falsely optimistic "looks good" message. Reconciled a false "still
missing" claim about 3D/angled/room visualization — it was already fully built (orbit controls,
depth-accurate rendering, a real room backdrop with an honest disclaimer) — leaving one real,
narrower, owner-gated gap: only one room photo exists where the directive asks for several.

### 4. Universal Studio completion

Closed the one confirmed catalogue-wide customization gap this phase found: 18 live engraving
products were getting a specific, fabricated-by-reuse PPI/resolution claim computed against an
unrelated generic 12×16in print area. They now show an honest "design-only, we'll confirm
placement and quality" message instead. Generated a new catalogue-wide exception report
(`docs/ROUND-5B-SECTION-05-CATALOGUE-EXCEPTION-REPORT.md`): 52 live products across the whole
catalogue have zero in-browser Studio access at all, by deliberate pre-existing design, never
previously surfaced as a single consolidated count. Re-confirmed (not rebuilt) that the earlier
92/94-bag Studio-access fix and the QR-scannability/editable-after-reopen features are already
solid.

### 5. Cart editing / design preservation

Found and fixed a real bug: the cart page briefly flashed "Your cart is empty" between a
successful payment and the confirmation page appearing, because the component had no way to
tell "genuinely empty" apart from "just cleared, navigating away." Fixed with a one-line state
flag that rides along with the existing `clearCart()` call. No automated test proves this fix
yet — building one needs new Square-SDK-mocking test infrastructure that doesn't exist in this
suite, and building it blind against remote-only CI (no local Playwright) was judged too risky
for this phase; disclosed as real remaining work, not silently skipped.

### 6. Design-to-quote / artwork handoff

Added isolated test coverage for the one piece of this handoff that had none: the ZIP-archive
assembly staff download to get a customer's artwork. The underlying resolution logic already
had good tests; the assembly step (folder naming, manifest accuracy, what happens when a file
can't be fetched) did not.

### 7–12. Admin / customer journeys / mobile / shipping / payment-DB / performance

Lightly surveyed, not deeply audited this phase (see `docs/ROUND-5B-REMAINING-WORK.md` for the
honest accounting of what was and wasn't checked). One concrete, confirmed gap found and
disclosed: **no performance-baseline tooling exists in this repo at all** (no Lighthouse CI, no
`web-vitals` instrumentation) — not attempted to build from scratch this phase given the same
no-local-iteration risk as the Square-mock gap above.

### Cross-cutting: CI/test infrastructure (Section 19)

A previously-documented, previously-deferred CI flakiness pattern (native WASM/V8 crashes from
running ~11 real in-process Postgres test files concurrently alongside ~94 ordinary unit tests)
was actually fixed this phase, not just re-diagnosed again: the pglite-backed tests now run in
their own serialized invocation, confirmed clean on the real CI runner with no meaningful
slowdown.

### Database/migration readiness (Section 18)

Reconciled the Production `design-uploads` storage bucket's real configuration with a fresh,
direct Supabase query: it is private (`public: false`), with RLS enabled and exactly one
restrictive policy. This corrects a stale claim in a prior inventory document that it was "still
public" — that claim was never actually checked live.

## What was explicitly NOT done, and why

See `docs/ROUND-5B-REMAINING-WORK.md` for the full list. In short: anything requiring a real
payment, a real shipment, new photography, a supplier-integration decision, or building
unfamiliar test infrastructure from scratch against remote-only CI was deliberately left for the
owner or a future, better-resourced pass — consistent with this session's standing
authorization boundaries, not an oversight.

## A note on how this report was produced

Every specific number, file, commit hash, and CI run ID in this document and in
`docs/ROUND-5B-OVERNIGHT-EXECUTION.md` was pulled from this session's own real tool output —
`git log`, real `node --test` runs, real `eslint` runs, real GitHub Actions run IDs checked via
`gh run view`, and one live Supabase query. Nothing here is a progress percentage or a summary
written from memory of what was "probably" done.
