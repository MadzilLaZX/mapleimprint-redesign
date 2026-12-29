// Round 5C Phase 7: picks real, live catalogue URLs for the Lighthouse performance-baseline
// workflow to measure, instead of hardcoding a slug that could go stale (draft, unpublished, or
// renamed) and silently measure a 404 forever. Prints one URL path per line, in a fixed order:
// homepage, shop, a real category page, a real subcategory page, a real priced product page,
// search, cart, checkout.
import { PRODUCTS } from "../src/lib/products.ts";

function first(predicate) {
  return PRODUCTS.find(predicate);
}

const product = first((p) => p.startingPrice !== null && p.status !== "draft" && p.images.length > 0);
if (!product) {
  console.error("No real priced, published, photographed product found in the catalogue.");
  process.exit(1);
}

const urls = [
  "/",
  "/shop",
  `/products/${product.categorySlug}`,
  `/products/${product.categorySlug}/${product.subcategorySlug}`,
  `/products/${product.categorySlug}/${product.subcategorySlug}/${product.slug}`,
  `/search?q=${encodeURIComponent(product.name.split(" ")[0])}`,
  "/cart",
  "/checkout",
];

console.log(urls.join("\n"));
