# Round 5B — launch checklist

A go/no-go checklist for enabling real Production checkout, as of the close of the Round 5B
overnight session (2026-12-29). This is not a claim that checking every box here means "ready to
launch" — it means "the items this session could verify are verified." Several boxes below
cannot be checked by an engineering session at all; they need the owner directly (cross-
referenced to `docs/ROUND-5B-OWNER-ACTIONS.md`).

**Standing status: `CHECKOUT_DISABLED=true` in Production. No change to this is proposed or
implied by anything in this checklist.**

## Must be true before Production checkout is ever enabled

- [ ] **Real Square sandbox payment + refund test, executed by the owner.** Not done. See
      owner-actions item 3.
- [ ] **Real Chit Chats shipment, executed by the owner.** Not done. See owner-actions item 4.
- [ ] **Production Supabase backup/recency confirmed before any migration runs.** Not done. See
      owner-actions item 5.
- [ ] **GST/HST(+QST) registration status confirmed.** Not done. See owner-actions item 6.
- [x] **Production `design-uploads` storage bucket is private, RLS-enforced, no public read
      path.** Confirmed this session via a live query — `public: false`, exactly one
      session-scoped INSERT-only policy, no SELECT policy at all.
- [ ] **Supabase project access formally confirmed granted for this engagement**, if not
      already explicitly checked off elsewhere. See owner-actions item 7.

## Should be true for a good (not just safe) launch

- [x] **Pricing is monotonic and internally consistent** (no quantity-increase ever decreases
      the total; the live Studio estimate and the real checkout total can no longer diverge).
      Confirmed and test-locked this session.
- [x] **No fabricated production-scale claims shown to customers.** The 18 live engraving
      products with unverified physical dimensions now show an honest design-only message
      instead of a specific (but made-up) resolution/PPI claim.
- [x] **The empty-cart flash between payment and confirmation is fixed.** No automated test
      proves it yet (see remaining-work Section 08), but it's fixed and verified by direct code
      reasoning.
- [ ] **A real e2e test proves a successful checkout payment end-to-end.** Does not exist in
      this suite today — see owner-actions item 10.
- [ ] **Performance baselines exist and are being tracked.** Confirmed this session that none
      exist at all — see owner-actions item 11.
- [ ] **Multiple room-environment photos for Canvas Studio's room visualization.** Owner action
      — see owner-actions item 1.
- [ ] **40-customer-journey mapping against current evidence.** Not attempted this session —
      see remaining-work Section 07.
- [ ] **Admin dashboard feature-by-feature audit against this round's specific asks.** Only a
      light survey was done this session — see remaining-work Section 11.
- [ ] **Backend automation/fulfillment 10-step simulation.** Not built — see remaining-work
      Section 12.

## Explicitly out of scope for this checklist (by design, not oversight)

- **Condé/Joto supplier integration** — no integration exists; needs an owner decision on scope
  before it's even a checklist item (see owner-actions item 2).
- **Catalogue data-quality items already tracked elsewhere** (the 81 no-price T-shirts, the
  youth/toddler subcategorization inconsistency, two pairs of possibly-duplicate products) — see
  `docs/catalogue-pricing-audit-2026-12-23b.md`, not repeated here.

## How to read a checked box

A checked box above means: verified this session, with a specific piece of evidence (a commit, a
CI run, a live query) recorded in `docs/ROUND-5B-OVERNIGHT-EXECUTION.md`. It does not mean
"perfect" or "never needs attention again" — it means the specific thing named was checked and
found correct, as of 2026-12-29.
