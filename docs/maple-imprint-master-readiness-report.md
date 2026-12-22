# Maple Imprint — master launch-readiness report (2026-12-23)

**Scope**: the 16-phase "Production deployment and comprehensive website improvement" autonomous
directive. This report consolidates what that directive asked for; it does not repeat the detailed
evidence already in `docs/launch-readiness-2026-12-23.md` (17-area status immediately before this
directive) or `docs/autonomous-work-checkpoint.md` (2000+ lines of prior-round evidence) — both are
still accurate and linked from here where relevant.

**Honest framing up front**: this directive described roughly a multi-week enterprise audit
(16 phases, each individually substantial). What follows is accurate, verified work on every phase
that was genuinely actionable within this round, not a shallow pass across all 16. Several phases
(2–5, 7, 8, 10–12) were **not executed this round** — named explicitly below, not glossed over.
Status labels used throughout: **LIVE AND VERIFIED**, **PREVIEW AND VERIFIED**, **IMPLEMENTED BUT
UNVERIFIED**, **PARTIALLY COMPLETE**, **EXTERNAL DEPENDENCY**, **REQUIRES OWNER APPROVAL**,
**BLOCKED**, **NOT STARTED THIS ROUND**.

---

## 1. Current live Production commit and deployment

**LIVE AND VERIFIED.** `mapleimprint.ca` serves commit `3358372` (merge of `release/storefront-
candidate` @ `6a5895a` into `master`), deployment `dpl_FdXUwh9Bcv89XatkiSnqYjE1uDRU`, `READY`. This
was the exact Phase 0 deployment already completed and verified in the immediately preceding
session; re-confirmed, not re-executed, at the start of this round (`git merge-base --is-ancestor`
confirmed `release/storefront-candidate` unchanged since).

## 2. Approved storefront deployment result

**LIVE AND VERIFIED.** 49 files, apparel-first homepage merchandising, S&S image suppression
removed, graceful image fallbacks, Studio fixture coverage, zero payment/checkout/migration code.
Full validation (740+ unit tests, lint, build, live UAT suite) already run against this exact
commit in the prior session.

## 3. Remaining missing product photographs by supplier

**LIVE AND VERIFIED (catalogue-wide, not just T-shirts).** New this round —
`scripts/catalog-image-inventory.mjs` (see `docs/image-inventory-2026-12-23.md`):

| | Total | Resolved | SanMar-blocked | Missing entirely |
|---|---|---|---|---|
| Whole catalogue | 1,946 | 1,204 | 669 | 73 |

Every SanMar-sourced product (669/669) is blocked by SanMar's own CloudFront referer restriction;
every S&S-sourced product (1,065/1,065) resolves. This confirms the T-shirt-level finding
generalizes exactly.

## 4. Product image recovery progress

**PARTIALLY COMPLETE / EXTERNAL DEPENDENCY.** See `docs/supplier-image-resources-2026-12-23.md`.
The real blocker is licensing, not application code or infrastructure:
- SanMar's `getMediaContent` PromoStandards service is the single most promising untried lead — a
  disclosed, unverified-from-this-environment possibility that it may need only an ordinary
  self-service `sanmar.com` login, not a special EDI credential. **REQUIRES OWNER ACTION**: try
  logging in / signing up and testing the Media Content WSDL endpoint directly (see that doc for
  the exact URL and steps) before sending the already-drafted outreach email.
- S&S's own dealer API confirmed (in this project's own prior work) to be a dead end for images —
  it just points at the same blocked CDN.
- Self-hosting on existing DigitalOcean infrastructure is clearly feasible from a pure
  storage/bandwidth standpoint (≈1.5–4.2GB for the full 18,618-image catalogue) — **not the
  constraint**. No infrastructure was provisioned or purchased this round.
- No accidentally-deleted legitimate photography exists anywhere in repo history (checked).
- Outreach emails to SanMar/S&S/Joto remain drafted, **not sent** (owner approval required).

## 5. Customer-facing improvements

**LIVE AND VERIFIED** (via Phase 0's deployment): apparel-first homepage, real photography where
suppliers allow it, honest compact fallback cards elsewhere, Blank pricing. **NOT STARTED THIS
ROUND**: Phases 2 (full journey audit), 3 (visual/motion audit), 4 (discovery/catalogue-data
audit) — no new work beyond what shipped in Phase 0.

## 6. Studio improvements

**NOT STARTED THIS ROUND** (Phase 5's deep editor/print-location/mobile/review/production-file
review). Existing Studio mockup image-resilience coverage (confirmed present from an earlier
round, `e2e/studioMockupImageResilience.spec.ts`) was spot-checked, not re-audited.

## 7. Pricing integrity status

**IMPLEMENTED, UNIT-TESTED, NOT YET MERGED (isolated branch `fix/studio-pricing-integrity`).**
This round completed Phase 6.1 in full:
- Apparel/headwear (from the prior round): authoritative server-side recompute via
  `calculateCustomizePrice()`.
- **New this round**: every remaining house-product kind (stickers, labels, posters, signs, promo
  items, packaging, business cards, postcards, flyers) now gets the same treatment — a new
  `PricingSnapshot.houseProductQuoteInput` field carries each configurator's real structured
  selection, and `priceCartItem.ts` re-runs the matching `quoteX()` pricing function server-side
  instead of trusting the browser-supplied total. Malformed/legacy input fails safely (documented
  fallback), never crashes.
- Found and fixed a real pre-existing bug in the process: `quoteBusinessCard()`'s single-sided
  branch could throw on an invalid stock key (missing optional chaining).
- Draft/unknown-product rejection (from the prior round) remains in place for all kinds.
- 743/743 unit tests, 0 lint errors, clean build, real e2e journey (paper products) all pass.
- **Not merged anywhere** per standing instructions. Drinkware remains quote-only (unaffected,
  correct). Banners confirmed dead code (zero live products use that `houseProductKind`).
- Phase 6.2 (commercial margin audit): the existing `scripts/check-catalog-coverage.mjs` structural
  check (0 errors across 1,946 products, pricing-function exceptions included) was re-run and
  found no broken formulas or $0 prices. A deeper cost-vs-price margin audit against live supplier
  cost data was **not performed** — this session has no fresh live supplier-cost feed to compare
  against; flagging as **BLOCKED** on that data access, not skipped arbitrarily.

## 8. Cart and checkout readiness

**NOT RE-AUDITED THIS ROUND** (Phase 7). Prior rounds' verification (cart persistence, drawer sync,
checkout-disabled UX) stands unchanged — nothing in this round touched cart/checkout code except
the pricing-integrity branch above (isolated, unmerged).

## 9. Square readiness

**UNCHANGED, EXTERNAL DEPENDENCY.** Credentials confirmed live in Production (prior round); one
real sandboxed payment + refund test remains owner-only. Not re-verified this round.

## 10. Shipping readiness

**UNCHANGED.** Chit Chats integration status stands as documented in `docs/chit-chats-production-
readiness.md` — no real shipment has ever been created; not revisited this round.

## 11. Tax readiness

**NOT STARTED THIS ROUND** (Phase 7.3's fresh audit against current CRA/provincial sources). The
existing `CanadianSalesTaxProvider` (13% Ontario HST, live-verified in an earlier round) was not
re-reviewed against current official sources this round — flagging this explicitly since the
directive specifically warned against assuming Ontario's rate applies everywhere; this needs a
dedicated pass, not assumed correct by omission.

## 12. Supabase backup and migration readiness

**REQUIRES OWNER APPROVAL, documentation reconciled this round.** New:
`docs/migration-status-reconciliation-2026-12-23.md` — ground truth is 27 migration files
(`001`–`027`); several older docs describe only `001`–`016` (stale, flagged not rewritten). Most
recent direct Production schema diff (2026-12-20, not re-verified this round — Supabase MCP wasn't
authenticated this session): 7 migrations compatible, 7 low-risk missing, 12 sequential missing.
Backup/recency confirmation remains **BLOCKED** on the owner.

## 13. Customer artwork privacy

**LIVE AND VERIFIED** (confirmed in the prior round): the `design-uploads` bucket was flipped
private and its public-read policy dropped on 2026-12-20. Not re-touched this round.

## 14. n8n and Google Drive readiness

**NOT STARTED THIS ROUND** (Phase 8.1). `N8N_ORDER_CONFIRMATION_WEBHOOK_URL` confirmed Preview-only
(no Production-scoped entry exists) in the prior round's env audit.

## 15. Inventory synchronization readiness

**NOT STARTED THIS ROUND** (Phase 8.2).

## 16. SEO readiness

**NOT STARTED THIS ROUND** (Phase 11).

## 17. Performance before and after

**NO NEW MEASUREMENT THIS ROUND** (Phase 10). Baseline from 2026-12-20 stands: 2.8–3.4s LCP on
Preview (down from 5.2s). The Footer logo optimization (item 20 below) is a real, if small,
additional win (570KB → 66KB on a site-wide asset) — not independently re-measured against
Lighthouse this round.

## 18. Accessibility results

**NOT RE-AUDITED THIS ROUND** (Phase 12). Prior audit (`docs/accessibility-audit-findings.md`) found
and fixed 6 real defects across 10 pages; not revisited.

## 19. Actual test counts

- Unit tests: **743/743 passing** (on `fix/studio-pricing-integrity`; 740/740 on `master`/
  `release/storefront-candidate` — the 3 extra are this round's new house-product dispatcher
  tests, isolated to the pricing branch).
- Lint: 0 errors, 34 pre-existing cosmetic warnings (unchanged baseline).
- Build: clean on every branch touched this round.
- e2e: full live UAT suite (28/28) from the prior round, re-confirmed not re-run; paper-product
  Studio journey (1/1) re-run this round against the pricing-integrity changes.
- Catalogue structural check: 1,946 products, 0 errors, 73 warnings (all pre-existing no-image
  cases, same ones this round's own inventory independently found).

## 20. Remaining known defects

- **939 products have no back photo** (new finding, not a regression — genuinely absent from
  supplier feeds). Not investigated further this round.
- **32 duplicate image URLs** within individual products (minor catalogue-export data-quality
  issue, documented in the inventory JSON output).
- `logo-lockup.png` was the one static logo asset missed by the earlier WebP optimization pass —
  fixed this round (`chore/repo-hygiene-and-footer-logo` branch, unmerged).
- `.gitignore`'s dependency pattern was anchored to repo root only — fixed this round (same
  branch).
- A genuine, unresolved inconsistency in staging's own migration history across two points in
  `docs/autonomous-work-checkpoint.md` — needs a fresh `list_migrations` check, not resolved by
  documentation archaeology alone.

## 21. Relevant Git branches and commit references

| Branch | Status | Contains |
|---|---|---|
| `master` | Production, deployed | `3358372` |
| `release/storefront-candidate` | Merged into master | `6a5895a` (unchanged) |
| `fix/studio-pricing-integrity` | Pushed, unmerged | `47a722d` — full pricing-integrity work |
| `feature/image-inventory` | Pushed, unmerged | `9d7f812` — Phase 1.1/1.2 inventory + research |
| `chore/repo-hygiene-and-footer-logo` | Pushed, unmerged | `f91bea1` — gitignore + logo fix |
| `docs/master-directive-tracking` | Pushed, unmerged | this report + checkpoint docs |

## 22. Preview deployment URLs

No new Preview deployment was created this round for the documentation/research-only branches
(`feature/image-inventory`, `docs/master-directive-tracking`) since they contain no app-behavior
changes. `fix/studio-pricing-integrity` and `chore/repo-hygiene-and-footer-logo` touch real app
code — recommend pushing a Preview build for each before merge review; not done this round to stay
within "no additional Production deploys" and avoid proliferating unreviewed Preview URLs without
a clear next step.

## 23. Dependencies between branches

`fix/studio-pricing-integrity` and `chore/repo-hygiene-and-footer-logo` both branch from `master`
(post-Phase-0) independently — no interdependency, safe to review/merge in any order.
`feature/image-inventory` and `docs/master-directive-tracking` are documentation/tooling only, no
app-code dependency on anything.

## 24. Outstanding supplier requests

Drafted, not sent (owner approval required): SanMar (Media Content credentials + display/rehost
rights), S&S (geo-restriction confirmation + Media Content access), Joto (data feed options). See
`catalogue-engine/OUTREACH_DRAFTS.md`.

## 25. Exact remaining owner actions

1. **Try the SanMar Media Content self-service login lead** (item 4 above) before sending the
   drafted outreach email — could be much faster.
2. Review and approve (or edit) the three drafted supplier outreach emails; send them.
3. Confirm Production Supabase backups are enabled/recent (blocks all migrations).
4. Review and approve the migration batches (low-risk batch, then the sequential chain).
5. Review and merge (or request changes to) `fix/studio-pricing-integrity` before `CHECKOUT_
   DISABLED` is ever lifted — this is the single highest-priority pre-payment-activation item.
6. Review and merge `chore/repo-hygiene-and-footer-logo` (small, low-risk).
7. GST/HST(+QST) registration confirmation; one real Chit Chats box measurement; Square dashboard
   production-mode + webhook confirmation; one real refunded payment test.
8. Decide whether/when to schedule the remaining, not-yet-started phases (2–5, 7, 8, 10–12) as
   dedicated follow-up work — each is substantial enough to warrant its own focused session rather
   than a shallow pass bundled into this one.
