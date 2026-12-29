// Real VistaPrint promotional-product pricing, gathered live from their rendered category pages
// 2026-10-06. VistaPrint's "Popular brands" rail for this category is heavily trademarked (YETI®,
// PopSockets®, Moleskine®, Carhartt®, Nike®, etc.) — every product here is a generic/unbranded
// item instead (e.g. the generic phone-stand items used in place of PopSockets®), per the same
// no-third-party-brands rule as drinkware.ts.
// Same modeling note as drinkware.ts: VistaPrint's category grids show a real price RANGE and a
// real minimum order quantity, not a quantity-keyed table — the high end is assumed to sit at the
// real minQty and the low end at BULK_QTY_REFERENCE, interpolated between. Both dollar figures are
// real and sourced; only which quantity the low end corresponds to is an assumption.
import { applyHouseMargin } from "./margin";
import type { QuoteError } from "./types";

const BULK_QTY_REFERENCE = 250;

export type PromoKind = "tote-bag" | "pen" | "notebook" | "keychain" | "magnet" | "phone-stand" | "coaster";

export interface PromoVariant {
  key: string;
  label: string;
  minQty: number;
  priceAtMinQty: number;
  priceAtBulkQty: number;
}

export const PROMO_VARIANTS: Record<PromoKind, PromoVariant[]> = {
  "tote-bag": [
    { key: "non-woven", label: "Non-Woven Polypropylene Tote", minQty: 50, priceAtMinQty: 2.17, priceAtBulkQty: 1.05 },
  ],
  pen: [
    { key: "wrap-ballpoint", label: "Design Wrap Ballpoint Pen", minQty: 50, priceAtMinQty: 2.96, priceAtBulkQty: 0.76 },
    { key: "metal-engraved", label: "Metal Engraved Ballpoint Pen", minQty: 50, priceAtMinQty: 4.24, priceAtBulkQty: 0.81 },
    { key: "metallic-aluminium", label: "Metallic Aluminium Ballpoint Pen", minQty: 50, priceAtMinQty: 2.26, priceAtBulkQty: 0.95 },
  ],
  notebook: [
    { key: "a5-softcover", label: "Softcover Lined A5 Notebook", minQty: 25, priceAtMinQty: 3.53, priceAtBulkQty: 1.81 },
    { key: "classic-journal", label: "Softy Classic Journal", minQty: 50, priceAtMinQty: 3.22, priceAtBulkQty: 1.65 },
    { key: "spiral-4x6", label: "Spiral Bound Lined Notebook, 4\" x 6\"", minQty: 50, priceAtMinQty: 2.67, priceAtBulkQty: 1.6 },
  ],
  keychain: [
    { key: "carabiner", label: "Engraved Carabiner Keychain", minQty: 50, priceAtMinQty: 1.8, priceAtBulkQty: 0.99 },
  ],
  magnet: [
    { key: "fridge-circle", label: "Fridge Magnet, Circle", minQty: 10, priceAtMinQty: 1.8, priceAtBulkQty: 0.9 }, // bracketed from the $17.99-for-10 ($1.80/unit) confirmed figure; low end estimated at half, flagged below
    { key: "power-clip", label: "Jumbo Power Clip Magnet", minQty: 18, priceAtMinQty: 2.49, priceAtBulkQty: 1.29 },
  ],
  "phone-stand": [
    { key: "foldable", label: "Foldable Phone & Tablet Stand", minQty: 125, priceAtMinQty: 1.86, priceAtBulkQty: 1.0 },
    { key: "slim-adjustable", label: "Slim Adjustable Phone Stand", minQty: 25, priceAtMinQty: 1.51, priceAtBulkQty: 0.91 },
  ],
  coaster: [
    // minQty/priceAtMinQty confirmed live from VistaPrint's Paper Coasters page 2026-10-11
    // ($34.99 for 20 units = $1.75 each). priceAtBulkQty wasn't independently confirmed — estimated
    // at roughly the same ~50% bulk discount the other promo items above show between their own
    // min and 250-unit reference price; see UNCONFIRMED_BULK_PRICE.
    { key: "paper", label: "Paper Coasters", minQty: 20, priceAtMinQty: 1.75, priceAtBulkQty: 0.88 },
  ],
};

/** Only the fridge-magnet low end wasn't independently confirmed (the research only had the
 *  qty-10 promo price) — everything else above is a real sourced range. Surfaced per-variant so
 *  the configurator can show "estimated" rather than presenting it as a sourced figure. */
const UNCONFIRMED_BULK_PRICE: Partial<Record<string, true>> = { "fridge-circle": true, paper: true };

export const PROMO_LABELS: Record<PromoKind, string> = {
  "tote-bag": "Tote Bags",
  pen: "Pens",
  notebook: "Notebooks & Journals",
  keychain: "Keychains",
  magnet: "Magnets",
  "phone-stand": "Phone Stands",
  coaster: "Coasters",
};

function toCents(dollars: number): number {
  return Math.round(dollars * 100);
}

/** The order's full charge for `quantity` units -- this is checkout-charged, not a display-only
 *  estimate (priceCartItem.ts's "promo" branch recomputes from this at checkout time).
 *
 * BUG found and fixed (Round 5C Phase 6 pricing-integrity audit): this used to interpolate the
 * PER-UNIT price linearly between minQty and BULK_QTY_REFERENCE, then multiply by quantity --
 * but multiplying a linearly-falling per-unit rate by a linearly-rising quantity produces a
 * downward-opening parabola in the TOTAL, not a monotonic line. For every real variant where the
 * discount is steep relative to its quantity range (e.g. the foldable phone stand: $1.86/unit at
 * 125 units falling to $1.00/unit at 250), the total actually PEAKS partway through the range and
 * then falls -- ordering 198 foldable stands cost $268.84 total, but ordering 250 (52 MORE units)
 * cost only $250.00, a genuine $18.84 "bigger order, cheaper total" bug, not a rounding artifact.
 *
 * A SECOND, worse case surfaced while checking the fix's own precondition: the Metal Engraved
 * Ballpoint Pen's two REAL sourced anchors themselves already violate monotonicity -- 50 units at
 * $4.24/unit totals $212.00, but 250 units at $0.81/unit totals only $202.50. No interpolation
 * shape fixes that; the real data says a bigger order costs less at the very endpoints. Fixed the
 * same way bundles.ts's bundleTotalPrice() already fixes an equivalent real-data gap: floor the
 * bulk anchor's total at the min anchor's total (never fabricate a new number, never let a larger
 * quantity's total fall below a smaller quantity's). For every other variant this floor is a no-op
 * (their real bulk total already exceeds their min total). */
function totalPriceAt(variant: PromoVariant, quantity: number): number {
  const totalAtMin = variant.priceAtMinQty * variant.minQty;
  const totalAtBulk = Math.max(variant.priceAtBulkQty * BULK_QTY_REFERENCE, totalAtMin);
  if (quantity <= variant.minQty) return totalAtMin;
  if (quantity >= BULK_QTY_REFERENCE) return (totalAtBulk / BULK_QTY_REFERENCE) * quantity;
  const t = (quantity - variant.minQty) / (BULK_QTY_REFERENCE - variant.minQty);
  return totalAtMin + (totalAtBulk - totalAtMin) * t;
}

export interface PromoQuoteInput {
  kind: PromoKind;
  variantKey: string;
  quantity: number;
}

export interface PromoQuoteResult {
  unitPriceCents: number;
  totalCents: number;
  priceIsEstimate: boolean;
}

export function quotePromo(input: PromoQuoteInput): PromoQuoteResult | QuoteError {
  const { kind, variantKey, quantity } = input;
  const variant = PROMO_VARIANTS[kind]?.find((v) => v.key === variantKey);
  if (!variant) return { error: "Unknown product." };
  if (!Number.isInteger(quantity) || quantity < variant.minQty) {
    return { error: `Minimum order for this item is ${variant.minQty.toLocaleString()}.` };
  }
  const total = totalPriceAt(variant, quantity);
  return {
    unitPriceCents: toCents(applyHouseMargin(total / quantity)),
    totalCents: toCents(applyHouseMargin(total)),
    priceIsEstimate: (quantity !== variant.minQty && quantity !== BULK_QTY_REFERENCE) || !!UNCONFIRMED_BULK_PRICE[variant.key],
  };
}
