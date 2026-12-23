import { SITE_URL } from "@/lib/constants";
import { catalogueDisplayPrice, resolveProductPriceStatus } from "@/lib/studio/pricing";
import type { CatalogueProduct } from "@/lib/products";

/** Product structured data for a product detail page. Reuses catalogueDisplayPrice() and
 *  resolveProductPriceStatus() -- the exact same functions the visible price on this page is
 *  built from (see CLAUDE.md's pricing rule) -- so this can never drift from what a customer
 *  actually sees. No `offers` block at all for a quote-required or price-pending product: there
 *  is no real fixed online price to declare, and schema.org doesn't require one. Never fabricates
 *  a sku/mpn -- this product record has no real supplier SKU exposed at this layer. */
export function buildProductJsonLd(product: CatalogueProduct, canonicalPath: string) {
  const price = catalogueDisplayPrice(product);
  const status = resolveProductPriceStatus(product);
  const url = `${SITE_URL}${canonicalPath}`;

  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: product.description || `${product.name} from Maple Imprint, custom decorated in Ottawa.`,
    url,
    // Capped at 10 -- a supplier-sourced product can have dozens of colour-variant photos
    // (ProductGallery already shows all of them); structured data only needs enough to represent
    // the product, not a full duplicate of the gallery.
    ...(product.images.length > 0 ? { image: product.images.slice(0, 10).map((i) => i.url) } : {}),
    brand: { "@type": "Brand", name: product.brandName },
    ...(product.colours.length > 0 ? { color: product.colours.join(", ") } : {}),
    ...(status === "priced" && price !== null
      ? {
          offers: {
            "@type": "Offer",
            url,
            priceCurrency: "CAD",
            price: price.toFixed(2),
            availability: "https://schema.org/InStock",
          },
        }
      : {}),
  };
}
