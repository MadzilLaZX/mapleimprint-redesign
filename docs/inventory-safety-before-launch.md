# Inventory safety before launch: what's enforced, what isn't, and why

Written for the "MAPLE IMPRINT | INVENTORY SAFETY BEFORE LAUNCH" directive. Builds on, and does
not repeat, `docs/supplier-pricing-recovery.md`'s already-completed supplier-pricing investigation.
No Production access, live Square transaction, Production migration, or fabricated inventory data
was used anywhere below.

## 1. The flow, and where the gap was

Product → Variant Selection → Studio → Review → Cart → Checkout → Square Payment, traced end to end:

- **Product/Variant Selection** (`ProductCustomizer.tsx`): the colour/size picker filters choices
  against `product.variants` client-side, and clears a size that becomes invalid after a colour
  change (`selectColour`'s `availabilityNotice`). This is real, correct UX — but it's client-side
  only. Nothing stops a direct POST to either checkout endpoint from sending a colour/size
  combination the picker would never have allowed.
- **Studio** (`POST /api/studio`, `freezeDesignProject`): both accept `colourName`/`sizeBreakdown`
  from the client and store them on the `DesignProject` with **no validation at all** against the
  underlying product's real variants — the same gap, one layer earlier.
- **Cart** (`CartProvider.tsx`): just carries whatever shape it was given; not a validation layer by
  design.
- **Checkout** (`priceCartItem.ts`): confirmed this is the single function both `/api/checkout/quote`
  and `/api/checkout/pay` call, and that `/api/checkout/pay` calls it (line ~131 of that route)
  **before** any Square Order/Payment API call (first Square call is `square.orders.create`, well
  after). This is the correct, and only, place to add an authoritative pre-payment check — exactly
  per this task's Section 3 instruction.

**The gap, concretely**: neither the BLANK branch nor the CUSTOM branch of `priceCartItem.ts`
checked that `colourName`/`sizeBreakdown` corresponded to a real catalogued variant, or that
`quantity` matched the sum of `sizeBreakdown`'s own quantities. A modified/scripted request could
reach `/api/checkout/pay` with a fabricated colour, a fabricated size, or an internally
inconsistent quantity, and it would price and charge successfully.

## 2. What is now enforced (implemented this round)

New file: `src/lib/checkout/inventoryProvider.ts` — `CatalogueVariantInventoryProvider`, wired into
both branches of `priceCartItem.ts` via a small `InventoryProvider` interface (same pattern as
`TaxProvider`/`ShippingProvider`: one real implementation today, swappable later without touching
any caller). For any product with at least one real supplier-tracked variant, a cart line is now
rejected before pricing if:

1. The requested colour isn't one of the product's real catalogued colours.
2. No colour was sent at all, for a product that has real colour variants (previously defaulted
   to `null` and priced anyway).
3. Any requested size isn't one of the product's real catalogued sizes.
4. No size breakdown was sent at all, for a product that has real size variants.
5. The specific (colour, size) **pair** was never a real imported SKU — e.g. a colour and size that
   each individually exist, but never together (confirmed against the real catalogue: every one of
   the 1,769 variant-tracked products has 100% internally-consistent colours/sizes/variants data,
   so this never produces a false rejection on real data).
6. `quantity` doesn't equal the sum of `sizeBreakdown`'s own per-size quantities, or any per-size
   quantity is zero/negative/non-integer.

Applied to:
- **BLANK** items (plain, non-bundle path) — the gap found in the original audit.
- **CUSTOM** items — the frozen `DesignProject` snapshot's `colourName`/`sizeBreakdown`/underlying
  product are now re-validated the same way at checkout time, since Studio's own creation/freeze
  endpoints don't validate this either (see §1). Also newly rejects a CUSTOM line whose underlying
  catalogue product can no longer be resolved at all (e.g. removed from the catalogue since the
  design was frozen) — previously this still priced and charged, just without a shipping weight.
- **Fail-closed by construction**: the check is wrapped so a thrown error from the provider (the
  shape a future live-supplier call failing would take) is treated exactly like an explicit
  rejection, never a silent pass. Proven by an injected throwing provider in the test suite (see §4).

**Explicitly unaffected, verified by the full existing test suite staying green (677/677) and by
dedicated new tests**: bundle products (`bundlePricing`, e.g. the Joto drinkware case pricing —
validated end to end), house-made products (business cards, stickers, signs, etc. — these all have
empty `colours`/`sizes`/`variants` by catalogue construction, confirmed across every
`houseProductKind` entry, so the new check always short-circuits to "available" for them), and
quote-only products (still rejected to quote for their original reason, never a new
inventory-shaped rejection). Existing margins, Product Studio pricing math, Square payment/refund
behavior, and the payment-idempotency/concurrent-claim system (`checkoutAttemptId`,
`claim_square_order_creation`) are untouched.

## 3. What this does NOT enforce — the honest limit, and why

This is a **catalogue-combination check**, not a live stock check. It answers "was this exact
colour+size ever a real, imported SKU" — not "is there a unit of it available right now." Three
specific, confirmed reasons this is the ceiling of what's achievable today:

1. **No per-variant quantity field exists anywhere in this app's data.**
   `src/lib/generated/products.json` (confirmed by reading `catalogue-engine`'s own export script,
   again this round) carries `variants: {colourName, size}[]` — an existence list, never a stock
   count. There is nothing to compare "requested quantity" against.
2. **catalogue-engine's own live database (where a real per-SKU `isOrderable`/stock signal would
   live) is not reachable from this environment** — no `DATABASE_URL`, and a direct read-only probe
   confirmed catalogue-engine's schema doesn't live in this app's own Supabase project either
   (already established in `docs/supplier-pricing-recovery.md §2`, not re-litigated here).
3. **Neither supplier connector (S&S Activewear, SanMar) exposes a reservation/hold API** in this
   codebase. Confirming a combination exists in the catalogue does **not** reserve stock for a
   customer between this check and payment completing — this document does not claim otherwise, per
   this task's own Section 3 constraint.

**Concrete consequence of #1–#3 together**: two different customers can each pass today's check for
the same real, but actually-last-unit, SKU, and both can complete payment — there is no stock
counter anywhere in this stack to contend over. The existing `checkoutAttemptId`/
`claim_square_order_creation` machinery prevents the *same* checkout attempt from double-charging;
it does not, and was never designed to, arbitrate between two genuinely different buyers for one
genuinely limited unit. Closing that gap for real needs one of:
- Live `DATABASE_URL`/catalogue-engine DB access, to read real per-SKU stock at check time, or
- A product/business decision to add a real-time stock-sync step to catalogue-engine's own export
  pipeline (a change to that subproject, out of this round's scope and access).

Neither exists in this environment; this round does not fabricate one to appear otherwise.

## 4. Test coverage (`src/lib/checkout/inventoryProvider.test.ts`, `priceCartItem.test.ts`)

All ten requested scenarios, honestly mapped to what's actually checkable:

| Scenario | How it's tested |
|---|---|
| Available variant | Real catalogue colour+size → accepted |
| Insufficient quantity | **Proxy** (no real stock count exists — see §3): `sizeBreakdown` summing to less than the stated `quantity`, and zero/negative per-size quantities, are rejected |
| Unavailable variant | Nonexistent colour, nonexistent size, and a real-colour + real-size pair that was never an actual SKU together — each rejected |
| Missing inventory | No colour sent, or no size breakdown sent, for a product that has real variants — rejected, never defaulted |
| Stale inventory | Same input re-checked against updated catalogue data returns the fresh answer, not a cached one — proves there's no stale-cache bug in the check itself |
| Concurrent checkout attempts | 25 simultaneous calls for the same selection all resolve identically (no shared mutable state in the pure check) — payment-level concurrency is the separate, already-tested `checkoutAttemptState.test.ts` layer |
| Inventory changes before payment | A combination valid at a simulated quote-time catalogue state is rejected once the catalogue (simulating a re-export) no longer carries it at pay-time |
| Supplier service failure | An injected `InventoryProvider` that throws is proven to fail checkout **closed** (rejected), for both BLANK and CUSTOM, via `priceCartItem`'s new (test-only) dependency-injection parameter |
| House-made products | A real house product (business cards) and a synthetic no-variant fixture both always pass, and a real house product's end-to-end checkout rejection reason is confirmed to still be the pre-existing "requires a custom quote," never a new inventory-shaped one |
| Quote-only products | A real `quote-only` house product confirmed to have nothing for this check to validate |

Full regression: **677/677 existing + new tests pass**, `tsc --noEmit` clean, `eslint` clean (only
pre-existing-style warnings elsewhere in the repo, none new), `next build` succeeds.

## 5. No blocker reached this round

Everything in Section 5 of the directive ("safe, confirmed improvements... using existing code and
test fixtures") was achievable without live supplier credentials or a new business decision. The
one genuine blocker is the live-stock-quantity gap described in §3 — reported as a limit, not
silently worked around, and nothing was fabricated to make it appear solved.
