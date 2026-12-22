"use client";

import { ViewTransition } from "react";
import Link from "next/link";
import { ArrowRight } from "@phosphor-icons/react/dist/ssr";
import { formatUnitPrice } from "@/lib/pricing/formatUnitPrice";
import { ProductImage } from "@/components/ui/ProductImage";
import { isKnownUnreliableImageHost } from "@/lib/shopQuery";
import { CompactProductCard } from "@/components/shop/CompactProductCard";
import type { ShopProduct } from "@/lib/shopProducts";

export function ProductCard({ product }: { product: ShopProduct }) {
  // A confirmed-blocked-CDN image always renders ProductImage's fallback -- an empty image frame
  // pretending to be a photo slot. Added 2026-12-22: the shared CompactProductCard (no image area
  // at all, real colour/size info instead) for exactly this state -- the same component the
  // static category pages use, so the two surfaces can never visually drift apart. The moment this
  // product's image resolves to something reliable, this branch stops being taken automatically.
  if (isKnownUnreliableImageHost(product.image)) {
    return (
      <CompactProductCard
        href={product.href}
        eyebrow={product.brandName ?? product.categoryName}
        name={product.name}
        startingPrice={product.startingPrice}
        priceUnit={product.priceUnit}
        priceStatus={product.priceStatus}
        isBlankPurchasable={product.isBlankPurchasable}
        colours={product.colours}
        sizes={product.sizes}
      />
    );
  }

  return (
    <div className="group flex h-full flex-col overflow-hidden rounded-2xl bg-white">
      <Link href={product.href} className="relative block aspect-[4/5] w-full shrink-0 overflow-hidden bg-white">
        {/* Shares its identity with the homepage Shop Preview card (same product.id) and the
            product detail page's own gallery frame, so the browser morphs this photo between
            whichever two of those three happen to be the old/new page for a given navigation. */}
        <ViewTransition name={`product-${product.id}`}>
          <ProductImage
            src={product.image}
            alt={product.name}
            sizes="(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"
            className="object-contain p-4 transition-transform duration-700 ease-[var(--ease-premium)] group-hover:scale-105"
            fallbackSubtitle={product.brandName}
          />
        </ViewTransition>
      </Link>
      <div className="flex flex-1 flex-col p-4">
        <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">
          {product.categoryName}
        </p>
        <h3 className="mt-1 line-clamp-2 h-[3rem] font-display font-semibold text-ink-900">
          <Link href={product.href} className="hover:underline">
            {product.name}
          </Link>
        </h3>
        <p className="mt-1 text-sm font-semibold text-ink-900">
          {product.startingPrice !== null ? (
            <>
              {product.isBlankPurchasable ? "Blank from" : "From"} {formatUnitPrice(product.startingPrice)}
              <span className="font-normal text-muted"> / {product.priceUnit}</span>
            </>
          ) : product.priceStatus === "quote_required" ? (
            <span className="font-normal text-muted">Quote required</span>
          ) : (
            // price_pending: a genuine, currently-unresolved supplier-data gap (see
            // resolveProductPriceStatus()'s header, studio/pricing.ts) -- distinct from a deliberate
            // quote-required decision, so a customer/staff member doesn't request a quote for an
            // item with no cost on file at all. Expected to resolve on its own once a fresh supplier
            // sync picks up current pricing/stock, not a permanent state.
            <span className="font-normal text-muted">Price unavailable</span>
          )}
        </p>
        <Link
          href={product.href}
          className="group/cta mt-4 inline-flex items-center justify-center gap-2 rounded-full bg-ink-950 px-4 py-2.5 text-sm font-semibold text-white transition-colors duration-200 ease-[var(--ease-premium)] hover:bg-maple-gradient hover:text-ink-950 focus-visible:bg-maple-gradient focus-visible:text-ink-950"
        >
          View Item
          <ArrowRight
            className="size-3.5 transition-transform duration-200 ease-[var(--ease-premium)] group-hover/cta:translate-x-0.5"
            weight="bold"
          />
        </Link>
      </div>
    </div>
  );
}
