"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { SpinnerGap } from "@phosphor-icons/react/dist/ssr";
import { QUOTE_PREFILL_KEY, QUOTE_CART_LINES_KEY, type QuoteCartHandoff } from "@/components/cart/CartProvider";
import type { CatalogueProduct } from "@/lib/products";
import { getOrCreateClientSessionToken } from "@/lib/studio/session";
import { decorationProfileFor } from "@/lib/studio/productDecorationProfile";
import { friendlyErrorMessage } from "@/lib/friendlyErrorMessage";
import { CustomizeFailurePanel } from "@/components/studio/CustomizeFailurePanel";

/** For real VistaPrint product types whose live per-configuration pricing sits behind a JS
 *  configurator this build couldn't reliably sample (yard signs, rigid/foam signs, window clings,
 *  packaging boxes, tissue paper, tape, roll labels) — rather than invent a price, these ship as
 *  real, browsable products with real sourced size/material info and a direct "Get a quote" path,
 *  same mechanism ApparelCustomizer.handleRequestQuote already uses for unpriced apparel.
 *
 *  Round 5C Phase 4: the 2 live quote-only products (product-labels-sheets, photo-panels) both
 *  already resolve to a real, working Studio family (sticker / accessory respectively, via
 *  decorationProfileFor) -- "No Studio design exists for this path" is no longer true for either
 *  of them, so handleDesign offers a real design-to-quote entry alongside the plain quote request. */
export function QuoteOnlyConfigurator({
  product,
  sizes,
  materials,
}: {
  product: CatalogueProduct;
  sizes?: string[];
  materials?: string[];
}) {
  const router = useRouter();
  const [startingStudio, setStartingStudio] = useState(false);
  const [studioError, setStudioError] = useState<string | null>(null);

  function handleRequestQuote() {
    window.sessionStorage.setItem(QUOTE_PREFILL_KEY, product.name);
    // Worth a real structured line so staff get queryable product/colour data instead of parsing
    // it back out of free text, same reasoning as the mixed-cart fix in CartView.
    const line: QuoteCartHandoff = {
      cartItemId: `quote-only-${product.slug}-${crypto.randomUUID()}`,
      name: product.name,
      quantity: 1,
      categorySlug: product.categorySlug,
      subcategorySlug: product.subcategorySlug,
      productSlug: product.slug,
    };
    window.sessionStorage.setItem(QUOTE_CART_LINES_KEY, JSON.stringify([line]));
    router.push("/contact?type=quote");
  }

  async function handleDesign() {
    if (startingStudio) return;
    setStartingStudio(true);
    setStudioError(null);
    try {
      getOrCreateClientSessionToken();
      const profile = decorationProfileFor(product.categorySlug, product.subcategorySlug, false, product.slug);
      const primary = profile.locations[0];

      const res = await fetch("/api/studio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          productSlug: product.slug,
          categorySlug: product.categorySlug,
          subcategorySlug: product.subcategorySlug,
          productName: product.name,
          brandName: product.brandName,
          colourName: materials?.[0] ?? "Standard",
          sizeBreakdown: [{ size: sizes?.[0] ?? "Standard", qty: 1 }],
          totalQuantity: 1,
          // No automated price exists for this product -- null is what makes StudioClient's
          // requiresQuote true and routes the approved design to Request a Quote.
          pricingSnapshot: null,
          mockupImages: {},
          sides: [{ type: primary.id }],
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Couldn't start your design.");
      router.push(`/studio/${data.id}`);
    } catch (err) {
      setStudioError(friendlyErrorMessage(err, "Couldn't start your design. Please try again."));
      setStartingStudio(false);
    }
  }

  return (
    <div>
      {sizes && sizes.length > 0 && (
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-900/70">Available sizes</p>
          <p className="mt-2 text-sm text-ink-900/80">{sizes.join(", ")}</p>
        </div>
      )}
      {materials && materials.length > 0 && (
        <div className="mt-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-900/70">Materials &amp; finishes</p>
          <p className="mt-2 text-sm text-ink-900/80">{materials.join(", ")}</p>
        </div>
      )}
      <div className="mt-6 rounded-2xl bg-white p-4">
        <p className="text-sm text-ink-900/80">
          This product&apos;s price depends on your exact size, material and quantity — design your
          artwork here or just tell us what you need, and we&apos;ll send a firm quote within one
          business day.
        </p>
      </div>

      {studioError && (
        <CustomizeFailurePanel message={studioError} onRetry={handleDesign} quoteSummary={product.name} />
      )}

      <button
        type="button"
        onClick={handleDesign}
        disabled={startingStudio}
        className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-maple-gradient px-6 py-3.5 text-sm font-semibold text-ink-950 transition-opacity disabled:cursor-not-allowed disabled:opacity-40"
      >
        {startingStudio ? <SpinnerGap className="size-4 animate-spin" weight="bold" /> : `Design Your ${product.name} →`}
      </button>
      <p className="mt-2 text-center text-xs text-muted">Add your logo, text or artwork in Maple Studio.</p>

      <button
        type="button"
        onClick={handleRequestQuote}
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-full border border-ink-950/20 px-6 py-3 text-sm font-semibold text-ink-900 transition-colors hover:bg-canvas"
      >
        Skip the editor — request a quote
      </button>
    </div>
  );
}
