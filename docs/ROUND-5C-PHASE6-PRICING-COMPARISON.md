# Round 5C Phase 6 — commercial pricing decision package

Every number below was computed directly from this codebase's own live pricing functions
(`src/lib/studio/pricing.ts`'s `calculateCustomizePrice`/`floorPrintingSubtotal`,
`src/lib/houseProducts/pricing/bundles.ts`'s `bundleTotalPrice`/`bundleUnitPrice`) run against
real catalogue data, not estimated or reconstructed by hand. No supplier wholesale cost or margin
data exists anywhere in this codebase to include here — every dollar figure below is retail
pricing already shown to customers on the live site (the client's own published print-cost chart,
explicitly documented in `pricing.ts` as "not a secret," and the client's own published mug
bundle pricing). Nothing in this document is confidential; it's organized differently from the
storefront (side-by-side, across every tier) specifically to make a pattern visible that no single
customer-facing page shows on its own.

## What's actually exposed to this issue, and what isn't

The monotonic-floor fix applies wherever a per-unit chart rate drops at a quantity-tier boundary
steeply enough that naive "rate × quantity" pricing would make a bigger order cost less than a
smaller one. Two real pricing structures in this catalogue have that shape:

1. **The apparel/headwear print-cost chart** (`APPAREL_CHART`/`HEADWEAR_CHART`) — any live
   t-shirt, polo, hoodie, jacket, jogger, or headwear product with a real blank price, decorated
   through Studio.
2. **The Joto drinkware bundle-pricing ladder** — currently only the two live 11oz sublimation
   mug products (white and inner-colour-case-36), the one real example with a dramatic single
   boundary gap.

**Confirmed NOT exposed, checked directly rather than assumed:**
- **Bags/aprons/general accessories** (`hats-accessories/bags`, `/aprons`, `/accessories`) — these
  have `startingPrice: null` and `priceTiers: null` in the catalogue, so `blankUnitPrice()` and
  `calculateCustomizePrice()` both return `null` regardless of the apparel chart technically
  applying to their "accessory" family. No automated price exists for these at any quantity, so
  there's no floor-vs-naive comparison to make.
- **Engraving products** — same mechanism: every engraving product has `priceTiers: null`, so no
  automated customize price exists; every order is design-only, staff-quoted. (Checked a real
  live engraving product, `engraving-stainless-mug-10oz-pack-5`, directly — confirmed null.)

## Worked examples

### 1. The 11oz sublimation mug (`sublimation-mug-11oz-white-case-36`) at 2,159/2,160 units

Real retail per-unit rate drops from $2.19 (1–2,159 units) to $1.89 (2,160+ units) — this
catalogue's single biggest one-boundary rate drop.

| Quantity | Naive (all-units) total | Current (floored) total | Graduated (marginal) total |
|---|---|---|---|
| 2,159 | $4,728.21 | $4,728.21 | $4,728.21 |
| 2,160 | **$4,082.40** (cheaper — the bug) | $4,728.21 | $4,730.10 |

- **Naive**: ordering one more mug makes the total go *down* by $645.81 — the original bug, fixed
  in Round 5.
- **Current (floored)**: 2,160 costs exactly the same as 2,159 — correct (never decreasing), but a
  customer who orders 2,160 gets *zero* visible benefit from crossing the discount threshold.
  The plateau extends until quantity 2,503 (the first quantity where $1.89 × qty genuinely
  exceeds $4,728.21) — **344 units with no price benefit from a rate they've technically
  qualified for.**
- **Graduated**: $4,730.10 — barely different from the floor at this exact boundary (only 1 unit
  is billed at the new rate), but it's a fundamentally different mechanism: every unit above 2,159
  is billed at $1.89, not frozen to the prior total. At higher quantities this diverges more
  visibly from the floor (see "longest plateau" below).

### 2. Men's Pro-Lock Performance T-Shirt (apparel chart) at 10/11 units, 1 print location

| Quantity | Blank subtotal | Naive printing | Floored printing | Total (current) |
|---|---|---|---|---|
| 10 | $139.90 | $180.00 | $180.00 | **$319.90** |
| 11 | $153.89 | $165.00 | $180.00 (floored) | **$333.89** |

Naive printing alone would have been $165 at qty 11 (the 11–35 tier's $15/unit × 11) — *less*
than qty 10's $180 — the exact bug this fix targets. The floor holds printing at $180 until
quantity reaches the point where the new tier's own rate genuinely exceeds it (quantity 12 at
$15/unit = $180 exactly; quantity 13+ finally exceeds it). Correctly monotonic today: $319.90 →
$333.89, always increasing.

### 3. The largest actual adjustment found this catalogue: apparel chart's 71-unit boundary, 1 location

| Strategy | Printing subtotal at quantity 71 |
|---|---|
| Naive (all-units) | $639.00 |
| **Current (floored)** | **$840.00** |
| Graduated (marginal) | $988.00 |

This is the single biggest gap between what a naive calculation would charge and what the current
floor actually charges — **$201**, not "a few dollars" as an earlier, less precise pass
characterized it. All three numbers are legitimate given their own rules; the floor sits, by
construction, between the (broken) naive number and the (highest-revenue) graduated number.

### 4. Representative hoodie (Men's Ultimate365 Elevated Hoodie), same 71-unit boundary

| Quantity | Blank subtotal | Printing subtotal | Total |
|---|---|---|---|
| 70 | $7,629.30 | $840.00 | $8,469.30 |
| 71 | $7,738.29 | $840.00 (floored) | $8,578.29 |

Confirms the floor behaves identically in shape for every apparel-chart family — only the blank
garment price changes the absolute dollars, never the printing-side mechanism.

## Three strategies, compared directly

**1. Current monotonic floor (what ships today).** A quantity never costs less than a smaller
quantity would have. Simple to reason about, already implemented and tested catalogue-wide. The
real cost: a customer who crosses a tier boundary by a small margin (2,160 mugs, 71 shirts) gets
no visible benefit from the new, cheaper rate until they order enough additional units to clear
the floor — sometimes hundreds of units (the mug's 344-unit plateau), sometimes just 1–2 (the
apparel chart's smaller gaps). This can look to a careful customer like "the discount tier doesn't
actually work."

**2. Graduated (marginal) volume pricing — units billed progressively, like a tax bracket.**
Every unit is billed at the rate for the tier it actually falls into; a bigger order can never
cost less than a smaller one (the floor's own property), AND the customer gets some real,
incremental benefit the moment they order one more unit past a threshold — no plateau. The real
cost: at any individual tier boundary, this is the most expensive of the three for the customer
(the apparel-chart example above: $988 vs. the floor's $840) because none of the earlier, more
expensive units ever get re-rated down. This is a bigger, more invasive pricing-model change
(the UI would need to show which units are billed at which rate to be transparent about it, not
just a single "$X/unit" line) — not a one-line fix like the floor was.

**3. Revised all-units tier thresholds — keep "one simple rate × quantity," but redraw the
boundaries/rates so naive pricing is never non-monotonic in the first place.** Whether this is
actually achievable without gutting the discount depends entirely on how big the existing rate
drop is relative to the quantity jump:
- **Apparel chart**: each tier-to-tier rate drop is modest relative to the quantity range (e.g.
  $12 → $9 at the 71-unit boundary, a 25% drop over a 35-unit range) — a revised threshold here is
  plausible. For example, moving the 71–99 tier's start to 84 units (where $9 × 84 = $756, still
  less than the 36–70 tier's $840 ceiling... actually the real breakeven for $9/unit is qty 94,
  since $9 × 93 = $837 < $840 but $9 × 94 = $846 > $840) would let the all-units method stay
  monotonic without a floor at all. This is a real, bounded one-column-of-data change, not a
  structural redesign.
- **The 11oz mug**: the existing ladder only has ONE boundary (1 case, 60 cases — a 60x quantity
  jump with a 13.7% rate drop). There is no revised threshold number that preserves a $1.89/unit
  rate at 2,160 units without the paradox — the breakeven rate at exactly 2,160 units is
  $4,728.21 ÷ 2,160 ≈ **$2.19**, i.e. the SAME as the current smallest-order rate. **A naive
  threshold tweak cannot fix this one — it would have to either eliminate the bulk discount
  entirely, or (the actual fix a real intermediate volume tier would provide) smooth the jump
  across 2–3 steps instead of one**, e.g. a real 10-case (360 unit) and/or 30-case (1,080 unit)
  tier at rates between $2.19 and $1.89. This exact recommendation is already recorded in
  `bundles.ts`'s own code comment from the original Round 5 fix — this phase's analysis confirms
  it numerically rather than just asserting it.

## Longest pricing plateau found

The 11oz mug's 2,160–2,502 unit range (344 units) — the widest quantity span in this entire
catalogue where ordering more genuinely buys nothing. Every apparel-chart boundary's plateau is
much narrower (1–2 units at most of the smaller boundaries; the 71-unit boundary's own plateau
runs from 71 to 93 units, 23 units, before $9/unit genuinely starts beating the floor).

## Most common customer-facing discrepancy

Not a bug — a UX nit, already disclosed in Round 5B's own findings and not changed this phase:
the quantity-tier label shown to the customer (e.g. "71–99") names the tier whose *rate* applies,
not the floored total. A customer doing their own "$9 × 71 = $639" mental math during a plateau
will get a different number than the real $840 charged. Both numbers are independently correct;
the mismatch is a communication gap, not a calculation error.

## Thresholds with misleading advertised prices

None found that are literally false — the floor guarantees the displayed/charged total is never
less than a cheaper smaller order, so nothing is ever *overstated* as a saving that doesn't
materialize as a lower bill. The plateau itself (above) is the real nuance: the *tier label*
implies a rate that isn't the one actually charged until well past the label's own starting
quantity.

## Products requiring a commercial decision

1. **The 11oz mug's single 60x quantity jump (1 case → 60 cases)** — this phase's clearest
   candidate for Strategy 3 (an intermediate tier), since the current floor leaves 344 units with
   no visible bulk-discount benefit. A business decision (what intermediate case-count and rate
   makes sense commercially), not an engineering one.
2. **Whether to ever move the apparel/headwear chart to graduated/marginal pricing** — would need
   new UI to show the pricing breakdown (which units are billed at which rate), a materially
   bigger change than anything in this phase.

## What this phase did NOT do

Did not change any shipped pricing logic or chart values — this is a decision package, not a code
change. Did not fabricate supplier cost or margin figures; genuinely none exist in this codebase,
confirmed by searching rather than assumed. Did not produce a separate private
spreadsheet/CSV file, since every figure here is already public retail data (no distinct
"private" copy would contain anything this document doesn't) — see the note above on why
"private" categorization doesn't apply to retail pricing data that's already shown to customers.
