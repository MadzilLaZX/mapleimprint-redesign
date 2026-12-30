# Round 5B — actions that need the owner, not an engineer

Every item below needs a human decision, a real-world action, or an account/credential only the
owner holds. None of these were attempted this session — not because they were forgotten, but
because they are genuinely outside what an autonomous engineering session can or should decide
or execute. Carried forward from prior rounds' own owner-action lists where still open; new
items found this session are marked **(new this session)**.

## Photography / assets

1. **Commission or approve 2–3 additional room-environment photos for Canvas Studio's
   framed-canvas-print room visualization** (new this session). Only one room backdrop photo
   exists today (`studio-room-plate.webp`); the directive asks for "multiple distinct room
   environments... where authorized assets permit." Per the standing no-fabricated-photography
   rule, this cannot be built around with placeholder or stock imagery — it needs real,
   owner-approved photography in the same style as the existing asset.

## Supplier / integration decisions

2. **Decide the scope of a Condé (and/or Joto) supplier integration, if one is wanted** (new
   this session). Confirmed via a fresh codebase search: no Condé or Joto integration exists
   anywhere in this project — not partially built, not stubbed, nothing. This needs the owner's
   own specification (which product lines, which API/feed, pricing model) before any engineering
   work can responsibly start.

## Real-world verification (cannot be simulated responsibly)

3. **One real, owner-executed Square sandbox payment + refund test**, before trusting the
   payment integration with real customer money. Carried forward from prior rounds — still not
   done, still cannot be done from an autonomous session.
4. **One real Chit Chats shipment**, before trusting the shipping integration with real customer
   packages. Carried forward from prior rounds — still not done.
5. **Production Supabase backup/recency confirmation**, before any migration is ever applied to
   Production. Carried forward — flipping a migration on without this confirmed is the single
   highest-blast-radius action available in this whole project.
6. **GST/HST(+QST) registration status confirmation**, before any real sale. Carried forward —
   a tax-compliance question only the owner (or their accountant) can answer.

## Access / configuration

7. **Re-confirm Supabase project access is actually granted to whatever account this session
   used**, if `docs/OWNER-GO-LIVE-ACTIONS.md`'s step 1 hasn't been explicitly closed out. This
   session demonstrated live, working Supabase MCP access to the real `maple-imprint-catalogue`
   project (confirmed again this phase via a direct `storage.buckets` query) — if that access
   was granted specifically for this engagement, step 1 is likely already satisfied; worth a
   deliberate owner check-off rather than leaving it ambiguous.

## Decisions, not defects

8. **Quantity-tier label cosmetic nit (Section 09).** During a pricing-floor plateau, the
   displayed tier label (e.g. "11–35") describes the rate that applies, not the floored total —
   both are independently correct, but a customer who does their own mental "rate × quantity"
   math could get a number that doesn't match the real total. Not a bug; a possible future UX
   polish item, entirely the owner's call on whether it's worth addressing.
9. **Bundle/case pricing headline-vs-total cosmetic observation.** Same category as above, for
   the `BundleConfigurator`'s "$X.XX / case" headline during a floor plateau — no live mug
   product currently sells through this path, so there is no current customer exposure, but
   worth the owner's awareness if that changes.

## Investment decisions for future engineering work

~~10. **Whether to invest in building a `window.Square` SDK e2e-test mock.**~~ **Done
    (2026-12-29, Round 5C).** `e2e/squarePaymentMock.spec.ts` (6 tests) now covers SDK load
    failure, declined/errored tokenize, a mocked server-side decline, an interrupted/aborted
    request, a full successful payment (clears the cart, redirects to the real confirmation
    route), and double-click protection. No owner decision needed — this was built, not just
    scheduled.
~~11. **Whether to invest in Lighthouse CI / performance-baseline tooling.**~~ **Done (2026-12-30,
    Round 5C).** `.github/workflows/lighthouse.yml` now runs real desktop+mobile Lighthouse
    audits (7 of the Directive's 10 named surfaces) on every push/dispatch, confirmed green via
    real CI with real baseline numbers — see `docs/ROUND-5C-PROGRESS.md`'s Phase 8 (performance
    infrastructure) section for the actual scores and the two findings worth the owner's
    awareness (a measurement-environment-only SEO score artifact, and a genuine homepage mobile
    performance weak spot not yet root-caused).
