/** Mirrors drinkwareCustomization.ts / canvasPrintCustomization.ts's own *ConfigFor() helpers --
 *  the one place StudioClient and the product-page configurator both read "is this a
 *  personalized-engraving product, and what print location does it get" from. Keyed on
 *  categorySlug, not houseProductKind: StudioClient only has a DesignProjectRecord (no
 *  houseProductKind field at all -- see CanvasPrintProductLike's own comment for why), not the
 *  full CatalogueProduct.
 *
 *  NOTE on a real, pre-existing data inconsistency: 27 of the 28 draft engraving products use
 *  categorySlug "personalized-engraving" (see engravingCatalogDraft.ts), but one entry
 *  ("personalized-wooden-keychain") is filed under "gifts-promo"/"keychains" in the owner's own
 *  source data. This function only recognizes "personalized-engraving" -- that one outlier would
 *  fall through to a different family if ever un-drafted as-is. Not fixed here: reclassifying the
 *  owner's own category assignment would be guessing at intent, not a code bug. Flagged in
 *  docs/round4-progress.md as an owner-review item alongside the draft-publication decision
 *  itself. */
export interface EngravingProductLike {
  categorySlug: string;
}

export interface EngravingCustomizationConfig {
  locations: ["engraving-face"];
  requiresQuote: false;
}

export function isEngravingProduct(product: EngravingProductLike): boolean {
  return product.categorySlug === "personalized-engraving";
}

export function engravingConfigFor(product: EngravingProductLike): EngravingCustomizationConfig | null {
  if (!isEngravingProduct(product)) return null;
  return { locations: ["engraving-face"], requiresQuote: false };
}

/** The ONLY safe source of an engraving line's price: the catalogue's own, owner-set
 *  startingPrice ("Suggested sell CAD") times quantity. Deliberately takes no configurator input
 *  at all -- unlike stickers/posters/promo/etc, no engraving field (name, font, colour, shape...)
 *  changes the price; it's a flat per-item rate regardless of what's personalized. Mirrors
 *  priceCartItem.ts's "never trust client input" rule for every other house-product kind: the
 *  server-side recompute (priceCartItem.ts) must call this directly from underlyingProduct, never
 *  from anything the browser posted. */
export function calculateEngravingTotalCents(startingPrice: number, quantity: number): number {
  return Math.round(startingPrice * quantity * 100);
}
