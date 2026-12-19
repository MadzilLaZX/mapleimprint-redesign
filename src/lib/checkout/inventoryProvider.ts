import type { CatalogueProduct } from "@/lib/products";

export interface InventoryCheckInput {
  product: CatalogueProduct;
  colourName: string | null;
  sizeBreakdown: { size: string; qty: number }[] | null;
  quantity: number;
}

export type InventoryCheckResult = { available: true } | { available: false; reason: string };

/** What this app can check server-side before charging a customer for a supplier-managed
 *  (colour/size variant) product. Implementations must never report `available: true` unless they
 *  positively confirmed it — a missing signal, a thrown error, or incomplete data must resolve to
 *  `available: false`, never a silent pass. Async by contract (not because today's one
 *  implementation does any I/O) so a future implementation backed by a live supplier/stock feed can
 *  be swapped in — same pattern as TaxProvider/ShippingProvider — without changing any caller. */
export interface InventoryProvider {
  checkAvailability(input: InventoryCheckInput): Promise<InventoryCheckResult>;
}

/**
 * THE ONLY REAL IMPLEMENTATION TODAY. Confirms two things, both derived from the static generated
 * catalogue (src/lib/generated/products.json), and nothing more:
 *
 *   1. The requested colour (if any) and every size in the requested sizeBreakdown are a REAL,
 *      catalogued combination for this product — i.e. this exact SKU was actually imported from a
 *      real S&S/SanMar supplier feed at some point, not a value a tampered/scripted request
 *      invented (bypassing the product page's own colour/size picker entirely).
 *   2. `quantity` and `sizeBreakdown` are internally consistent (the breakdown's quantities sum to
 *      `quantity`) — a cart line can't silently charge for more or fewer units than its own stated
 *      per-size breakdown.
 *
 * WHAT THIS DELIBERATELY DOES NOT CONFIRM, and must never be described as confirming:
 *   - Real-time stock count, or whether the supplier currently has ANY of this SKU in a warehouse.
 *     products.json carries no per-variant quantity field at all (confirmed by reading
 *     catalogue-engine's own export script) — only an existence list of (colour, size) pairs.
 *   - Freshness — the catalogue is a point-in-time export (per docs/supplier-pricing-recovery.md,
 *     several weeks old at last check); a pair that was orderable at export time could have sold
 *     out, been discontinued, or come back into stock since, and this provider has no way to know.
 *   - Reservation — confirming a combination exists does NOT reserve, hold, or guarantee stock for
 *     this customer between this check and payment completing. Neither supplier connector in this
 *     codebase exposes a reservation/hold API (see supplier-pricing-recovery.md's connector notes).
 *
 * House-made, bundle, and quote-only products (any product whose `variants` array is empty — every
 * houseProductKind entry in the real catalogue, confirmed by reading houseProducts/catalogue.ts)
 * have nothing supplier-variant-tracked to check here and are always reported available. Their own
 * correctness (e.g. bundle quantity tiers) is validated separately, before this provider is ever
 * consulted — this deliberately never applies supplier stock rules to a fulfillment model that was
 * never supplier-variant-tracked in the first place.
 */
export class CatalogueVariantInventoryProvider implements InventoryProvider {
  async checkAvailability({ product, colourName, sizeBreakdown, quantity }: InventoryCheckInput): Promise<InventoryCheckResult> {
    if (product.variants.length === 0) return { available: true };

    if (product.colours.length > 0 && !colourName) {
      return { available: false, reason: "Please choose a colour for this item before checking out." };
    }
    if (colourName && product.colours.length > 0 && !product.colours.includes(colourName)) {
      return { available: false, reason: `${colourName} isn't currently available for this product. Please choose another colour.` };
    }

    if (product.sizes.length > 0 && (!sizeBreakdown || sizeBreakdown.length === 0)) {
      return { available: false, reason: "Please choose a size for this item before checking out." };
    }

    if (sizeBreakdown && sizeBreakdown.length > 0) {
      const breakdownSum = sizeBreakdown.reduce((sum, entry) => sum + entry.qty, 0);
      if (breakdownSum !== quantity) {
        return { available: false, reason: "This item's quantity doesn't match its size breakdown. Please remove it and add it again." };
      }
      for (const entry of sizeBreakdown) {
        if (!Number.isInteger(entry.qty) || entry.qty < 1) {
          return { available: false, reason: "This item has an invalid quantity for one of its sizes. Please remove it and add it again." };
        }
        if (product.sizes.length > 0 && !product.sizes.includes(entry.size)) {
          return { available: false, reason: `${entry.size} isn't a real size for this product. Please choose another size.` };
        }
        if (colourName) {
          const pairExists = product.variants.some((v) => v.colourName === colourName && v.size === entry.size);
          if (!pairExists) {
            return { available: false, reason: `${entry.size} isn't currently available in ${colourName}. Please choose another size or colour.` };
          }
        }
      }
    }

    return { available: true };
  }
}

export const inventoryProvider: InventoryProvider = new CatalogueVariantInventoryProvider();
