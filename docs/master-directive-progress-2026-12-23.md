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

## Phase 1 — Product photograph recovery — COMPLETE ✅

1.1: `scripts/catalog-image-inventory.mjs` + `docs/image-inventory-2026-12-23.md` (1,946 products,
every category, resolved/blocked/missing + duplicate/back-photo/Studio-readiness signals).
1.2/1.3: `docs/supplier-image-resources-2026-12-23.md` — new SanMar Media Content self-service
login lead (disclosed, unverified from this environment), DigitalOcean storage/bandwidth
feasibility estimate, confirmed no deleted legitimate photography exists in history.
1.4: cart/checkout/Studio canvas already handled; order tracking has no image surface to fail.
Committed on `feature/image-inventory`, pushed, unmerged.

## Phase 2 — Customer journey audit — NOT STARTED
Scope: 9 full journeys (A–I) with real Playwright + screenshots. Large undertaking; queued behind
Phase 1/6.

## Phase 3 — Visual/motion/mobile audit — NOT STARTED

## Phase 4 — Catalogue & shop experience audit — NOT STARTED

## Phase 5 — Studio deep review — NOT STARTED

## Phase 6 — Pricing integrity — 6.1 COMPLETE ✅, 6.2 partial, 6.3 not needed (no display change)
6.1: all remaining house-product kinds (stickers, labels, posters, signs, promo, packaging,
business cards/postcards/flyers) now get authoritative server-side recompute, same as
apparel/headwear. Found+fixed a real pre-existing crash bug in `quoteBusinessCard()`. 743/743
tests. Committed on `fix/studio-pricing-integrity` (`47a722d`), pushed, unmerged.
6.2: existing `check-catalog-coverage.mjs` structural check re-run, 0 errors — no broken formulas/
$0 prices found. Deeper cost-vs-price margin audit BLOCKED (no live supplier cost feed access this
session).

## Phase 7 — Cart/checkout prep (sandbox only) — NOT STARTED

## Phase 8 — Backend/order automation (synthetic only) — NOT STARTED

## Phase 9 — Database & defensive security readiness
9.1 (migration reconciliation): COMPLETE ✅ — `docs/migration-status-reconciliation-2026-12-23.md`.
Ground truth 001-027 confirmed; six stale "001-016-only" docs flagged (not rewritten); found an
unresolved staging-history inconsistency needing a fresh `list_migrations` check.
9.2 (defensive code review): NOT STARTED.

## Phase 10 — Performance — NOT STARTED (baseline exists from 2026-12-20: 2.8–3.4s LCP on Preview)

## Phase 11 — SEO — NOT STARTED

## Phase 12 — Accessibility — NOT STARTED (prior audit exists, 6 defects fixed — see
`docs/accessibility-audit-findings.md`; this directive asks for a fresh pass)

## Phase 13 — Repo hygiene — COMPLETE ✅
Found and fixed: `.gitignore`'s dependency pattern was root-anchored (missed nested sub-project
`node_modules`); `logo-lockup.png` (570KB, site-wide Footer) was the one static logo asset missed
by the earlier WebP optimization pass, now fixed (66KB, verified identical dimensions/alpha).
The "~600 untracked files" previously observed was NOT reproduced this round (4 untracked items
found, all legitimate/pre-existing) — likely a stale observation from an earlier environment
state. Committed on `chore/repo-hygiene-and-footer-logo`, pushed, unmerged.

## Phase 14 — QA process — ONGOING (applied throughout: typecheck/lint/test/build after every
meaningful change group, never after trivial edits)

## Phase 15 — Branch management — ONGOING (every phase above uses its own isolated branch; see
the master report's branch table)

## Phase 16 — Final consolidated report — COMPLETE ✅
`docs/maple-imprint-master-readiness-report.md`.

---

**Final scope note**: Phase 0 (deploy), Phase 1 (image recovery, full), Phase 6.1 (pricing
integrity, full), Phase 9.1 (migration reconciliation), and Phase 13 (repo hygiene) all received
real, verified work this round. Phases 2–5, 7, 8, 10–12 were **not executed this round** — each is
substantial enough to warrant its own dedicated session rather than shallow, unverifiable coverage
bundled into this one. See the master report's §25 for the prioritized next-step list.
