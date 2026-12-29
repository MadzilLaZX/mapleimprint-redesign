"use client";

import { formatUnitPrice } from "@/lib/pricing/formatUnitPrice";
import { ProductImage } from "@/components/ui/ProductImage";
import type { SearchResult } from "@/lib/search/searchCatalogue";

/** Compact horizontal row for the live-suggestions dropdown -- distinct from ProductCard (which
 *  is a full vertical grid tile meant for the /search results page and /shop) since a dropdown
 *  needs a dense, scannable list, not a grid of photo cards. */
export function SearchSuggestionRow({
  product,
  active,
  id,
  onSelect,
}: {
  product: SearchResult;
  active: boolean;
  id: string;
  onSelect: () => void;
}) {
  return (
    <li
      id={id}
      role="option"
      aria-selected={active}
      className={`flex items-center gap-3 rounded-xl px-3 py-2 ${active ? "bg-sand" : "hover:bg-sand/60"}`}
    >
      <a href={product.href} onClick={(e) => { e.preventDefault(); onSelect(); }} className="flex w-full items-center gap-3">
        <span className="relative size-11 shrink-0 overflow-hidden rounded-lg bg-canvas">
          <ProductImage src={product.image} alt="" sizes="44px" showLabel={false} iconClassName="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-ink-900">{product.name}</span>
          <span className="block truncate text-xs text-muted">{product.categoryName}</span>
        </span>
        <span className="shrink-0 text-xs font-semibold text-ink-900">
          {product.startingPrice !== null
            ? formatUnitPrice(product.startingPrice)
            : product.priceStatus === "quote_required"
              ? "Quote"
              : "--"}
        </span>
      </a>
    </li>
  );
}
