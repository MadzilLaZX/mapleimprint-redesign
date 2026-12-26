"use client";

import { useEffect, useState } from "react";
import { ViewTransition } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useHydrationSafeReducedMotion } from "@/lib/useHydrationSafeReducedMotion";
import { cn } from "@/lib/cn";
import { ProductImage } from "@/components/ui/ProductImage";
import type { CatalogueProduct } from "@/lib/products";

export function ProductGallery({
  product,
  selectedColour,
}: {
  product: CatalogueProduct;
  selectedColour: string;
}) {
  const reduce = useHydrationSafeReducedMotion();
  // House products (banners/cards/flyers) have no colour concept at all — colours: [], so
  // defaultColourFor() returns "" — which is different from "this colour has no photo" and
  // shouldn't trigger the "showing another colourway" disclosure below.
  const hasColour = selectedColour !== "";
  const imagesForColour = hasColour ? product.images.filter((img) => img.colourName === selectedColour) : product.images;
  // ~1.2% of colour/product pairs have no matching supplier photo — fall back to the product's
  // default images rather than showing nothing, but say so, rather than silently showing what
  // looks like (but isn't) the selected colour.
  const gallery = imagesForColour.length > 0 ? imagesForColour : product.images;
  const usingFallback = hasColour && imagesForColour.length === 0 && product.images.length > 0;

  // Reset to the first image when the colour changes: keyed by selectedColour at the call site
  // (see ProductDetail.tsx) so this component remounts on colour change, which is what actually
  // resets `index` here — not a useState-in-effect sync.
  const [index, setIndex] = useState(0);

  // Warm the browser cache for every colour's primary photo shortly after the page settles, so
  // switching colours feels instant. Capped and low-priority — this is a handful of already-
  // compressed CDN thumbnails, not hundreds of full-size images.
  useEffect(() => {
    const primaryByColour = new Map<string, string>();
    for (const img of product.images) {
      if (img.colourName && !primaryByColour.has(img.colourName)) primaryByColour.set(img.colourName, img.url);
    }
    const urls = [...primaryByColour.values()].slice(0, 10);
    const timer = setTimeout(() => {
      for (const url of urls) {
        const preload = new window.Image();
        preload.src = url;
      }
    }, 800);
    return () => clearTimeout(timer);
  }, [product.images]);

  const current = gallery[index] ?? gallery[0];
  // Same id shape as ShopProduct.id (categorySlug-subcategorySlug-slug) — see shopProducts.ts —
  // so this frame shares its identity with the homepage Shop Preview card and the /shop grid card
  // for the exact same product, letting the browser morph the photo in on arrival from either.
  const vtName = `product-${product.categorySlug}-${product.subcategorySlug}-${product.slug}`;

  return (
    <div>
      <ViewTransition name={vtName}>
        <div className="relative aspect-[4/5] w-full overflow-hidden rounded-[28px] bg-white">
          {current ? (
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={current.url}
                initial={reduce ? undefined : { opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={reduce ? undefined : { opacity: 0 }}
                transition={{ duration: reduce ? 0 : 0.2, ease: "easeOut" }}
                className="absolute inset-0"
              >
                <ProductImage
                  src={current.url}
                  alt={hasColour ? `${product.name} in ${selectedColour}` : product.name}
                  sizes="(min-width: 1024px) 50vw, 100vw"
                  priority
                  className="object-cover"
                />
              </motion.div>
            </AnimatePresence>
          ) : (
            // Round 4B Phase 3: was a bespoke "No image yet" text block -- the one place on the
            // site NOT using the shared ProductImage fallback (icon + "Image coming soon" +
            // real brand subtitle), which every other product surface already shows consistently.
            <ProductImage
              src={null}
              alt={product.name}
              sizes="(min-width: 1024px) 50vw, 100vw"
              iconClassName="size-10"
              fallbackSubtitle={product.brandName}
            />
          )}
        </div>
      </ViewTransition>

      {usingFallback && (
        <p className="mt-2 text-xs text-muted">
          Photo not available in {selectedColour} yet — showing another colourway for reference.
        </p>
      )}

      {gallery.length > 1 && (
        <div className="mt-4 grid grid-cols-4 gap-3 sm:grid-cols-6">
          {gallery.map((img, i) => (
            <button
              key={`${img.url}-${i}`}
              type="button"
              onClick={() => setIndex(i)}
              aria-label={`Show image ${i + 1} of ${product.name}${img.colourName ? ` in ${img.colourName}` : ""}`}
              aria-current={i === index}
              className={cn(
                "relative aspect-square overflow-hidden rounded-lg bg-white ring-2 transition-colors",
                i === index ? "ring-ink-950" : "ring-transparent hover:ring-sand",
              )}
            >
              {/* Only the first thumbnail is likely visible without the gallery already being in
                  view -- priority={i < 4} was eager-loading up to four of these unconditionally. */}
              <ProductImage src={img.url} alt="" sizes="120px" priority={i === 0} className="object-cover" iconClassName="size-4" showLabel={false} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
