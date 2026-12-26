/** Mirrors drinkwareCustomization.ts's drinkwareConfigFor() — the one place StudioClient and the
 *  product-page configurator both read "is this a canvas print, and does it route to Request a
 *  Quote" from. Keyed on categorySlug/subcategorySlug, not houseProductKind: StudioClient only
 *  has a DesignProjectRecord (no houseProductKind field at all, same reason drinkwareConfigFor
 *  doesn't key on it either), not the full CatalogueProduct. requiresQuote is always true: no
 *  production cost has been confirmed for ANY canvas-print configuration (not even a blank/
 *  starting price — see wallArtsCatalog.ts), unlike drinkware, which at least has a real
 *  blank-unit price. */
export interface CanvasPrintCustomizationConfig {
  locations: ["canvas-face"];
  requiresQuote: true;
}

export interface CanvasPrintProductLike {
  categorySlug: string;
  subcategorySlug: string;
}

export function isCanvasPrint(product: CanvasPrintProductLike): boolean {
  return product.categorySlug === "wall-arts" && product.subcategorySlug === "canvas-prints";
}

export function canvasPrintConfigFor(product: CanvasPrintProductLike): CanvasPrintCustomizationConfig | null {
  if (!isCanvasPrint(product)) return null;
  return { locations: ["canvas-face"], requiresQuote: true };
}
