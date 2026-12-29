// Splits a product's existing `priceTiers` (wholesale cost run through the margin+.99 rule, plus
// the client's print-cost chart, baked together by catalogue-engine's export — see
// calculatePrice() in catalogue-engine/src/pricing/engine.ts) back into its two components: a
// pure blank-garment price and the chart's per-location printing cost. This is deliberately NOT a
// second pricing pipeline — it's algebra on numbers the site already computes and already shows
// the customer, so "Buy It Blank" and Studio's line-item breakdown stay consistent with the
// shop's "From $X" price instead of drifting from it.
//
// PRICING AUDIT (2026-09-24) — two corrections landed together, see PROJECT_NOTES.md for the full
// writeup:
//   1. catalogue-engine's "40%" was a MARKUP (cost x 1.40), not the client's specified 40% GROSS
//      MARGIN (cost / 0.60) — fixed in catalogue-engine/src/pricing/engine.ts. That fix requires
//      re-running the export pipeline against live supplier cost data (this session has no
//      database access to do that) — so `priceTiers`/`startingPrice` in the CURRENTLY exported
//      src/lib/generated/products.json still reflect the OLD markup math until that re-export
//      happens. blankUnitPrice() below is pure algebra on whatever that file currently contains,
//      so it will automatically become margin-correct the moment the file is regenerated — no
//      code change needed here for that part.
//   2. This file was unconditionally adding a flat $20 DESIGN_FEE on top of printing cost for
//      EVERY customized order — on top of a first-print fee that is ALSO $20 at quantity 1-2,
//      silently double-charging (a $15 blank + $20 print should total $35, not $35 + another $20
//      design fee = $55). Removed for the standard self-service Studio flow (see
//      calculateCustomizePrice below) — DESIGN_FEE/the `designFee` field are kept only because
//      Maple-assisted/"Surprise Me" design SERVICE flows may get a real fee later; they must never
//      apply it automatically to a customer who designs their own artwork.
//
// The three charts (apparel, headwear, mug) share the client's quantity-tier boundaries but
// different dollar values and, for mugs, a different SHAPE (a decoration MODE choice, not
// additive locations) — see catalogue-engine/src/pricing/rules/seed-data.ts, duplicated here
// since the frontend has no runtime dependency on that package (static-JSON architecture). These
// are the client's own published printing costs, not a secret, so mirroring them here is safe; if
// the chart ever changes both copies need updating.

import type { CatalogueProduct } from "@/lib/products";
import { familyFor, type ProductFamily } from "@/lib/studio/productDecorationProfile";
import { bundleOption, bundleUnitPrice, retailBundleEntryFor } from "@/lib/houseProducts/pricing/bundles";

export interface ChartTier {
  minQty: number;
  maxQty: number | null;
  firstLocationCost: number;
  additionalLocationCost: number;
}

const APPAREL_CHART: ChartTier[] = [
  { minQty: 1, maxQty: 2, firstLocationCost: 20.0, additionalLocationCost: 5.0 },
  { minQty: 3, maxQty: 10, firstLocationCost: 18.0, additionalLocationCost: 4.5 },
  { minQty: 11, maxQty: 35, firstLocationCost: 15.0, additionalLocationCost: 4.0 },
  { minQty: 36, maxQty: 70, firstLocationCost: 12.0, additionalLocationCost: 3.5 },
  { minQty: 71, maxQty: 99, firstLocationCost: 9.0, additionalLocationCost: 3.25 },
  { minQty: 100, maxQty: null, firstLocationCost: 7.0, additionalLocationCost: 3.0 },
];

const HEADWEAR_CHART: ChartTier[] = [
  { minQty: 1, maxQty: 2, firstLocationCost: 12.0, additionalLocationCost: 3.0 },
  { minQty: 3, maxQty: 10, firstLocationCost: 10.0, additionalLocationCost: 2.5 },
  { minQty: 11, maxQty: 35, firstLocationCost: 8.0, additionalLocationCost: 2.0 },
  { minQty: 36, maxQty: 70, firstLocationCost: 7.0, additionalLocationCost: 1.75 },
  { minQty: 71, maxQty: 99, firstLocationCost: 6.5, additionalLocationCost: 1.5 },
  { minQty: 100, maxQty: null, firstLocationCost: 5.99, additionalLocationCost: 1.0 },
];

export interface MugChartTier {
  minQty: number;
  maxQty: number | null;
  oneSideCost: number;
  wrapAroundCost: number;
}

// Mugs are a decoration-METHOD choice (one-side vs wrap-around), never "first print + additional
// locations" — a wrap-around mug is one selected option, not two stacked print charges. No live
// mug product exists yet (S&S/SanMar don't carry drinkware — see productDecorationProfile.ts's
// familyFor comment), so this is the pricing FORMULA only; Studio has no decoration-mode picker UI
// to wire it into yet, honestly deferred until a real mug product exists to test against.
export const MUG_CHART: MugChartTier[] = [
  { minQty: 1, maxQty: 2, oneSideCost: 10.0, wrapAroundCost: 15.0 },
  { minQty: 3, maxQty: 10, oneSideCost: 8.0, wrapAroundCost: 12.0 },
  { minQty: 11, maxQty: 35, oneSideCost: 7.5, wrapAroundCost: 10.0 },
  { minQty: 36, maxQty: 70, oneSideCost: 7.0, wrapAroundCost: 9.0 },
  { minQty: 71, maxQty: 99, oneSideCost: 6.5, wrapAroundCost: 8.0 },
  { minQty: 100, maxQty: null, oneSideCost: 5.99, wrapAroundCost: 7.0 },
];

/** No longer applied automatically anywhere (see this file's 2026-09-24 header note) — kept only
 *  as the number a future Maple-assisted/Designer-service fee would reuse, never charged to a
 *  standard self-service Studio order. */
export const DESIGN_FEE = 20.0;

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/** Split out from chartFor() (Round 5B Section 09) so a client component holding only a design
 *  project's categorySlug/subcategorySlug — not a full CatalogueProduct — can pick the same chart
 *  calculateCustomizePrice() uses, for a live display that must floor its printing estimate with
 *  floorPrintingSubtotal() below instead of silently diverging from checkout's real total. */
export function chartForFamily(categorySlug: string, subcategorySlug: string): ChartTier[] | null {
  const family: ProductFamily = familyFor(categorySlug, subcategorySlug);
  if (family === "headwear") return HEADWEAR_CHART;
  if (family === "mug") return null; // mugs use MUG_CHART's mode-based shape, not this additive-location shape
  if (family === "tee" || family === "hoodie" || family === "jacket" || family === "joggers" || family === "accessory") return APPAREL_CHART;
  return null; // business-card/flyer/poster — no approved apparel-style print rule; see Phase 11's "unmapped" handling
}

function chartFor(product: CatalogueProduct): ChartTier[] | null {
  return chartForFamily(product.categorySlug, product.subcategorySlug);
}

function tierFor<T extends { minQty: number; maxQty: number | null }>(chart: T[], quantity: number): T {
  return chart.find((t) => quantity >= t.minQty && (t.maxQty === null || quantity <= t.maxQty)) ?? chart[chart.length - 1];
}

/** The garment's retail price alone, with no decoration — constant across quantity (the client's
 *  chart has no blank-garment quantity discount, only a printing-cost one). Returns null when the
 *  product has no chart at all (bags, aprons, etc. — already `quote_required` everywhere else),
 *  OR when its family has no apparel-shaped print chart (mugs, flat-print families) — those still
 *  get a real blank price via `product.startingPrice` directly where a chart isn't needed to
 *  subtract a printing component out of it first. */
export function blankUnitPrice(product: CatalogueProduct): number | null {
  // Round 5 Phase 3: a `houseProductKind: "price-list"` product's own `priceTiers` is ITS OWN
  // quantity-discount tier ladder (e.g. $0.39/unit at 100-199 for loyalty cards), never
  // catalogue-engine's apparel-chart output -- a completely different structure sharing the same
  // field name. `ProductDetail.tsx` and priceCartItem.ts's BLANK branch each already special-cased
  // this at their own call site (`priceListed ? null : blankUnitPrice(product)`); this is that same
  // guard moved INSIDE the shared function so every caller gets it, closing a real gap neither of
  // those two point-fixes covered: priceCartItem.ts's CUSTOM branch called calculateCustomizePrice()
  // (which calls this function) with no such guard at all. Confirmed exploitable against all 29 real
  // published price-list products: any of them, reached via a direct POST /api/studio bypassing the
  // UI's own capability gate (the real product pages never offer a Customize button for these, but
  // the API itself never checked that), produced a genuinely NEGATIVE checkout total once quantity
  // crossed into a higher apparel-chart tier (e.g. -$1261 at qty 100 for loyalty-cards) instead of
  // ever reaching the correct price-list recompute path -- a real, catalogue-wide pricing-integrity
  // bug, not a hypothetical one. See priceCartItem.ts's CUSTOM branch for where that recompute path
  // actually lives (recomputeHouseProductTotalCents) once this returns null.
  if (product.houseProductKind === "price-list") return null;
  if (product.priceTiers === null || product.startingPrice === null) return null;
  const chart = chartFor(product);
  if (!chart) return product.startingPrice; // no printing-chart subtraction applies to this family
  return round2(product.startingPrice - chart[0].firstLocationCost);
}

/**
 * The lowest genuine customer-purchasable starting price for catalogue DISPLAY surfaces only —
 * Shop card, homepage rail, category/subcategory grid, search results. Deliberately NOT consumed
 * by checkout (priceCartItem.ts keeps calling blankUnitPrice()/calculateCustomizePrice() directly)
 * so nothing here can ever change what a customer is actually charged — this function only decides
 * what number a listing shows before the customer clicks through.
 *
 * Found during a storefront pricing audit: every catalogue listing surface was showing
 * `product.startingPrice` raw, which for apparel/headwear-chart products already has the chart's
 * first-location print cost baked in (catalogue-engine's export bakes priceTiers' chart cost into
 * startingPrice — see this file's header) — a $11.33 blank t-shirt was showing as $31.33. For
 * every other product (house products, bundle products, or any supplier item missing chart tier
 * data entirely), startingPrice was NEVER chart-inclusive to begin with, so it's returned
 * completely unchanged.
 *
 * REGRESSION found and fixed during the follow-up supplier-pricing-recovery audit: `priceTiers
 * === null` alone is NOT a sufficient gate. `houseProductKind: "price-list"` house products
 * (printCatalogue.ts — letterhead, business envelopes, rack cards, and other stationery/price-list
 * items) DO carry a real, non-null `priceTiers` array — but it's that product's OWN quantity-
 * discount tier ladder (e.g. $0.39/unit at 100-199, cheaper per-unit at higher quantities), a
 * completely different structure with the same field name, not catalogue-engine's apparel chart
 * output. These subcategories (e.g. "stationery") aren't in `familyFor()`'s explicit mapping list,
 * so they default to the "tee" family, which `chartFor()` gives the apparel chart to — so this
 * function was subtracting the apparel chart's $20 first-location cost from a $0.39 starting
 * price, displaying "From -$19.61" for 28 real products. Confirmed and fixed by checking
 * `houseProductKind` FIRST: ANY house product (business-card, sticker, mug-*, promo-*, price-list,
 * quote-only, banner, ...) never went through catalogue-engine's apparel pricing formula
 * regardless of what its own `priceTiers` field happens to contain, so it always displays
 * `startingPrice` unchanged — only a genuine supplier product (no houseProductKind at all) with
 * real priceTiers ever reaches the chart subtraction below.
 */
export function catalogueDisplayPrice(product: CatalogueProduct): number | null {
  if (product.startingPrice === null) return null;
  // Round 4: a case/pack bundlePricing product's own startingPrice is still the OLD case/pack
  // total (e.g. $77.22 for a case of 36 mugs) — every catalogue listing surface must show the
  // real individual retail price instead, the same one retailBundleEntryFor() already prices the
  // product page and checkout from, or this would silently regress to quoting a stale wholesale
  // figure everywhere except the product page itself. Mirrors BundleConfigurator's own default
  // option selection (its productOptions group's first value) so the "from" price shown here
  // matches what a customer actually sees first when they open the product.
  if (product.bundlePricing && product.bundlePricing.length > 0) {
    const option = bundleOption(product)?.values[0] ?? null;
    const entry = retailBundleEntryFor(product, option);
    const unitPrice = entry ? bundleUnitPrice(entry, entry.tiers[0]?.bundleCount ?? 1) : null;
    return unitPrice ?? product.startingPrice;
  }
  if (product.houseProductKind) return product.startingPrice;
  if (product.priceTiers === null) return product.startingPrice;
  return blankUnitPrice(product);
}

export type ProductPriceStatus = "priced" | "quote_required" | "price_pending";

/** Supplier subcategories with NO client-provided print-cost chart at all, by design -- mirrors
 *  catalogue-engine's own `APPAREL_PRODUCT_TYPES`/`route-map.mjs` comment verbatim ("Bags and
 *  aprons: no chart, so callers should export/price them as quote-required, never a guessed
 *  number" / "'accessory' (socks/scarves/gloves) has no client print-cost chart"). These three
 *  specific hats-accessories subcategories can NEVER be priced through this pipeline regardless of
 *  supplier stock or cost data -- a permanent architectural decision, not a sync gap that might
 *  resolve on its own. Every OTHER real supplier subcategory (t-shirts, polos, hoodies, jackets,
 *  youth/workwear lines, caps, beanies) IS chart-eligible, so an unpriced product there reflects a
 *  genuine current-data gap instead (see resolveProductPriceStatus below). */
const STRUCTURALLY_UNCHARTABLE_SUBCATEGORIES = new Set(["hats-accessories/bags", "hats-accessories/aprons", "hats-accessories/accessories"]);

/**
 * Classifies WHY a product has no customer-facing price, for internal reporting and catalogue
 * ordering -- never shown to the customer as this literal string. Added during the supplier-
 * pricing-recovery audit after finding the Shop's "Quote required" label was being applied to two
 * genuinely different situations that must not be conflated:
 *
 *   'priced'         -- catalogueDisplayPrice() resolved a real number.
 *   'quote_required' -- a genuine, permanent business/architecture decision: either an explicit
 *                        houseProductKind ("quote-only"/"price-list"), or one of the three
 *                        structurally-unchartable hats-accessories subcategories above. These will
 *                        never resolve into a price through this pipeline without a deliberate
 *                        pricing-model change (e.g. a client-approved bag/apron print-cost chart).
 *   'price_pending'  -- a genuine supplier product in an otherwise chart-eligible subcategory
 *                        (t-shirts, polos, hoodies, jackets, caps, workwear, ...) that currently
 *                        has no resolvable cost -- confirmed by tracing the real pipeline
 *                        (supplier connectors mark a variant `isOrderable` based on live,
 *                        point-in-time warehouse stock; catalogue-engine's export only prices a
 *                        product when at least one variant has a currently-orderable offer). This
 *                        is the single largest cause (432 of 546 at audit time) and is expected to
 *                        shrink on its own once a fresh supplier sync picks up restocked
 *                        inventory -- never fabricate a price for these in the meantime.
 */
export function resolveProductPriceStatus(product: CatalogueProduct): ProductPriceStatus {
  if (catalogueDisplayPrice(product) !== null) return "priced";
  // "canvas-print" (Wall Arts) is architecturally identical to "quote-only" for this purpose: no
  // production cost has been confirmed for any configuration, by design -- it just also gets a
  // real Studio editor (canvasPrintCustomization.ts), unlike plain quote-only products. Missing it
  // here was the root cause of a real customer-facing defect (Round 4B Phase 3): Wall Arts'
  // Custom Canvas Prints fell through to "price_pending" and rendered the misleading "Price
  // unavailable" wording (implying a transient supplier-data gap) instead of "Quote required".
  if (
    product.houseProductKind === "quote-only" ||
    product.houseProductKind === "price-list" ||
    product.houseProductKind === "canvas-print"
  ) {
    return "quote_required";
  }
  if (STRUCTURALLY_UNCHARTABLE_SUBCATEGORIES.has(`${product.categorySlug}/${product.subcategorySlug}`)) return "quote_required";
  return "price_pending";
}

export interface CustomizePriceBreakdown {
  blankUnitPrice: number;
  blankSubtotal: number;
  /** Always 0 for a standard self-service Studio order (see this file's header note) — kept as a
   *  field, not deleted, only so an already-frozen DesignProject snapshot from BEFORE this fix
   *  (which may carry a real $20 here) keeps totaling correctly without needing a data migration;
   *  see StudioClient.tsx's live-price recompute, which adds this same field back in unchanged. */
  designFee: number;
  printLocationsCount: number;
  printingSubtotal: number;
  /** Per-unit chart cost for exactly 1 print location, at this order's quantity tier — carried
   *  into the DesignProject's pricingSnapshot so Studio can recompute the printing line live as
   *  the customer adds/removes sides, without re-importing this module's chart data. */
  chartFirstLocationCost: number;
  /** Per-unit chart cost for each additional location beyond the first, same tier. */
  chartAdditionalLocationCost: number;
  total: number;
  quantityTierLabel: string;
}

/** Round 5 Phase 3 follow-up, now shared (Round 5B Section 09): a catalogue-wide exhaustive test
 *  (this file's own test suite, same treatment Phase 3 already gave bundleTotalPrice() after the
 *  real 11oz-mug cliff) proved by EXHAUSTIVE SCAN, not hand reasoning, that the naive
 *  `perUnitPrinting * quantity` has the identical class of bug as the bundle case: at a tier
 *  boundary where the per-unit printing rate drops, a real low-blank-price product (e.g. $13.99)
 *  can see its TOTAL decrease when quantity rises by exactly 1 (confirmed: qty 10 -> 11 for the
 *  live "Men's Pro-Lock Performance T-Shirt" dropped $319.90 -> $318.89). The blank-garment
 *  portion alone is always monotonic (a flat per-unit rate x quantity can never decrease), so the
 *  floor only needs to apply to the printing component -- checked against every EARLIER tier's own
 *  rate at the largest quantity that tier could apply to (one unit below the next tier's own
 *  threshold), same floor construction as bundleTotalPrice(), not just the immediately preceding
 *  tier, since a future chart edit could in principle make an even-earlier tier the binding
 *  constraint.
 *
 *  Exported (Round 5B Section 09) so StudioClient's live price-estimate display can floor its own
 *  printing-cost reconstruction identically, instead of recomputing the UNFLOORED naive value and
 *  silently showing a lower number than checkout will actually charge -- confirmed by numerical
 *  analysis this phase to be a real, sometimes large gap (e.g. the apparel chart's 71-unit
 *  boundary: naive 1-location estimate $639 vs the correct floored $840, a $201 difference, far
 *  more than "a few dollars"), not a cosmetic rounding nit. */
export function floorPrintingSubtotal(chart: ChartTier[], quantity: number, locations: number): number {
  const tierIndex = chart.findIndex((t) => quantity >= t.minQty && (t.maxQty === null || quantity <= t.maxQty));
  const effectiveTierIndex = tierIndex === -1 ? chart.length - 1 : tierIndex;
  const tier = chart[effectiveTierIndex];
  const perUnitPrinting = tier.firstLocationCost + tier.additionalLocationCost * (locations - 1);
  let printingSubtotal = round2(perUnitPrinting * quantity);
  for (let j = 0; j < effectiveTierIndex; j++) {
    const priorTier = chart[j];
    const nextThreshold = chart[j + 1]?.minQty;
    if (nextThreshold === undefined) continue;
    const boundaryQty = nextThreshold - 1;
    const priorPerUnitPrinting = priorTier.firstLocationCost + priorTier.additionalLocationCost * (locations - 1);
    const floor = round2(priorPerUnitPrinting * boundaryQty);
    if (floor > printingSubtotal) printingSubtotal = floor;
  }
  return printingSubtotal;
}

/** Full customize-flow price: blank garment x qty, plus the chart's per-location printing cost x
 *  qty for however many sides actually have artwork on them. NO automatic design/customization
 *  fee (see this file's 2026-09-24 header note — that was a real double-charge bug, not a client
 *  pricing decision). Returns null for a family with no apparel-shaped print chart (e.g. mugs —
 *  use calculateMugDecorationPrice instead; flat-print families — no approved print rule yet). */
export function calculateCustomizePrice(
  product: CatalogueProduct,
  quantity: number,
  printLocationsCount: number,
): CustomizePriceBreakdown | null {
  const blank = blankUnitPrice(product);
  const chart = chartFor(product);
  if (blank === null || chart === null || quantity < 1) return null;
  const tierIndex = chart.findIndex((t) => quantity >= t.minQty && (t.maxQty === null || quantity <= t.maxQty));
  const effectiveTierIndex = tierIndex === -1 ? chart.length - 1 : tierIndex;
  const tier = chart[effectiveTierIndex];
  const locations = Math.max(1, printLocationsCount);

  const blankSubtotal = round2(blank * quantity);
  const printingSubtotal = floorPrintingSubtotal(chart, quantity, locations);
  const designFee = 0;

  return {
    blankUnitPrice: blank,
    blankSubtotal,
    designFee,
    printLocationsCount: locations,
    printingSubtotal,
    chartFirstLocationCost: tier.firstLocationCost,
    chartAdditionalLocationCost: tier.additionalLocationCost,
    total: round2(blankSubtotal + designFee + printingSubtotal),
    quantityTierLabel: tier.maxQty === null ? `${tier.minQty}+` : `${tier.minQty}-${tier.maxQty}`,
  };
}

export interface MugDecorationPriceBreakdown {
  blankUnitPrice: number;
  blankSubtotal: number;
  decorationMode: "one_side" | "wrap_around";
  decorationCostPerUnit: number;
  decorationSubtotal: number;
  total: number;
  quantityTierLabel: string;
}

/** Mug pricing (Phase 9): a decoration MODE choice, not "first print + additional locations" — a
 *  wrap-around mug is one selected option, never first-print-cost plus a second charge on top.
 *  Formula-only today (see MUG_CHART's own comment on why Studio has no UI wired to this yet). */
export function calculateMugDecorationPrice(
  product: CatalogueProduct,
  quantity: number,
  decorationMode: "one_side" | "wrap_around",
): MugDecorationPriceBreakdown | null {
  if (product.priceTiers === null || product.startingPrice === null || quantity < 1) return null;
  const blank = product.startingPrice;
  const tier = tierFor(MUG_CHART, quantity);
  const decorationCostPerUnit = decorationMode === "one_side" ? tier.oneSideCost : tier.wrapAroundCost;

  const blankSubtotal = round2(blank * quantity);
  const decorationSubtotal = round2(decorationCostPerUnit * quantity);

  return {
    blankUnitPrice: blank,
    blankSubtotal,
    decorationMode,
    decorationCostPerUnit,
    decorationSubtotal,
    total: round2(blankSubtotal + decorationSubtotal),
    quantityTierLabel: tier.maxQty === null ? `${tier.minQty}+` : `${tier.minQty}-${tier.maxQty}`,
  };
}
