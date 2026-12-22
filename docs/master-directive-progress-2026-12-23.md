# Master directive progress — "Production deployment and comprehensive website improvement" (2026-12-23)

**Purpose**: resumable checkpoint for the 16-phase autonomous directive issued 2026-12-23. If this
session is interrupted or compacted, read this file first — it preserves the original objectives,
restrictions, and exactly what's done/in-progress/queued. Does not repeat the detailed evidence
already in `docs/autonomous-work-checkpoint.md` (2027 lines, prior rounds) or
`docs/launch-readiness-2026-12-23.md` (17-area status as of immediately before this directive) —
read those for history, this file for THIS directive's own progress only.

**Standing restrictions for the entire directive** (do not re-derive, just obey):
No Production checkout enablement, no CHECKOUT_DISABLED changes, no real payments/refunds, no
postage/inventory/subscription/infrastructure purchases, no Production env var changes, no
Production migrations, no real customer data copy/export, no Production Supabase changes, no
storage permission changes, no DNS/VPS changes, no emails, no real webhooks, no supplier/customer
contact, no ads, no real orders, no credential exposure, no circumventing supplier access
restrictions, no bypassing branch protections, no deleting branches, no destructive repo cleanup.
Only the exact Phase 0 storefront release may reach Production — everything else is feature
branches + Preview only, no further Production deploys without separate approval.

## Phase 0 — Production deployment: COMPLETE ✅

Verified, not duplicated:
- `gh auth status` → authenticated as `MadzilLaZX`.
- `origin/master` tip: `3358372` (merge of `release/storefront-candidate` @ `6a5895a`, which
  matches the user's stated "previously verified commit" exactly — branch unchanged since).
- Vercel Production deployment `dpl_FdXUwh9Bcv89XatkiSnqYjE1uDRU`: `READY`, serving
  `mapleimprint.ca` + `www.mapleimprint.ca`.
- Rollback target unchanged: `dpl_3dVKm1oH1NY3vjsxz7e3wMfZ5JLJ` @ `0d66046`.
- Live verification already performed in the prior turn (homepage apparel-first rail, T-shirt
  category 171/299 real photos matching the independently-verified figure, cart counter, mobile
  layout, quote wizard, Studio Customize button, `CHECKOUT_DISABLED=true` re-confirmed via Vercel
  env API) — not re-run here per "do not repeat unnecessary tests."

No further action needed on Phase 0. All new work proceeds on feature branches only.

## Phase 1 — Product photograph recovery

### 1.1 Catalogue image inventory — IN PROGRESS
Building a machine-readable inventory script (`scripts/catalog-image-inventory.mjs`) covering every
category: per-product image-source host, resolved/blocked/missing classification, colour-photo
completeness, Studio-mockup readiness. Reuses the same resolution logic (`heroImageFor` +
`isKnownUnreliableImageHost`) already verified to reproduce ChatGPT's live-browser T-shirt count
exactly (171/299).

### 1.2 Authorized supplier image resources — QUEUED
Research PromoStandards Media Content service support, SanMar/S&S/Joto dealer image portals,
manufacturer-provided libraries. Read-only research + documentation, no outreach, no scraping.

### 1.3 Import pipeline improvements — QUEUED (depends on 1.2 findings)

### 1.4 Graceful image-failure audit — QUEUED

## Phase 2 — Customer journey audit — NOT STARTED
Scope: 9 full journeys (A–I) with real Playwright + screenshots. Large undertaking; queued behind
Phase 1/6.

## Phase 3 — Visual/motion/mobile audit — NOT STARTED

## Phase 4 — Catalogue & shop experience audit — NOT STARTED

## Phase 5 — Studio deep review — NOT STARTED

## Phase 6 — Pricing integrity — IN PROGRESS
6.1: extending `fix/studio-pricing-integrity` to the remaining ~9 house-product pricing kinds
(stickers, banners, labels, posters, signs, promo, packaging, business cards, drinkware). Branch
already exists with apparel/headwear done; continuing on the SAME branch per the directive's
explicit instruction ("Continue the work already completed on fix/studio-pricing-integrity").
6.2/6.3: queued.

## Phase 7 — Cart/checkout prep (sandbox only) — NOT STARTED

## Phase 8 — Backend/order automation (synthetic only) — NOT STARTED

## Phase 9 — Database & defensive security readiness
9.1 (migration reconciliation): QUEUED — real conflicting info exists across historical docs, worth
resolving.
9.2 (defensive code review): NOT STARTED.

## Phase 10 — Performance — NOT STARTED (baseline exists from 2026-12-20: 2.8–3.4s LCP on Preview)

## Phase 11 — SEO — NOT STARTED

## Phase 12 — Accessibility — NOT STARTED (prior audit exists, 6 defects fixed — see
`docs/accessibility-audit-findings.md`; this directive asks for a fresh pass)

## Phase 13 — Repo hygiene — QUEUED (quick, safe)

## Phase 14 — QA process — ONGOING (applied throughout, not a separate deliverable)

## Phase 15 — Branch management — ONGOING (every phase above uses its own branch)

## Phase 16 — Final consolidated report — NOT STARTED (depends on all above)

---

**Honest scope note**: this is an enterprise-scale, multi-week audit compressed into one directive.
Phase 0 (the time-sensitive, explicitly-prioritized item) is done. I'm prioritizing Phase 1 (image
recovery — the user's own stated top priority) and Phase 6 (pricing integrity, already in progress
from a prior round) next, since both are concrete, scoped, and high-value. Phases 2–5, 7–8, 10–12
are large enough that attempting shallow coverage of all of them risks low-quality, unverified
claims — which the user has repeatedly and explicitly warned against ("do not describe something as
complete merely because the corresponding code exists"). I will make real, verified progress on as
many as time allows and report honestly on what's genuinely done vs. still queued, rather than
claim broad completion.
