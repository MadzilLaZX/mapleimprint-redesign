"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Minus, Plus, SpinnerGap } from "@phosphor-icons/react/dist/ssr";
import { cn } from "@/lib/cn";
import { QUOTE_PREFILL_KEY } from "@/components/cart/CartProvider";
import { formatUnitPrice } from "@/lib/pricing/formatUnitPrice";
import type { CatalogueProduct, ProductPriceTier } from "@/lib/products";
import { getOrCreateClientSessionToken } from "@/lib/studio/session";
import { decorationProfileFor, parsePrintSpecsSizeIn } from "@/lib/studio/productDecorationProfile";
import { heroImageFor } from "@/lib/productVariant";
import { friendlyErrorMessage } from "@/lib/friendlyErrorMessage";
import { CustomizeFailurePanel } from "@/components/studio/CustomizeFailurePanel";

const MONEY = new Intl.NumberFormat("en-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function money(n: number): string {
  return `$${MONEY.format(n)}`;
}

/** Unit price for a quantity is the tier it falls in — the same 1-D tier model the client's price
 *  list uses. Below the first tier's minQty there is no price (that's the minimum order). */
function tierFor(tiers: ProductPriceTier[], qty: number): ProductPriceTier | null {
  return tiers.find((t) => qty >= t.minQty && (t.maxQty === null || qty <= t.maxQty)) ?? null;
}

/** For the client's own price-listed print catalogue (src/lib/houseProducts/printCatalogue.ts):
 *  shows the list's specs and quantity tiers verbatim (MOQ, order total, per-unit price) and lets
 *  the customer either design their order in Studio (Round 5C Phase 4 -- see
 *  productDecorationProfile.ts's "sheet" family and the other already-mapped flat-piece families
 *  this reuses) or skip straight to a quote request, same handoff QuoteOnlyConfigurator uses.
 *  There's still no server-side checkout pricing for these -- every design here routes to Request
 *  a Quote (pricingSnapshot: null => StudioClient's requiresQuote), never fabricating a price. */
export function PriceListConfigurator({ product }: { product: CatalogueProduct }) {
  const router = useRouter();
  const tiers = product.priceTiers;
  const moq = tiers?.[0]?.minQty ?? 1;
  // Raw text so the field can be cleared and retyped; clamped to the MOQ for pricing and on blur.
  const [qtyText, setQtyText] = useState(String(moq));
  const qty = Math.max(moq, Math.floor(Number(qtyText)) || moq);
  const setQty = (next: number) => setQtyText(String(Math.max(moq, next)));
  const [startingStudio, setStartingStudio] = useState(false);
  const [studioError, setStudioError] = useState<string | null>(null);

  const tier = tiers ? tierFor(tiers, qty) : null;
  const total = tier ? tier.pricePerUnit * qty : null;
  // Tier pricing can make a slightly larger order cheaper overall (e.g. 199 vs 200) — point that out.
  const nextTier = tiers && tier ? tiers[tiers.indexOf(tier) + 1] : undefined;
  const nextTierTotal = nextTier ? nextTier.pricePerUnit * nextTier.minQty : null;
  const cheaperAtNextTier = total !== null && nextTier && nextTierTotal !== null && nextTierTotal <= total;

  function handleRequest() {
    const id = product.catalogueId ? ` (${product.catalogueId})` : "";
    const summary =
      tier && total !== null
        ? `${product.name}${id} — ${qty} units, ${money(total)} CAD est. (${formatUnitPrice(tier.pricePerUnit)}/unit)`
        : `${product.name}${id} — ${qty} units, price on request`;
    window.sessionStorage.setItem(QUOTE_PREFILL_KEY, summary);
    router.push("/contact?type=quote");
  }

  async function handleDesign() {
    if (startingStudio) return;
    setStartingStudio(true);
    setStudioError(null);
    try {
      getOrCreateClientSessionToken();
      // decorationProfileFor's own family mapping (card/postcard/flyer/poster/banner/sticker/mug/
      // sheet/tee) already resolves the right single location for this product -- see
      // productDecorationProfile.ts. Always the first entry: every one of these families lists its
      // one primary flat face / front first.
      const profile = decorationProfileFor(product.categorySlug, product.subcategorySlug, false, product.slug);
      const primary = profile.locations[0];
      // Real catalogue data only -- never a guessed size. Locations with no real per-product size
      // (e.g. the fixed apparel/mug print areas) simply don't get an override and keep their
      // family default, same as every other Studio entry point.
      const parsedSize = parsePrintSpecsSizeIn(product.printSpecs?.size);
      // A location with usesPlacementPreview: false (only "front"/"back" on the rare price-list
      // product that's actually apparel, e.g. custom-cotton-t-shirts) needs a REAL photo or Studio
      // renders a blank background -- every other location here always draws its own schematic
      // regardless of mockupImages, so {} is correct for them.
      const frontUrl = primary.usesPlacementPreview ? undefined : heroImageFor(product, "", primary.id)?.url;
      const mockupImages = frontUrl ? { [primary.id]: frontUrl } : {};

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
          colourName: product.printSpecs?.material ?? "Standard",
          sizeBreakdown: [{ size: product.printSpecs?.size ?? "Standard", qty }],
          totalQuantity: qty,
          // No automated price exists for this catalogue yet -- null here is exactly what makes
          // StudioClient's requiresQuote true and routes the approved design to Request a Quote,
          // never a fabricated checkout price.
          pricingSnapshot: null,
          mockupImages,
          sides: [{ type: primary.id, ...(parsedSize ?? {}) }],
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

  const specs = product.printSpecs;
  const specRows = specs
    ? ([
        [specs.sizeLabel, specs.size],
        ["Material", specs.material],
        ["Printing", specs.printedSides],
        ["Finish", specs.finish],
      ].filter(([, v]) => v) as [string, string][])
    : [];

  return (
    <div>
      {tiers ? (
        <p className="font-display text-3xl font-semibold text-ink-900">
          From {formatUnitPrice(tiers[0].pricePerUnit)}
          <span className="text-base font-normal text-muted"> / unit</span>
          <span className="ml-2 text-lg font-normal text-muted">· Minimum order {moq}</span>
        </p>
      ) : (
        <p className="font-display text-2xl font-semibold text-ink-900">Price on request</p>
      )}

      {specRows.length > 0 && (
        <dl className="mt-6 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 rounded-2xl bg-white p-4 text-sm">
          {specRows.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="font-semibold text-ink-900">{label}</dt>
              <dd className="text-ink-900/80">{value}</dd>
            </div>
          ))}
        </dl>
      )}

      {tiers && (
        <div className="mt-6 overflow-hidden rounded-2xl bg-white">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-ink-950/10">
                <th className="px-4 py-3 font-semibold text-ink-900">Quantity</th>
                <th className="px-4 py-3 font-semibold text-ink-900">Order total</th>
                <th className="px-4 py-3 font-semibold text-ink-900">Per unit</th>
              </tr>
            </thead>
            <tbody>
              {tiers.map((t) => (
                <tr
                  key={t.minQty}
                  className={cn("border-b border-ink-950/5 last:border-0", t === tier && "bg-canvas")}
                >
                  <td className="px-4 py-3 text-ink-900">{t.minQty}</td>
                  <td className="px-4 py-3 font-semibold text-ink-900">
                    {money(t.orderTotal ?? t.pricePerUnit * t.minQty)}
                  </td>
                  <td className="px-4 py-3 text-ink-900/80">{formatUnitPrice(t.pricePerUnit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-6">
        <label htmlFor="price-list-qty" className="text-xs font-semibold uppercase tracking-wide text-ink-900/70">
          Quantity
        </label>
        <div className="mt-2 flex items-center gap-3">
          <button
            type="button"
            aria-label="Decrease quantity"
            onClick={() => setQty(qty - 1)}
            disabled={qty <= moq}
            className="flex size-10 items-center justify-center rounded-full bg-white text-ink-900 disabled:opacity-40"
          >
            <Minus weight="bold" className="size-4" />
          </button>
          <input
            id="price-list-qty"
            type="number"
            inputMode="numeric"
            min={moq}
            value={qtyText}
            onChange={(e) => setQtyText(e.target.value)}
            onBlur={() => setQty(qty)}
            className="h-10 w-24 rounded-full bg-white px-4 text-center text-sm font-semibold text-ink-900"
          />
          <button
            type="button"
            aria-label="Increase quantity"
            onClick={() => setQty(qty + 1)}
            className="flex size-10 items-center justify-center rounded-full bg-white text-ink-900"
          >
            <Plus weight="bold" className="size-4" />
          </button>
          {total !== null && (
            <p className="ml-auto text-right text-sm text-muted">
              <span className="block font-display text-xl font-semibold text-ink-900">{money(total)}</span>
              CAD, before tax
            </p>
          )}
        </div>
        {cheaperAtNextTier && nextTier && nextTierTotal !== null && (
          <p className="mt-3 text-sm text-ink-900/80">
            Tip: {nextTier.minQty} units costs {money(nextTierTotal)} — no more than {qty}.
          </p>
        )}
      </div>

      <div className="mt-6 rounded-2xl bg-white p-4">
        <p className="text-sm text-ink-900/80">
          Design your artwork here, or send us your files directly — either way we&apos;ll confirm
          your proof and final price within one business day.
        </p>
      </div>

      {studioError && (
        <CustomizeFailurePanel
          message={studioError}
          onRetry={handleDesign}
          quoteSummary={`${product.name} — ${qty} units`}
        />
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
        onClick={handleRequest}
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-full border border-ink-950/20 px-6 py-3 text-sm font-semibold text-ink-900 transition-colors hover:bg-canvas"
      >
        Skip the editor — {tiers ? "request this order" : "request a quote"}
      </button>
    </div>
  );
}
