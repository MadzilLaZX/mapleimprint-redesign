// Round 4 Phase 7: converts wholesale case/pack SupplierBundlePricing (bundles.ts) into
// individually-purchasable retail pricing, so a customer can buy 1 mug instead of a whole case.
//
// This is a PURE DERIVATION, never a data mutation: several house-product catalogue files (e.g.
// jotoImportedCatalog.ts) are auto-regenerated from supplier manifests and would silently revert
// any price baked directly into their bundlePricing arrays on the next re-import. Converting at
// read time, from the untouched case/pack data, is the only approach that survives that.
//
// Rounding rule (the directive's own worked examples, verified against real catalogue data in
// docs/round4-progress.md): given a tier's dollar total and its real item count, compute the
// exact unrounded per-item price, then round UP to the smallest price whose final cent digit is
// 9. An amount already ending in 9 is left unchanged; anything above it rounds up to the next
// one. This is a different, more specific rule than the existing "round up to .99" convention
// used elsewhere in the pricing engine (catalogue-engine's roundUpTo99) — do not conflate them.
import type { SupplierBundlePricing, SupplierBundleTier } from "@/lib/products";

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/** Smallest integer cents value of the form 10k+9 (9, 19, 29, ...) such that one item at that
 *  price, `itemCount` times, covers `totalMicroDollars` (dollars * 1,000,000 — enough precision
 *  to tell a genuine exact-cent total apart from one a fraction of a cent above it, e.g. $4.29
 *  exactly vs. $4.291). Pure integer arithmetic throughout — the division used to seed the
 *  search is only ever a starting guess, never the final comparison — so this carries no
 *  floating-point rounding risk even though it's money. */
export function roundUpToX9Cents(totalMicroDollars: number, itemCount: number): number {
  if (!Number.isFinite(totalMicroDollars) || totalMicroDollars <= 0) {
    throw new Error(`roundUpToX9Cents: totalMicroDollars must be a positive finite number, got ${totalMicroDollars}`);
  }
  if (!Number.isInteger(itemCount) || itemCount <= 0) {
    throw new Error(`roundUpToX9Cents: itemCount must be a positive integer, got ${itemCount}`);
  }
  const k = Math.max(0, Math.floor(totalMicroDollars / itemCount / 100_000) - 1);
  let cents = 10 * k + 9;
  while (cents * 10_000 * itemCount < totalMicroDollars) cents += 10;
  return cents;
}

/** The individual-retail rounding rule applied to a dollar total divided across `itemCount`
 *  items — e.g. individualPriceCadFromTotal(77.22, 36) === 2.19. */
export function individualPriceCadFromTotal(totalCad: number, itemCount: number): number {
  const totalMicroDollars = Math.round(totalCad * 1_000_000);
  return roundUpToX9Cents(totalMicroDollars, itemCount) / 100;
}

/** Derives a sellUnit:"unit" version of a case/pack bundle entry. Each existing tier's real item
 *  count (bundleCount * itemsPerBundle) becomes that tier's new quantity threshold, EXCEPT the
 *  first tier, whose threshold drops to 1 item — the entire point of individual retail is that
 *  the lowest price tier no longer requires buying a full case/pack to unlock. Later tiers keep
 *  their real item-count thresholds unchanged, since those represent genuine supplier-confirmed
 *  volume breaks, not case-packaging artifacts. (Verified this matches the directive's own
 *  worked tumbler example — converting its 1/2/5/15-pack-of-5 ladder produces exactly the
 *  "1-9 / 10-24 / 25-74 / 75+ items" tiers it names.) An entry already sold as "unit" is returned
 *  unchanged. Never re-derives cost or margin — only re-expresses the existing case/pack total
 *  price per real item, then rounds per the rule above. */
export function convertBundleEntryToIndividualUnits(entry: SupplierBundlePricing): SupplierBundlePricing {
  if (entry.sellUnit === "unit") return entry;
  const tiers: SupplierBundleTier[] = entry.tiers.map((tier, i) => {
    const realItemCount = tier.bundleCount * entry.itemsPerBundle;
    const perItemCad = individualPriceCadFromTotal(tier.totalCad, realItemCount);
    const threshold = i === 0 ? 1 : realItemCount;
    return {
      bundleCount: threshold,
      totalItems: threshold,
      perItemCad,
      totalCad: round2(perItemCad * threshold),
    };
  });
  return {
    sellUnit: "unit",
    itemsPerBundle: 1,
    appliesTo: entry.appliesTo,
    tiers,
    // regularPriceCad was the supplier's struck-through price for one whole case/pack — not a
    // meaningful figure once re-expressed per individual item, so it's dropped, not guessed at.
  };
}

/** Convenience for a product's full bundlePricing array (one entry per option value). */
export function individualRetailPricing(entries: SupplierBundlePricing[]): SupplierBundlePricing[] {
  return entries.map(convertBundleEntryToIndividualUnits);
}
