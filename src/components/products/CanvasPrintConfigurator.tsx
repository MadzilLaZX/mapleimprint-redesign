"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { SpinnerGap } from "@phosphor-icons/react/dist/ssr";
import { getOrCreateClientSessionToken } from "@/lib/studio/session";
import { OptionCardGrid, type OptionCardGridItem } from "@/components/products/OptionCardGrid";
import { QUOTE_PREFILL_KEY, QUOTE_CART_LINES_KEY, type QuoteCartHandoff } from "@/components/cart/CartProvider";
import type { CatalogueProduct } from "@/lib/products";
import { friendlyErrorMessage } from "@/lib/friendlyErrorMessage";
import { CustomizeFailurePanel } from "@/components/studio/CustomizeFailurePanel";

/** "8"x8"" / "16"x20"" -> {widthIn, heightIn} -- parses the real VistaPrint-researched size
 *  strings in wallArtsCatalog.ts's quoteOnlyInfo.sizes, never a separately hand-entered number. */
function parseSizeIn(size: string): { widthIn: number; heightIn: number } {
  const match = size.match(/(\d+(?:\.\d+)?)"?\s*x\s*(\d+(?:\.\d+)?)"?/i);
  if (!match) return { widthIn: 16, heightIn: 20 };
  return { widthIn: Number(match[1]), heightIn: Number(match[2]) };
}

/** No automated price exists for any canvas-print configuration -- unlike DrinkwareConfigurator
 *  (which calls a real quoteDrinkware()), this never computes or shows a dollar figure anywhere.
 *  Still gets a real Studio editor: size/depth/frame picked here, then the photo itself placed and
 *  checked for print-quality resolution in Maple Studio, same as every other customizable
 *  product -- just exiting through Request a Quote instead of checkout (canvasPrintCustomization.ts). */
export function CanvasPrintConfigurator({ product }: { product: CatalogueProduct }) {
  const router = useRouter();
  const sizes = product.quoteOnlyInfo?.sizes ?? [];
  const depths = product.canvasPrintOptions?.depths ?? [];
  const frames = product.canvasPrintOptions?.frames ?? [];

  const [sizeLabel, setSizeLabel] = useState<string>(sizes[0] ?? "16\"x20\"");
  const [orientation, setOrientation] = useState<"portrait" | "landscape">("portrait");
  const [depth, setDepth] = useState<string>(depths[0] ?? "");
  const [frame, setFrame] = useState<string>(frames[0] ?? "");
  const [quantity, setQuantity] = useState(1);
  const [startingStudio, setStartingStudio] = useState(false);
  const [studioError, setStudioError] = useState<string | null>(null);

  const { widthIn, heightIn, isSquare } = useMemo(() => {
    const parsed = parseSizeIn(sizeLabel);
    const square = parsed.widthIn === parsed.heightIn;
    const [w, h] =
      square || orientation === "portrait"
        ? [Math.min(parsed.widthIn, parsed.heightIn), Math.max(parsed.widthIn, parsed.heightIn)]
        : [Math.max(parsed.widthIn, parsed.heightIn), Math.min(parsed.widthIn, parsed.heightIn)];
    return { widthIn: w, heightIn: h, isSquare: square };
  }, [sizeLabel, orientation]);

  const sizeOptions: OptionCardGridItem[] = sizes.map((s) => ({ value: s, label: s }));
  const depthOptions: OptionCardGridItem[] = depths.map((d) => ({ value: d, label: d }));
  const frameOptions: OptionCardGridItem[] = frames.map((f) => ({ value: f, label: f }));

  const configLabel = [
    `${widthIn}"x${heightIn}"${isSquare ? "" : ` ${orientation === "portrait" ? "Portrait" : "Landscape"}`}`,
    depth,
    frame,
  ]
    .filter(Boolean)
    .join(" · ");

  async function handleDesign() {
    if (startingStudio) return;
    setStartingStudio(true);
    setStudioError(null);
    try {
      getOrCreateClientSessionToken();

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
          colourName: configLabel,
          sizeBreakdown: [{ size: configLabel, qty: quantity }],
          totalQuantity: quantity,
          // No automated price exists for this product -- never a fabricated snapshot. Every
          // price display in Studio already reads pricingSnapshot as nullable and hides itself
          // when it's null (see types.ts's CreateDesignProjectInput.pricingSnapshot comment).
          pricingSnapshot: null,
          mockupImages: {},
          sides: [{ type: "canvas-face", widthIn, heightIn }],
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

  function handleSkipToQuote() {
    window.sessionStorage.setItem(QUOTE_PREFILL_KEY, `${product.name} (${configLabel}) — ${quantity} unit(s)`);
    const line: QuoteCartHandoff = {
      cartItemId: `canvas-quote-${product.slug}-${crypto.randomUUID()}`,
      name: product.name,
      quantity,
      categorySlug: product.categorySlug,
      subcategorySlug: product.subcategorySlug,
      productSlug: product.slug,
      colourName: configLabel,
    };
    window.sessionStorage.setItem(QUOTE_CART_LINES_KEY, JSON.stringify([line]));
    router.push("/contact?type=quote");
  }

  return (
    <div>
      {sizeOptions.length > 0 && (
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-900/70">Size</p>
          <div className="mt-2">
            <OptionCardGrid options={sizeOptions} selected={sizeLabel} onSelect={setSizeLabel} />
          </div>
        </div>
      )}

      {!isSquare && (
        <div className="mt-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-900/70">Orientation</p>
          <div className="mt-2 flex gap-2">
            {(["portrait", "landscape"] as const).map((o) => (
              <button
                key={o}
                type="button"
                onClick={() => setOrientation(o)}
                aria-pressed={orientation === o}
                className={`flex-1 rounded-xl border px-4 py-2.5 text-sm font-medium capitalize transition-colors ${
                  orientation === o ? "border-orange bg-orange/10 text-ink-950" : "border-sand bg-white text-ink-900"
                }`}
              >
                {o}
              </button>
            ))}
          </div>
        </div>
      )}

      {depthOptions.length > 0 && (
        <div className="mt-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-900/70">Canvas depth</p>
          <div className="mt-2">
            <OptionCardGrid options={depthOptions} selected={depth} onSelect={setDepth} />
          </div>
        </div>
      )}

      {frameOptions.length > 0 && (
        <div className="mt-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-900/70">Frame</p>
          <div className="mt-2">
            <OptionCardGrid options={frameOptions} selected={frame} onSelect={setFrame} />
          </div>
        </div>
      )}

      <div className="mt-4">
        <label htmlFor="canvas-qty" className="text-xs font-semibold uppercase tracking-wide text-ink-900/70">
          Quantity
        </label>
        <input
          id="canvas-qty"
          type="number"
          min={1}
          step={1}
          value={quantity}
          onChange={(e) => setQuantity(Math.max(1, Math.round(Number(e.target.value) || 1)))}
          className="mt-2 w-full rounded-xl border border-sand bg-white px-4 py-3 text-sm text-ink-900 focus:border-orange focus:outline-none focus:ring-2 focus:ring-orange/20"
        />
      </div>

      <div className="mt-6 rounded-2xl bg-white p-4">
        <p className="text-sm text-ink-900/80">
          Position your photo in Maple Studio, then we&apos;ll confirm the best options for your image and
          send a firm quote within one business day. Every canvas print is custom-quoted to your exact
          size, depth and frame — never an automated estimate.
        </p>
      </div>

      {studioError && (
        <CustomizeFailurePanel message={studioError} onRetry={handleDesign} quoteSummary={`${product.name} (${configLabel})`} />
      )}

      <button
        type="button"
        onClick={handleDesign}
        disabled={startingStudio}
        className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-maple-gradient px-6 py-3.5 text-sm font-semibold text-ink-950 transition-opacity disabled:cursor-not-allowed disabled:opacity-40"
      >
        {startingStudio ? <SpinnerGap className="size-4 animate-spin" weight="bold" /> : "Position Your Photo →"}
      </button>
      <p className="mt-2 text-center text-xs text-muted">Upload and position your photo in Maple Studio.</p>

      <button
        type="button"
        onClick={handleSkipToQuote}
        className="mt-4 w-full text-center text-sm font-semibold text-ink-900 underline-offset-4 hover:underline"
      >
        Skip the editor — just request a quote
      </button>
    </div>
  );
}
