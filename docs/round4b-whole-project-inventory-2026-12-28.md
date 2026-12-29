# Whole-project remaining-work inventory (2026-12-28)

**Scope and method.** This is the 7-category inventory the owner asked for once Round 4B's phases
were done (see `docs/round4b-progress-checkpoint.md` for exactly what Round 4B did this session,
with real CI run links as evidence). It is grounded in three kinds of evidence, each labeled below:
direct re-verification this session (code read, command run, or CI result, right now); carried
forward from `docs/round4-consolidated-report.md` (2026-12-27, the end-of-Round-4 snapshot on this
exact branch, one session before this one — not re-verified here but not contradicted by anything
found this round either); and explicitly flagged items from older, wider-scope reports (chiefly
`docs/maple-imprint-master-readiness-report.md`, 2026-12-23) that describe branch/commit states
this report did not re-check.

**A reconciliation note, found while preparing this report, not assumed:** the current branch
(`feature/wall-art-unit-pricing-universal-studio`) branches from `master` at commit `3358372` —
confirmed via `git merge-base` — and is 131 commits ahead, 0 behind. `master` itself is still at
that same commit (no merge has happened, consistent with the standing "no merge into master"
restriction). Several items `maple-imprint-master-readiness-report.md` (2026-12-23) listed as "not
yet merged" on a separate branch (`fix/studio-pricing-integrity`) **are already merged into this
branch's own history** — confirmed directly: `git log --oneline --all | grep pricing-integrity`
shows `f89381b Merge fix/studio-pricing-integrity: server-authoritative CUSTOM pricing recompute`,
and `src/lib/checkout/priceCartItem.ts` currently contains the described
`houseProductQuoteInput`/`recomputeHouseProductTotalCents()` machinery. Treat this branch, not that
older doc, as authoritative for pricing-integrity status. This report does **not** attempt a full
line-by-line reconciliation of every other docs/ file against every historical branch — there are
70+ files under `docs/`, some describing branches/sessions this report has no way to independently
re-verify without Production access this session wasn't granted. Where a claim below is carried
forward rather than freshly checked, that's stated explicitly.

---

## 1. Completed / verified

Evidence: direct this-round CI runs (linked) or direct code/command checks just run.

- **Individual retail pricing** — `catalogueDisplayPrice()`'s "FULL CATALOGUE AUDIT" test: 1,909
  products, 0 failures (carried forward from Round 4, re-confirmed structurally sound — this
  exact test is still in the suite and was part of this round's 894/894 unit-test pass).
- **Server-side pricing integrity for every house-product kind** (not just apparel/headwear) —
  confirmed merged into this branch (see reconciliation note above), covered by unit tests.
- **Round 4B Phase 8 — restored customer journeys 1–8, 10, 11, 16–18**: fully green on Desktop
  Chrome + Mobile Chrome, [CI run 52179886545](https://github.com/MadzilLaZX/mapleimprint-redesign/actions/runs/52179886545).
- **Round 4B Phase 9 — design-to-quote and staff handoff**: verified by full source-level audit
  (not a new test — `POST /api/quote` has real external side effects, see that phase's own notes).
  Admin-auth gating, signed-URL file delivery, and the full `QuoteCartHandoff` → `QuoteRequestLine`
  path all confirmed sound.
- **Round 4B Phase 10 — 8-breakpoint visual sweep**: 208 (surface × breakpoint × project)
  combinations, all green, [CI run 52191212996](https://github.com/MadzilLaZX/mapleimprint-redesign/actions/runs/52191212996).
  One real mobile defect found and fixed (Studio `TopBar` product-name truncation).
- **Round 4B Phase 11 — validation suite**: new CI workflow (`.github/workflows/validation.yml`)
  runs lint, typecheck, a real production build (statically generates 1,900+ product pages — log-
  confirmed, not just "exit 0"), and the full unit suite (894/894 passing, confirmed by running it
  directly this session) on every push. Lint is 0 errors (confirmed directly this session).
- **Low-memory CI infrastructure** — `.github/workflows/e2e-playwright.yml` +
  `docs/LOW-MEMORY-DEVELOPMENT.md`: moved all heavy Playwright/build work off the developer laptop
  after repeated full-system OOM crashes. Both workflows are green and reusable for future rounds.
- **Canvas Prints real Studio photo editor**, **Dedicated Engraving Studio architecture**,
  **Blank Studio generic pricing path**, **universal product-customization audit** — all carried
  forward from Round 4's consolidated report; nothing found this round contradicts them.
- **Customer artwork privacy (staging)** — `design-uploads` bucket is private on staging (confirmed
  this round via `supabase/staging-baseline/002_storage_bucket.sql`). Production's bucket is a
  separate, still-open item — see category 6.

## 2. Implemented, awaiting verification

- **Pricing-integrity branch's real-world behavior on Production data** — the mechanism is merged
  and unit-tested on this branch, but (per Round 4's own report) a deeper cost-vs-price margin
  audit against live supplier cost data was never performed, for lack of a fresh live supplier-cost
  feed. Carried forward, not re-attempted this round (no new supplier-cost access appeared).
- **28 engraving products' Studio pipeline** — architecturally complete (parser, configurator,
  pricing, checkout guard) but every product stays `status: "draft"`, triple-gated unreachable.
  This is a correct, deliberate gate (see category 4), not an unverified bug — listed here only
  because the *code path itself* has never been exercised end-to-end against a live, published
  engraving product.
- **Square sandbox webhook delivery** — per Round 4's report, last directly confirmed 2026-11-22;
  a full month+ has now passed with no re-check. Needs a 2-minute owner check in the Square
  dashboard or admin panel next time either is open — not a code fix, not re-verified this round
  (no Square/Production access available in this session).
- **Chit Chats real shipment/rate test** — per existing docs, no real shipment has ever been
  created against the live Chit Chats account. Unchanged this round.
- **Admin fulfillment transition (authenticated path)** — `e2e/adminFulfillmentAuth.spec.ts`
  proves the *unauthenticated* 401/redirect behavior (confirmed again this round, still passing).
  The *authenticated* click-through (login → view a real paid order → transition its fulfillment
  status) has never been exercised in this environment, because `ADMIN_PASSWORD`/
  `ADMIN_SESSION_SECRET` have no known value here — a standing, disclosed limitation across this
  entire engagement, not new.

## 3. Incomplete engineering work

- **Phase 9's two disclosed, non-blocking gaps** (this round): `decorationMethod`/`placements` are
  captured once per quote, not once per line — a multi-item quote with different decoration needs
  per product conflates them into one shared value. Low priority; no reported customer confusion
  tied to it yet.
- **Phase 10's one disclosed, non-blocking gap** (this round): Studio's onboarding hint overlaps
  the Mode B "Illustrative Template" badge at 375px. Cosmetic, not blocking any action.
  `QuoteRequest.message` column is dead (schema exists, current `QuoteWizard` form never
  populates it) — harmless, but worth either wiring up or removing in a future pass.
- **Canvas Prints room-scene visualization / deeper editing tools** (Round 4's Phase 4/5) — not
  built; the current contain-fit editor is the real, shipped baseline, not a placeholder.
- **SEO audit, performance re-measurement, accessibility re-audit, tax-rate re-verification against
  current official sources, n8n/Drive readiness, inventory-sync readiness** — each explicitly
  flagged "not started this round" in `maple-imprint-master-readiness-report.md` (2026-12-23) and
  not touched since (nothing in Round 4 or Round 4B worked in these areas). These are real,
  substantial, not-yet-scoped pieces of work, not small gaps — each likely warrants its own
  focused round rather than a shallow pass bundled into general bug-fixing.
- **Full historical docs/ reconciliation** — as noted above, 70+ docs exist across many rounds,
  some describing different branches/commits. No one has done a single pass to retire or merge the
  stale ones; this report does not attempt that either, beyond the one reconciliation it needed to
  make its own claims accurate.

## 4. Owner action required

1. **28 engraving products' physical sample approval** — genuinely blocked on the owner measuring
   real blanks and approving a sample; not something a coding session can close.
2. **36 live apparel SKUs with no product photo, and 939 products with no back photo** (Round 4
   figures) — needs new photography or supplier image access.
3. **Try the SanMar Media Content self-service login** before sending any drafted supplier outreach
   email (Round 4's finding: this may be much faster than formal EDI credentials). Three outreach
   emails (SanMar/S&S/Joto) remain drafted, not sent — owner approval required before sending any
   external communication.
4. **Confirm Production Supabase backups are enabled/recent** — blocks all migration work below.
5. **Review/approve the pending migration batches.** Migration count has moved to `028` as of this
   session (`supabase/migrations/001`–`028`); `docs/migration-status-reconciliation-2026-12-23.md`'s
   7-compatible/7-low-risk/12-sequential breakdown was against `027` and has not been re-diffed
   against Production this round (no Production Supabase access in this session).
6. **GST/HST(+QST) registration confirmation, one real Chit Chats box measurement, Square
   dashboard production-mode + webhook confirmation, one real refunded payment test** — all
   standing, owner-only items carried forward unchanged from Round 4.
7. **A real `ADMIN_PASSWORD`/`ADMIN_SESSION_SECRET`** in whatever environment is used to actually
   exercise the authenticated admin fulfillment/quote-status-change path before relying on it in
   production use.

## 5. External supplier dependencies

- **SanMar**: 669/669 SanMar-sourced products' images blocked by SanMar's own CloudFront referer
  restriction (Round 4 figure, catalogue-wide). The Media Content PromoStandards service is the
  live lead (see category 4, item 3).
- **S&S Activewear**: dealer API confirmed a dead end for images (points at the same blocked CDN).
- **Joto**: data feed/image options still only drafted as an outreach question, not resolved.
- **Square**: Production credentials live (per Round 4); one real sandboxed payment+refund test and
  webhook-subscription re-confirmation remain owner-only, unverifiable without their dashboard.
- **Chit Chats**: integration built, but zero real-world shipments/rate calls ever placed against
  the live account — the actual carrier relationship is still functionally untested end to end.

## 6. Critical pre-payment blockers

Everything that must be resolved, independent of each other, before `CHECKOUT_DISABLED` could ever
safely become `false` in Production:

1. **The env-var-based kill switch itself is fail-open, not fail-closed**: `isCheckoutDisabled()`
   (`src/lib/checkout/checkoutKillSwitch.ts`) returns `true` (disabled) only when
   `CHECKOUT_DISABLED` is literally the string `"true"` — if that variable were ever accidentally
   unset in Production, checkout would silently become *enabled* by default, not disabled. This is
   existing, deliberate architecture (confirmed by reading the module directly this round), not a
   new defect — but it means the one thing standing between "no real payments" and "real payments"
   is a single correctly-set environment variable, with no independent, redundant guard. Worth the
   owner's explicit awareness before go-live, even though changing this is a real design decision
   (not an autonomous one to make without discussion).
2. **CORRECTION (Round 5B, 2026-12-29): this claim was wrong when checked live.** This item
   said the Production `design-uploads` bucket was still public, based on reading a SQL script's
   own comment and a readiness-check script — not a live query against the real bucket. Round 5's
   own Phase 11 work (same day as this doc) and Round 5B both independently queried
   `storage.buckets` directly against the real `maple-imprint-catalogue` project
   (`ovqkwedpwmuusnijbxro`) and found `design-uploads` is `public: false`, with RLS enabled and
   exactly one policy (session-scoped INSERT only, no public/broad SELECT) — i.e. the cutover
   this item describes as "prepared, not executed" had, in fact, already happened by this date.
   Left the original paragraph below for the historical record, but do not trust it over a fresh
   live check.
2. **Production `design-uploads` storage bucket is still public** (confirmed this round via
   `supabase/staging-baseline/002_storage_bucket.sql`'s own comment and
   `scripts/production-readiness-checks.sql`'s dedicated check). Staging's equivalent bucket is
   already private. `docs/private-bucket-cutover.md` already has the cutover plan — this is
   prepared, not executed, consistent with standing restrictions.
3. **Production Supabase backup/recency confirmation** (category 4, item 4) — flipping any
   migration on without this confirmed is the single highest-blast-radius action available in this
   whole project.
4. **One real, owner-executed Square sandbox payment + refund test**, and **one real Chit Chats
   shipment**, before trusting either integration with real customer money or real customer
   packages. Neither can be simulated responsibly from this session.
5. **GST/HST(+QST) registration status** must be confirmed correct before any real sale — tax
   miscalculation on live transactions is a compliance issue, not just a bug.
6. **`ADMIN_PASSWORD`/`ADMIN_SESSION_SECRET` must exist and be known to actual staff** before
   go-live, since the only way to act on a real paid order (fulfillment status, refund initiation
   context, quote follow-up) is through the authenticated admin path that has never been
   exercised end-to-end in any environment available to this engagement.

## 7. Safe-to-wait, post-launch improvements

- SEO audit and performance re-measurement (Lighthouse baseline is from 2026-12-20; the one
  measured regression-sized win since, the footer logo optimization, hasn't been re-measured).
- Accessibility re-audit (last full pass found and fixed 6 defects across 10 pages; nothing
  touched accessibility broadly since, though Phase 10 this round did fix one real mobile-only
  Studio defect and already follows the established `aria-label`-when-hiding-visible-text pattern).
- n8n/Google Drive readiness and inventory-synchronization readiness (both explicitly "not started"
  since 2026-12-23, no customer-facing symptom reported).
- Canvas Prints' room-scene visualization and deeper in-Studio editing tools (a genuine net-new
  feature, not a gap in what already ships).
- `QuoteRequest.message`'s dead column (category 3) and the quote-level-not-line-level
  decoration-method field (category 3) — both real but low-priority, no reported confusion.
- Full historical `docs/` cleanup/reconciliation across rounds — valuable for whoever picks this
  project up next, not customer-facing.

---

## Effort estimate (rough, not false-precision)

| Work item | Rough effort | Who |
|---|---|---|
| Try SanMar Media Content login; send approved outreach emails | 1–2 hours | Owner |
| Confirm backups, review/approve migration batches 1-by-1 | 0.5–1 day spread over owner availability | Owner + a careful follow-up session |
| Square sandbox payment+refund test, Chit Chats real shipment, GST/HST confirmation | 2–4 hours total | Owner (external systems) |
| Set a real `ADMIN_PASSWORD`/session secret and exercise the admin path once | 30 min | Owner |
| Engraving physical sample approval (per product, as supplies allow) | Owner's own production schedule | Owner |
| Photography gap closure (36 apparel SKUs + 939 back photos) | Days to weeks, supplier-dependent | Owner/supplier |
| SEO + performance + accessibility re-audits (3 separate focused passes) | 1–2 days each | Future session(s) |
| n8n/Drive + inventory-sync readiness | 1–2 days each | Future session(s) |
| Docs reconciliation across all rounds | 0.5–1 day | Future session, low urgency |

## Shortest responsible path to launch (checkout activation)

1. Owner confirms Production Supabase backups are enabled and recent.
2. Review and approve the pending migration batches (`docs/migration-status-reconciliation-2026-12-23.md`'s
   framework, re-diffed against the current `028` state first).
3. Owner sets a real `ADMIN_PASSWORD`/session secret in whatever environment will run fulfillment,
   and does one authenticated click-through to confirm the admin path actually works end to end.
4. Owner runs one real Square sandbox payment + refund, and reconfirms webhook subscription status.
5. Owner places one real Chit Chats test shipment/rate request against the live account.
6. Owner confirms GST/HST(+QST) registration and rate correctness for this business specifically.
7. Confirm the Production `design-uploads` bucket cutover to private (plan already exists in
   `docs/private-bucket-cutover.md`) before any real customer artwork can flow through a live
   checkout.
8. Only after 1–7: flip `CHECKOUT_DISABLED` to `false` in Production, as one deliberate,
   owner-approved action — never bundled with any other change, per standing restrictions.

Everything else in this inventory (photography gaps, engraving product approvals, SEO/performance/
accessibility re-audits, supplier outreach) can proceed in parallel or after checkout activation —
none of it blocks the above sequence.
