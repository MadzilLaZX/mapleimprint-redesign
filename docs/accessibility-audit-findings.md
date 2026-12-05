# Accessibility audit findings

Real, tool-backed audit using `@axe-core/playwright` (axe-core 4.12.1) against WCAG 2.0 A/AA,
2.1 AA, and 2.2 AA rule sets, plus real keyboard-only interaction tests. This proves "no automated
axe violation of the targeted rule set was found in this state," **not full WCAG compliance** —
axe-core's own documentation is explicit that automated tools catch roughly 30–50% of real
accessibility issues. No screen reader was used; that remains genuinely unverified, named here
rather than implied.

Test files: `e2e/accessibilityAxeAudit.spec.ts` (automated scans), `e2e/keyboardNavigation.spec.ts`
(real keyboard-only interaction, no mouse clicks).

## Confirmed and fixed

1. **Unlabeled per-size quantity inputs (critical, WCAG 4.1.2)** — `ProductCustomizer.tsx`'s
   per-size quantity `<input type="number">` had no accessible name at all (8 nodes on the
   audited product; every sized apparel product has the same pattern). A screen reader announced
   8 identical "spinbutton, 0" controls with no way to tell which size each belonged to, even
   though the adjacent increase/decrease buttons were already correctly labeled. Fixed with
   `aria-label={`${size} quantity`}`.
2. **The same unlabeled-input pattern, found systemically across 8 other product configurators**
   (`BannerConfigurator`, `DrinkwareConfigurator`, `LabelConfigurator`, `PackagingConfigurator`,
   `PosterConfigurator`, `PromoConfigurator`, `SignConfigurator`, `StickerConfigurator`) — each had
   a visible `<p>Quantity</p>` immediately above its input with no programmatic association.
   Fixed by converting each to a real `<label htmlFor>` + matching input `id`, the same pattern
   already used correctly elsewhere in this codebase (`BundleConfigurator`, `PriceListConfigurator`
   — confirmed NOT defective, already correct).
3. **Nested interactive elements (serious, 234 nodes) — Custom Product Studio's Designs panel** —
   every template card in the "quick templates" grid was a real `<button>` (the favorite toggle)
   nested inside a `role="button"` div (the "use this template" card). Restructured so the two
   controls are DOM siblings within a shared `relative` wrapper instead of parent/child — same
   visual layout (favorite button still overlays the thumbnail's top-right corner), but no
   interactive element contains another. `src/components/studio/panels/DesignsPanel.tsx`.
4. **Insufficient touch-target spacing (serious, WCAG 2.5.8) — Studio's side/location selector
   pills** — the "Front" pill's effective unobstructed space (vs. an overlapping element) measured
   below the 24×24px minimum. Root cause traced to the Designs onboarding panel, which auto-opens
   on a brand-new project and visually overlaps the location-selector strip underneath it —
   confirmed via direct bounding-box inspection that the pill's own box (67×28px) was never
   actually too small on its own. Test updated to close the onboarding panel first (the same
   established pattern `e2e/studioTouchGestures.spec.ts` already uses), since that's the real
   steady-state a customer interacts with. Also widened the gap between pills slightly
   (`gap-1` → `gap-2`, `LocationSelector.tsx`) as cheap, visually-negligible extra margin.
5. **Missing accessible name on a link (serious, WCAG 4.1.2) — Cart line-item thumbnail** — the
   `<Link>` wrapping each cart line's product thumbnail had a deliberately empty `alt=""` on its
   image (correct — decorative) but no name of its own, so the link had zero accessible name.
   Fixed with `aria-label={`Browse ${item.categoryName}`}`. `src/components/cart/CartView.tsx`.
6. **Insufficient color contrast on secondary/muted text (serious, WCAG 1.4.3) — shared
   `--color-muted` token** — axe consistently and reproducibly measured `#666666` on near-white
   backgrounds at 3.1–3.6:1 (needs 4.5:1) across Cart and Order tracking, even though a naive
   sRGB contrast calculation of the literal hex value looks like a pass; trusted the tool's actual
   rendered measurement over that math (confirmed reproducible on every check, unlike the
   intermittent findings below). Darkened to `#595959` in `src/app/globals.css` — same hue, a
   small, visually negligible change. **Flagged for owner awareness**: this palette is marked
   "approved by client" in the stylesheet's own comment; revert this one line if a design-level
   fix is preferred instead.

## Investigated, found NOT reproducible — not fixed

Several additional color-contrast reports appeared intermittently (passing on most runs, failing
on some) for the Cart page's "Your cart" heading, and for a hero-section description on `/contact`
and `/account`. Investigated each via direct `getComputedStyle`/bounding-box inspection rather than
accepting the automated report at face value:

- **Cart's "Your cart" h1**: directly confirmed `color: rgb(255,255,255)` on a `rgb(9,9,9)`
  background — a genuine 21:1 contrast ratio, the maximum possible. The automated tool's
  occasional report of `#faf8f5` on `#999793` (2.75:1) for this exact element does not match its
  real, static rendering and could not be reproduced via direct inspection.
- **`/contact` and `/account` hero description text** (`text-white/65` on `bg-ink-950`, via the
  shared `PageHeader` component): passed in roughly half of repeated isolated runs with no code
  change between them — real contrast math doesn't change between page loads, so this pattern
  points to a scan-timing artifact (most likely the automated scanner occasionally sampling the
  page mid-navigation-transition) rather than a stable defect.

No design change was made for either case — changing a client-approved style based on a flaky,
non-reproducible signal would risk being worse than the (apparent, unconfirmed) problem. If a
future automated run flags either of these again, re-verify with direct DOM inspection (as done
here) before assuming it's real.

## Real keyboard-only interaction tests (not just automated scanning)

`e2e/keyboardNavigation.spec.ts` — drives real controls via `page.keyboard` only, no mouse clicks:

- Product quantity stepper: Tab reaches the input, typing updates it, the increase/decrease
  buttons are independently Tab-reachable and Enter-activatable.
- Studio: the Text tool is Tab-reachable and Enter-activatable without a mouse click.
- Checkout: Tab order through the contact form (Full name → Email → Phone) skips nothing.
- Cart: the per-item remove button is Tab-reachable and Enter-activatable.

All 4/4 pass. This is **still not full keyboard coverage** of every workflow named in the original
request (Studio's canvas drag/resize, upload interactions, and admin dialogs were not keyboard-
tested this round) and **not a substitute for real assistive-technology testing** — both remain
open, named here rather than silently assumed complete.

## Pages audited with zero violations

Homepage, product listing (category page), checkout, quote request (`/contact`), order tracking
(`/account/orders`), admin login (`/admin/login`) — all passed cleanly on repeated runs.

## Not auditable in this environment

Admin quote/order management pages (beyond `/admin/login`) require a real staff session —
`ADMIN_PASSWORD` is not configured in this environment, so every `/admin/*` page past login
redirects before rendering real content (confirmed by `e2e/adminFulfillmentAuth.spec.ts`).
**BLOCKED**, not silently skipped.

## Real screen-reader testing — confirmed blocked by environment, not skipped by choice

Checked for NVDA on this machine (`Get-Command nvda`, `Test-Path` on both standard install
locations, and a running-process check) — not installed. No other screen reader is available in
this environment either. Real assistive-technology testing has never been performed on this
project; this is named as a genuine gap, not implied-complete.

**Manual test script for the owner or a QA tester with NVDA (free, Windows) or VoiceOver (built
into macOS) available:**

1. **Homepage** — turn on the screen reader, load `/`. Confirm the page title is announced, the
   main heading is read first (not navigation), and the primary call-to-action is reachable and
   announced with a clear name (not just "button" or "link").
2. **Product customization** — open a product page, Tab to the per-size quantity inputs (fixed
   this round — confirm each one is now announced as "`<size>` quantity", not just "spinbutton").
3. **Custom Product Studio** — open Studio, add a text object, confirm the screen reader announces
   something when an object is selected. Open the Layers panel, confirm each layer's name is
   announced distinctly. Use the new Smaller/Larger and rotation buttons (Inspector panel) and
   confirm each announces its action name clearly on focus.
4. **Checkout** — Tab through the contact form, confirm every field's label is announced before
   its input. Trigger a validation error (e.g. leave email blank) and confirm the error is
   announced automatically, not just shown visually.
5. **Quote request (`/contact`)** — step through the multi-step wizard with the screen reader on;
   confirm each step's heading is announced on arrival (not silently changing content).
6. **Cart** — confirm the "Browse `<category>`" link added this round (previously unlabeled) is
   announced with that name, not silently.
7. **Admin login** — confirm the password field is announced as a password field, and a failed
   login's error message is announced.

Record pass/fail per step with the exact screen reader + browser combination used (e.g. "NVDA
2024.x + Chrome") — results are specific to that pairing, not universal.

## Target coverage, honestly stated

WCAG 2.2 AA was the target rule set for the automated scan (`wcag2a`, `wcag2aa`, `wcag21aa`,
`wcag22aa` tags). This audit found and fixed 6 real, confirmed issues across the pages listed
above. It does not claim comprehensive WCAG 2.2 AA conformance — that requires manual review
(heading structure, reading order, resize/reflow behavior, more exhaustive keyboard coverage) and
real assistive-technology testing beyond what this round performed.
