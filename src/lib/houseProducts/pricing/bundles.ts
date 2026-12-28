// Pricing for supplier-bundle products (CatalogueProduct.bundlePricing — the Joto drinkware line,
// jotoDrinkwareCatalogDraft.ts). One cart "unit" is one bundle: a whole case, a whole pack, or a
// single item for sellUnit "unit". The cart quantity is the number of bundles, and the per-bundle
// price comes from the highest tier whose bundleCount the quantity reaches (e.g. 3 cases on a
// 1/2/6/20-case ladder pays the 2-case rate). Shared by BundleConfigurator (display), the cart
// (via CartItem.priceTiers built by bundleCartTiers) and priceCartItem (the server-side
// recompute before charging), so all three price an order identically.
import type { CatalogueProduct, SupplierBundlePricing } from "@/lib/products";
import { convertBundleEntryToIndividualUnits } from "./individualRetailPricing";

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/** The pricing entry for a chosen option value: an entry tied to that exact value wins, else the
 *  entry that applies to every option. Null when the option isn't priced (never guessed). */
export function bundleEntryFor(product: CatalogueProduct, option: string | null): SupplierBundlePricing | null {
  const entries = product.bundlePricing ?? [];
  return (
    (option ? entries.find((e) => e.appliesTo === option) : undefined) ??
    entries.find((e) => e.appliesTo === undefined) ??
    null
  );
}

/** The pricing entry to actually sell from — same as bundleEntryFor, except case/pack entries
 *  are converted to individual-unit retail pricing (Round 4 Phase 7: an ordinary customer can
 *  buy 1 mug, not a whole case), unless the product opts out via `bundleSoldAsWholeBundleOnly`
 *  (reserved for a genuine non-divisible pack, e.g. a mixed sample pack of 36 assorted mugs,
 *  where "1 unit" wouldn't mean anything specific). This is the ONE place that decides individual
 *  vs. case/pack pricing — BundleConfigurator (display) and priceCartItem (server-side recompute)
 *  both call this instead of bundleEntryFor, so neither can diverge from the other. */
export function retailBundleEntryFor(product: CatalogueProduct, option: string | null): SupplierBundlePricing | null {
  const entry = bundleEntryFor(product, option);
  if (!entry || product.bundleSoldAsWholeBundleOnly) return entry;
  return convertBundleEntryToIndividualUnits(entry);
}

/** The one selectable option group (colour, size or finish) — every bundle product has at most one. */
export function bundleOption(product: CatalogueProduct): { name: string; values: string[] } | null {
  const o = product.productOptions?.find((g) => g.values.length > 0);
  return o ? { name: o.name, values: o.values } : null;
}

/** Whether `option` is a value the customer may actually pick for this product. */
export function isValidBundleOption(product: CatalogueProduct, option: string | null): boolean {
  const o = bundleOption(product);
  if (!o) return option === null || option === "";
  return option !== null && o.values.includes(option);
}

/** Price of ONE bundle when `bundles` are ordered — null below the first tier's minimum. Pure
 *  per-tier lookup, unchanged from before Round 5 -- NEVER multiply this back out by `bundles` to
 *  get a total (see bundleTotalPrice's header for why rounding this to the cent and reconstructing
 *  the total from it is unsafe at large quantities). This is a display-only "$X.XX each" figure. */
export function bundleUnitPrice(entry: SupplierBundlePricing, bundles: number): number | null {
  const tier = [...entry.tiers].reverse().find((t) => bundles >= t.bundleCount);
  return tier ? round2(tier.totalCad / tier.bundleCount) : null;
}

/** The actual amount to charge for `bundles` units -- null below the first tier's minimum.
 *
 * BUG found and fixed (Round 5 Phase 3, owner-reported on the live Preview): bundleUnitPrice()
 * alone implements "all-units" pricing -- crossing a quantity threshold re-prices EVERY unit at
 * the new rate, not just the units past the threshold. For most of this catalogue's tier ladders
 * that's harmless (the rate drop at each boundary is small relative to the quantity jump), but the
 * real 11oz mug case/pallet ladder (jotoDrinkwareCatalogDraft.ts: 1 case=36 units @ $77.22 ->
 * individually $2.19; 60 cases=2160 units @ $3,931.20 -> individually $1.89) has a big enough rate
 * drop at its one real boundary that 2,159 units ($2.19 x 2,159 = $4,728.21) cost MORE in total
 * than 2,160 units ($1.89 x 2,160 = $4,082.40) -- ordering one additional unit reduced the bill by
 * $645.81. No reasonable business intends a bigger order to cost less in total, so this is a
 * genuine calculation bug, not a commercial policy choice (see
 * docs/ROUND-5-MASTER-EXECUTION.md's Phase 3 section for the full writeup and the owner-facing
 * recommendation this still deserves: the underlying wholesale tier gap between a single case and
 * a 60-case pallet is wide enough that a real intermediate volume tier would likely serve
 * customers better than this floor).
 *
 * Fixed with a monotonic floor computed as a single TOTAL (never decomposed into a per-unit price
 * and reconstructed via `price x bundles`, which reintroduces the exact bug this fixes: rounding
 * any per-unit price to the cent and multiplying it back out by a large, varying `bundles` can
 * itself swing by tens of dollars and silently reopen the paradox between adjacent quantities --
 * verified empirically while building this fix, not merely reasoned about). The total for
 * `bundles` must never be less than the total the previous (smaller-quantity, higher-rate) tier
 * would have charged for one unit short of this tier's own threshold -- i.e. price stays
 * continuous across the boundary. Below that floor quantity (here, 2,160-2,501 units), the
 * customer is charged a flat $4,728.21 -- never less than a smaller order, never a fabricated new
 * number. Checked against every earlier tier, not just the immediately preceding one, so a
 * three-or-more-tier ladder stays monotonic end to end.
 *
 * Every call site that needs a real charged or displayed TOTAL (checkout's priceCartItem.ts,
 * BundleConfigurator's on-page total) must call this, not `bundleUnitPrice(...) * bundles` --
 * see priceCartItem.ts's own comment on the one residual display-only gap this doesn't cover
 * (the cart's own stored CartItemPriceTier snapshot), which the final charge is never derived
 * from regardless (this codebase already never trusts client-submitted pricing as authoritative). */
export function bundleTotalPrice(entry: SupplierBundlePricing, bundles: number): number | null {
  const sorted = [...entry.tiers].sort((a, b) => a.bundleCount - b.bundleCount);
  let applicableIndex = -1;
  for (let i = 0; i < sorted.length; i++) {
    if (bundles >= sorted[i].bundleCount) applicableIndex = i;
    else break;
  }
  if (applicableIndex === -1) return null;

  const applicable = sorted[applicableIndex];
  let total = (applicable.totalCad / applicable.bundleCount) * bundles;

  for (let j = 0; j < applicableIndex; j++) {
    const priorRate = sorted[j].totalCad / sorted[j].bundleCount;
    const boundaryBundles = sorted[j + 1].bundleCount - 1;
    const floor = priorRate * boundaryBundles;
    if (floor > total) total = floor;
  }

  return round2(total);
}

/** The same ladder in the cart's tier shape (minQty/maxQty/pricePerUnit per bundle). */
export function bundleCartTiers(entry: SupplierBundlePricing) {
  return entry.tiers.map((t, i) => ({
    minQty: t.bundleCount,
    maxQty: i + 1 < entry.tiers.length ? entry.tiers[i + 1].bundleCount - 1 : null,
    pricePerUnit: round2(t.totalCad / t.bundleCount),
  }));
}

/** What one price buys, for labels like "From $77.22 / case of 36". */
export function bundleUnitLabel(entry: Pick<SupplierBundlePricing, "sellUnit" | "itemsPerBundle">): string {
  if (entry.sellUnit === "unit") return "unit";
  return `${entry.sellUnit} of ${entry.itemsPerBundle}`;
}

/** The entry a listing/title surface should treat as "the" bundle entry when no specific option has
 *  been chosen yet — the same default (first option value, or the universal entry) `catalogueDisplayPrice()`
 *  already uses, so a card's price and its unit label/title always describe the same entry. */
function defaultBundleEntryFor(product: CatalogueProduct): SupplierBundlePricing | null {
  const option = bundleOption(product)?.values[0] ?? null;
  return bundleEntryFor(product, option);
}

/** Label for a product's "From" price on shop/listing tiles.
 *
 * BUG found and fixed (Round 4B Phase 1, owner-verified on the live Preview): this previously read
 * the RAW, un-converted bundlePricing entry directly, so a product whose price had already been
 * converted to individual-retail pricing (e.g. "$2.19") still showed its old wholesale unit label
 * ("case of 36") right next to that per-item price — a misleading "$2.19 / case of 36". Fixed by
 * reading the SAME retail-converted entry retailBundleEntryFor() already prices the product page
 * and checkout from (via defaultBundleEntryFor's default-option convention), so the price and the
 * label describing it can never disagree again. Still returns the genuine wholesale label for a
 * product explicitly opted out via `bundleSoldAsWholeBundleOnly` (a real non-divisible pack). */
export function priceUnitLabel(product: CatalogueProduct): string {
  const raw = defaultBundleEntryFor(product);
  if (!raw) return "unit";
  const entry = product.bundleSoldAsWholeBundleOnly ? raw : convertBundleEntryToIndividualUnits(raw);
  return bundleUnitLabel(entry);
}

/** The exact trailing wholesale-packaging suffix catalogue `name` fields bake in (e.g.
 *  " — Case of 36", " — Pack of 5") for a given raw bundle entry — constructed from that entry's
 *  own real sellUnit/itemsPerBundle, never a loose pattern, so it only ever matches a suffix that
 *  genuinely corresponds to this product's real wholesale packaging data. */
function wholesaleNameSuffix(entry: Pick<SupplierBundlePricing, "sellUnit" | "itemsPerBundle">): string | null {
  if (entry.sellUnit === "unit") return null;
  const word = entry.sellUnit.charAt(0).toUpperCase() + entry.sellUnit.slice(1);
  return ` — ${word} of ${entry.itemsPerBundle}`;
}

/** The customer-facing retail product name — strips a trailing wholesale-packaging suffix
 *  ("— Case of 36", "— Pack of 5") from `product.name` whenever this product has genuinely been
 *  converted to individual-retail pricing (i.e. the same condition `retailBundleEntryFor()` uses),
 *  so a title never advertises "Case of 36" next to an already-individual price.
 *
 * Deliberately NOT a blind regex over arbitrary text: the suffix removed is constructed from this
 * exact product's own real bundlePricing entry (sellUnit + itemsPerBundle), and only an EXACT
 * trailing match is stripped — a product's own catalogue data is the only source of truth for what
 * counts as "its" wholesale suffix. A product that opts out via `bundleSoldAsWholeBundleOnly` (a
 * genuine non-divisible set/kit, where "1 unit" wouldn't mean anything specific) keeps its real
 * packaging wording untouched, exactly as the directive requires. Products with no bundlePricing
 * at all (the overwhelming majority of the catalogue) pass through completely unchanged. */
export function retailProductName(product: CatalogueProduct): string {
  if (product.bundleSoldAsWholeBundleOnly) return product.name;
  const raw = defaultBundleEntryFor(product);
  if (!raw) return product.name;
  const suffix = wholesaleNameSuffix(raw);
  if (!suffix || !product.name.endsWith(suffix)) return product.name;
  return product.name.slice(0, -suffix.length);
}
