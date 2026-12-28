# Round 5 — Final Handover

**Read this first if you're the owner catching up after Round 5.** It does not re-explain what's
already covered in `docs/ROUND-5-MASTER-EXECUTION.md` (the full, phase-by-phase working record —
that's the authoritative detail source). This page is the short version: what changed, what's
verified, and exactly what still needs a decision only you can make.

**Branch:** `round5/functional-completion-and-pricing-integrity`, pushed to origin, **not merged
to `master`**. No Production deployment, database write, migration, or real payment/refund/
shipment was made this round — every standing restriction from prior rounds stayed in force the
whole time.

**Important:** `docs/START-HERE-LAUNCH.md` and the other pre-Round-5 owner-facing docs it links to
(`owner-handoff-checklist.md`, `production-launch-runbook.md`, `final-production-launch-package.md`,
etc.) are now **236 commits behind** this branch (their own "latest verified commit" predates the
start of this round by that much). Their *mechanics* (how to flip a Vercel setting, where a
dashboard lives) are still probably fine, but do not trust any status claim in them ("migration X
is applied," "this is still open") without re-confirming — several things they describe as open
were independently re-verified or closed this round (see below). Treat
`docs/ROUND-5-MASTER-EXECUTION.md` as the current source of truth for status; this page
summarizes it.

---

## What actually changed this round (real fixes, not just re-reads)

- **Fixed the real cause of a duplicate-cart-line bug** when a customer revises a design's
  quantity from the cart: a `window.location` read in `StudioClient.tsx` was racing Next.js's
  client-side URL update, so the revised design was always added as a *second* cart line instead
  of replacing the original. Verified at 120/120 in CI, including 8 additional checks (artwork
  survival, server-recalculated pricing, reload persistence, failed-revision safety, double-click
  safety, and more).
- **Surfaced a real admin blind spot**: refund amount/status was already tracked in the database
  (from a prior round's passive refund-bookkeeping work) but never shown or filterable in the
  admin orders UI — staff had to check Square's own dashboard to know if an order had been
  refunded. Fixed on both the orders list and detail pages.
- **Fixed a disclosed-but-not-fixed visual defect**: the Studio onboarding hint and the Mode B
  "Illustrative Template" badge overlapped at 375px in one specific case the earlier price-pill
  fix didn't cover.
- **Closed a real test-coverage gap**: a bamboo-cutting-board engraving e2e test's own name claimed
  it tested the same mechanism as another passing test, but only ever verified "the editor opens" —
  extended it to actually exercise customize → review → approve/quote, matching the depth of the
  test it claimed to match.
- **Independently re-audited fulfillment/automation dispatch safety** (n8n, Google Sheets, email,
  Telegram, Chit Chats postage) from scratch rather than trusting a prior round's own write-up —
  confirmed every real-side-effect call site is still correctly gated. No new gap found.
- **Re-ran the full 009–028 migration rehearsal** (21/21 pass) and the server-authoritative-
  pricing/idempotency/webhook test set (63/63 pass) fresh this round, not re-cited from an older
  report.

## What's verified now that wasn't independently confirmed before this round

- 5 of the 10 originally-flagged Round 4B customer journeys (tumbler quantity, passport holder
  engraving, design-only quotes, frame-change artwork survival, plus the bamboo board fix above)
  re-verified against real, current, passing CI — not just re-read from an old acceptance doc.
- Supplier cost/access-control separation (dealer costs never reaching any customer-facing module
  or the client bundle) — confirmed by tracing every real import, not just trusting file-header
  comments.
- The admin app's entire surface (6 pages total) has now been read in full at least once this
  round — no page was skipped.

## What's genuinely still open — owner decisions, not engineering gaps

None of these block the branch from being safe to keep working on; they block **Production launch
specifically**, and only you can resolve them:

1. **Production shipping policy isn't activated.** Production currently serves every order free
   shipping with no cap (`FreeShippingProvider`) — the real Chit Chats-based policy only runs in
   Preview. Moot today since `CHECKOUT_DISABLED` stays `true` in Production, but flagged as a
   launch blocker in `shippingProvider.ts`'s own header for whenever that changes.
2. **Pickup collection hours aren't separately confirmed.** The pickup page reuses the site's
   general business hours; nobody has confirmed those are also valid walk-in-collection hours.
3. **A reported address mismatch between the site's published business address and the Chit Chats
   account's configured return address** (owner-reported 2026-11-15) is still unresolved — only
   you can say which one is actually correct for which purpose. See
   `docs/chit-chats-production-readiness.md`.
4. **Vercel plan tier.** Images are currently served `unoptimized` (no resize/WebP conversion)
   because the Hobby-plan image-optimization quota is exhausted. Upgrading the plan is the real
   fix; this round correctly left that decision to you rather than purchasing anything.
5. **Image-redistribution rights with S&S Activewear and SanMar Canada are still unconfirmed in
   writing.** Products currently hotlink supplier CDN images rather than rehosting them. See
   `catalogue-engine/OUTREACH_DRAFTS.md`.
6. **Everything `docs/START-HERE-LAUNCH.md` already listed as owner-only** (GST/HST registration
   decision, confirming Square Production webhook + DNS, the one real test-payment approval) is
   presumed still open, since nothing in this round touched Production — but given how stale that
   document now is, re-confirm each item's current state with a fresh conversation rather than
   assuming it's unchanged.

## Where to look for more detail

- **Phase-by-phase working record, with evidence for every claim above:**
  `docs/ROUND-5-MASTER-EXECUTION.md`.
- **Owner action list with exact dashboard navigation** (mechanics only — re-verify status
  claims): `docs/START-HERE-LAUNCH.md`.
- **Shipping/Chit Chats specifics:** `docs/chit-chats-production-readiness.md`.
