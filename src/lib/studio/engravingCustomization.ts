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
  requiresQuote: true;
}

export function isEngravingProduct(product: EngravingProductLike): boolean {
  return product.categorySlug === "personalized-engraving";
}

/** Round 5B Section 05: the 18 real, LIVE engraving/sublimation gift products (slug prefix
 *  `engraving-`, same convention BundleConfigurator.tsx's own `isLaserEngravingGift()` already
 *  uses -- duplicated here, not imported, since that function lives in a client component and
 *  this needs to be callable from DesignProjectRecord-shaped data that has no CatalogueProduct at
 *  all) reuse the generic "accessory" family's `front`/`back` DesignSideType -- a REAL, confirmed
 *  12x16in print area for genuine apparel, but an arbitrary placeholder box for a passport holder
 *  or a cutting board, which has no verified physical engraving-zone dimension on file at all.
 *  Any UI that presents a specific physical-scale claim derived from that box (a PPI/resolution
 *  warning, a bleed measurement) would be presenting a fabricated production spec for these 18
 *  products specifically -- this flag lets such UI fall back to an honest "design-only, staff
 *  will confirm placement" message instead, without touching the box's real, correct meaning for
 *  every other product that actually uses it. */
export function isUnverifiedEngravingDimensionProduct(productSlug: string): boolean {
  return productSlug.startsWith("engraving-");
}

export function engravingConfigFor(product: EngravingProductLike): EngravingCustomizationConfig | null {
  if (!isEngravingProduct(product)) return null;
  // Round 5C Final Completion Directive: the owner's own original requirements (docs/
  // ROUND-5C-REQUIREMENTS.md, "personalized engraving quotation") explicitly expect engraving to
  // route through Request a Quote, same family as drinkware/canvas -- not straight to cart. This
  // was flipped from false, where it had never actually been wired into StudioClient's own
  // requiresQuote resolution at all (confirmed via a real CI trace: clicking Approve on a real
  // engraving product just added it to the cart and never navigated anywhere).
  return { locations: ["engraving-face"], requiresQuote: true };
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
