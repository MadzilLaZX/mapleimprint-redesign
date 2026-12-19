/**
 * MAPLE IMPRINT | CHECKOUT UX, TAX AND SHIPPING IMPROVEMENTS -- Phase 4's "configurable preliminary
 * estimate" for eligible small parcels within Ottawa/Gatineau, while a real Chit Chats rate is
 * still unresolved (see chitChatsShippingProvider.ts's "to be confirmed" messaging elsewhere).
 *
 * NO RANGE IS CONFIGURED YET -- intentionally, same reasoning and same pattern as
 * packagingProfiles.ts's empty PACKAGING_PROFILES: this round found that Chit Chats has NEVER
 * returned a single real rate in this environment (PACKAGING_PROFILES/PRODUCT_PACKAGING_ASSIGNMENTS
 * are both still empty, so every real rate request is refused before the network call -- see that
 * file's header), which means there is no "available legitimate rate information" yet to validate
 * a $5-$15 (or any other) range against, as this round's own directive explicitly required before
 * publishing one. Publishing a specific number with nothing real behind it would be exactly the
 * fabricated shipping price this directive also explicitly forbids.
 *
 * HOW TO ACTIVATE, once real local rate history exists (e.g. after Chit Chats starts actually
 * quoting real Ottawa/Gatineau small-parcel orders -- see docs/chit-chats-production-readiness.md):
 * set LOCAL_DELIVERY_ESTIMATE to a real `{ minCents, maxCents }` derived from that data. Nothing
 * else needs to change -- isEligibleForLocalEstimate() and the checkout UI already read this
 * constant and will start showing the real range (with the existing disclaimer) the moment it's
 * set, exactly like a packaging profile taking effect the moment it's filled in.
 */
export interface LocalDeliveryEstimateRange {
  minCents: number;
  maxCents: number;
}

export const LOCAL_DELIVERY_ESTIMATE: LocalDeliveryEstimateRange | null = null;

export const LOCAL_DELIVERY_ESTIMATE_DISCLAIMER =
  "Delivery estimates may vary depending on your location, package dimensions, weight and order size. Your final shipping cost will be confirmed before payment.";

/** A real small-parcel candidate for the Ottawa/Gatineau provisional estimate -- deliberately
 *  conservative, matching this directive's own exclusion list. Never applied to anything this
 *  codebase can't already identify as large/bulky/heavy from data that exists today:
 *   - Large commercial / bulk apparel orders: a total quantity above BULK_QUANTITY_THRESHOLD.
 *   - Cases of drinkware / oversized signs / banners: any bundle-priced line (bundlePricing items
 *     are always sold by the case/pack -- see priceCartItem.ts's bundle branch) is excluded outright,
 *     the same reasoning this directive uses for "cases of drinkware."
 *   - Heavy/unusually sized shipments: a total estimated parcel weight above WEIGHT_THRESHOLD_LB,
 *     when a real weight is known; an UNKNOWN weight is never assumed small (fails closed, no
 *     estimate shown, same "never guess" posture as the rest of this checkout).
 *   - Only Ottawa or Gatineau, delivery only (never pickup, which has its own free/confirmed path).
 */
const BULK_QUANTITY_THRESHOLD = 25;
const WEIGHT_THRESHOLD_LB = 15;

export interface LocalEstimateCartLine {
  quantity: number;
  /** True for a supplier-bundle line (cases/packs of drinkware, etc. -- see priceCartItem.ts's
   *  bundle branch): these are excluded outright regardless of quantity or weight. */
  isBundle: boolean;
}

export function isEligibleForLocalEstimate(
  fulfillmentMethod: "delivery" | "pickup",
  city: string,
  province: string,
  lines: LocalEstimateCartLine[],
  totalWeightLb: number | null,
): boolean {
  if (fulfillmentMethod !== "delivery") return false;
  if (LOCAL_DELIVERY_ESTIMATE === null) return false;

  const normalizedCity = city.trim().toLowerCase();
  const isOttawaOrGatineau =
    (province === "ON" && normalizedCity === "ottawa") || (province === "QC" && normalizedCity === "gatineau");
  if (!isOttawaOrGatineau) return false;

  if (lines.some((l) => l.isBundle)) return false;

  const totalQuantity = lines.reduce((sum, l) => sum + l.quantity, 0);
  if (totalQuantity > BULK_QUANTITY_THRESHOLD) return false;

  // An unknown weight never qualifies as "small" -- fails closed rather than assuming.
  if (totalWeightLb === null || totalWeightLb > WEIGHT_THRESHOLD_LB) return false;

  return true;
}
