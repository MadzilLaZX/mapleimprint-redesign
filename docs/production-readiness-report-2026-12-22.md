# Maple Imprint — Production Readiness Report
**2026-12-22 — consolidated report, continuation of the production database recovery engagement**

`CHECKOUT_DISABLED` remains active throughout. No Production migration was applied, no real customer data was exported, no subscription was purchased or upgraded, no live payment or refund was initiated, checkout was not reactivated, nothing was merged to `master` or deployed, and no credential value was ever displayed. All work is committed to `checkout-square-payments` (9 commits, local — not yet pushed) but not merged.

Detailed phase docs, each independently readable: [`backup-and-restore.md`](backup-and-restore.md), [`migration-execution-plan.md`](migration-execution-plan.md), [`security-review-2026-12-22.md`](security-review-2026-12-22.md), [`shipping-fulfillment-readiness-2026-12-22.md`](shipping-fulfillment-readiness-2026-12-22.md), [`customer-journey-review-2026-12-22.md`](customer-journey-review-2026-12-22.md). This document synthesizes all of them against your exact 10-point format.

---

## 1. Everything completed independently

- Researched current official Supabase documentation and built a complete Free-tier backup/restore toolchain: `scripts/backup/backup-database.sh`, `restore-database.sh`, `verify-restore.sql`, `backup-storage-objects.mjs` (customer artwork, separately — never included in a database dump).
- Reconstructed Production's exact current schema (through migration 008) from a fresh live query, built a reusable test fixture from it, and individually, sequentially rehearsed all 19 outstanding migrations (009–027) against it — not just as one batch.
- Conducted a defensive security review across 7 areas and fixed 3 real, previously-undocumented gaps: no rate limiting on the quote-status/order-confirmation pages or `/api/track`, and an attacker-controlled Content-Type on uploaded files (a stored-XSS vector via SVG).
- Reviewed Square payment-flow code in full against every race condition you asked about (duplicate payment, failed payment, interrupted checkout, reconciliation) — no defects found.
- Confirmed the Chit Chats shipping provider already satisfies every safety requirement you listed (no silent free shipping, proper fallback, no incorrect charges, pickup unaffected); extracted and unit-tested the n8n handoff payload shape with mocked multi-product/multi-design/missing-asset data.
- Ran the full existing 124-test Playwright suite across Desktop and Mobile viewports as the end-to-end customer-journey check, and specifically re-verified the three specs most relevant to this round's own changes.
- Added real test coverage where none existed before: the Square webhook's signature/validation gate (6 tests), the full migration rehearsal (20 tests), a restore-technique drill (1 test), and the n8n payload shape (4 tests) — 769 total tests now pass, up from 744 at the start of this session, with zero regressions.
- Full regression suite, `tsc --noEmit`, `eslint`, and `next build` all verified clean at the end.

## 2. Everything verified with actual evidence

Every claim above has a concrete artifact: a passing test file, a live (read-only) Supabase query result, a fetched official doc page, or a real Playwright run — not inferred from memory of earlier sessions. Where something could *not* be verified (live Square Sandbox tokenization, a staging Supabase integration write, the literal `pg_dump`/`psql` binaries), that limitation is stated plainly in the relevant phase doc rather than papered over. Nothing in this report is a restated assumption from before this session.

## 3. Remaining production blockers

1. **Migrations 009–027 are not applied to Production.** Rehearsed and ready (section 5) — needs your go-ahead.
2. **No automatic backup exists on the Free plan.** A manual, scripted backup closes this for the one moment that matters most (immediately before the migration batch) — see section 4.
3. **Packaging dimensions are empty** — blocks all real Chit Chats shipping rates. This is a physical-measurement task, not something I can complete.
4. **`N8N_ORDER_CONFIRMATION_WEBHOOK_URL` is missing from Production** — the Drive handoff for paid orders' design/asset files won't fire until this is added; Sheets logging already works.
5. **Rate limiting is currently inert in Production** (migration 024 not applied) — this is actually the most urgent of the above, since it also covers admin-login brute-force protection, not just the lead-gen forms.
6. No error-monitoring/APM (Sentry or equivalent) is configured — reactive-only visibility today via Vercel's own tools.

## 4. Recommended backup solution and cost

**Supabase Pro is not required right now.** A disciplined manual backup, run once immediately before the migration batch, closes the real risk at zero cost — see `docs/backup-and-restore.md` for the honest Pro-vs-Free breakdown and why. Scripts are written and the restore *technique* (not the literal binaries — no Docker/pg_dump/psql in this sandbox) is tested and proven. You already have a reasonable, owner-controlled off-site destination for the encrypted backup archive: the Google Drive account already connected via the existing OAuth credentials, no new service needed.

**Cost today: $0.** Reconsider Pro ($25/mo, adds automatic daily backups + optional PITR) as a later operational-maturity decision once "someone remembered to run the script" stops being an acceptable process — not a blocker for anything in front of us now.

## 5. Exact migration execution plan

Full per-migration table (dependencies, data preservation, permissions, app compatibility, locking, recovery) is in `docs/migration-execution-plan.md`. Summary: 12 of 19 outstanding migrations are purely additive or pure permission-hardening (near-zero risk); 6 add real new surface via a correctly-handled function-signature change; 1 (021) widens a CHECK constraint, a strict superset of the existing values, costing one validation scan trivial at Production's current scale (4 real orders today). Must apply strictly in file order, 009 → 027, one at a time, with a read-only check after each — the full controlled procedure with explicit stopping conditions is in that doc. 011, 021, and 024 (the three you specifically flagged) each got deeper, data-backed verification, not just a schema diff.

## 6. Remaining security concerns

Fixed this round: missing rate limiting on 2 pages + 1 API route; an uploaded-SVG Content-Type trust gap. Confirmed already correct: signed URL expiry, RLS-enforced order/quote isolation, admin session security, credential handling. **The one concern that's a database issue, not a code issue**: rate limiting (including on admin login) fails open and provides zero real protection in Production until migration 024 is applied — weight this into how urgently you want the migration batch applied, not as a separate decision. Full detail in `docs/security-review-2026-12-22.md`.

## 7. Payment readiness

Code-reviewed in full: duplicate-payment prevention (`checkoutAttemptId` reuse + atomic Square-order-creation claim), failed-payment handling, interrupted-checkout recovery, and payment reconciliation are all carefully, specifically handled — no defects found. Webhook signature verification and input validation now have real test coverage (6 new tests) where there was previously none. **Not independently verifiable this session**: a live Square Sandbox payment or a staging-Supabase integration write — this sandbox has no Square credentials and a blank staging service-role key locally. This is an environment constraint, not a gap in the work; the DB-layer equivalent (idempotency, reconciliation, refund dedup) *was* verified end-to-end via the migration rehearsal.

## 8. Shipping readiness

The code is ready; the data isn't. Every safety property you asked about (no silent free shipping, professional fallback on failure, no incorrect charges, pickup unaffected) is already correctly implemented and confirmed by reading the actual logic, not just its comments. The only real blocker is physically measuring packaging for at least the highest-volume products — see `docs/packaging-measurement-worksheet.md`. The moment real dimensions exist, rates activate automatically with no further engineering.

## 9. Fulfillment readiness

The order-fulfillment lifecycle (production → shipped/pickup → completed), refund bookkeeping, and notification retry logic are all built, migration-rehearsed, and in several cases already unit-tested. The n8n Drive handoff's payload shape is now verified with mocked multi-product/multi-design/missing-asset data. The one real gap is configuration, not code: Production is missing the n8n webhook URL (section 3) — I can't supply this myself since the Preview value may not be the correct Production workflow.

## 10. Exact requirements for safely reactivating checkout

Unchanged from the appendix in `docs/production-database-recovery-2026-12-22.md`, now updated: migrations 011–013 (checkoutAttemptId, idempotency) must be applied; migration 024 should be treated as a security requirement, not optional, given section 6; Square environment value should be visually confirmed as `production` in the Vercel dashboard (I never decrypt it); the Square Developer Dashboard's webhook subscription should be confirmed to include all 4 required event types; GST/HST rates should get one fresh check against CRA at the actual go-live moment (they do drift); and the n8n Production URL and packaging dimensions (sections 3/8/9) should be resolved before or shortly after, since they affect notification/shipping quality, not payment safety itself.

---

## Owner decisions vs. engineering tasks

**Only you can decide:**
- Whether to apply the migration batch now, and in what order relative to a backup.
- Whether to upgrade to Supabase Pro (not required, but your call).
- The real Production n8n webhook URL.
- Physical packaging measurements.
- Whether/when to add error monitoring (a paid-service decision).
- When to flip `CHECKOUT_DISABLED` off.

**I can complete without further input, on your go-ahead:**
- Running the actual backup script for real (requires you to provide or authorize access to the real Production connection string — I won't construct or request that myself).
- Applying the migration batch, following the controlled procedure, checkpoint by checkpoint.
- Pushing the 9 local commits to the remote `checkout-square-payments` branch (not yet done — just local commits so far).

## Consolidated approval request

One decision unlocks the rest: **do you want the 009–027 migration batch applied to Production now?** Everything needed to do it safely is rehearsed, documented, and ready. If yes, I'd suggest (but defer to you): run the manual backup script once first, then I apply the batch following the controlled procedure in `docs/migration-execution-plan.md`, stopping immediately at the first unexpected result. Separately and whenever convenient — not blocking the above — the n8n Production URL and packaging measurements are the two remaining pieces only you can supply.
