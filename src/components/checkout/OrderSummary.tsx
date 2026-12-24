"use client";

import { useState } from "react";
import { CaretDown, Info } from "@phosphor-icons/react/dist/ssr";
import { AnimatePresence, motion } from "framer-motion";
import { cn } from "@/lib/cn";
import { ProductImage } from "@/components/ui/ProductImage";
import type { CartItem } from "@/components/cart/CartProvider";
import { LOCAL_DELIVERY_ESTIMATE, LOCAL_DELIVERY_ESTIMATE_DISCLAIMER } from "@/lib/checkout/localDeliveryEstimate";
import { unitPriceFor } from "@/lib/pricing/cartItemPrice";

/** Mirrors /api/checkout/quote's progressive response shape -- every money field that isn't yet
 *  genuinely known is `null`, never a guessed zero. See that route's own header for the full
 *  reasoning (Phase 1/4 of the checkout UX directive). */
export interface CheckoutQuote {
  subtotalCents: number;
  shippingResolved: boolean;
  shippingCents: number | null;
  shippingOption: { label: string } | null;
  shippingUnavailable: boolean;
  taxCents: number | null;
  taxProvisional: boolean;
  taxBreakdown: { label: string; cents: number; ratePercent: string | null }[];
  totalCents: number | null;
  estimatedTotalBeforeShippingCents: number | null;
  currency: string;
}

function money(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

function Row({ label, value, strong, sub }: { label: React.ReactNode; value: React.ReactNode; strong?: boolean; sub?: boolean }) {
  return (
    <div className={cn("flex items-baseline justify-between gap-3", strong ? "font-display text-base font-semibold text-ink-900" : "text-ink-900/70", sub && "pl-0")}>
      <span>{label}</span>
      <span className={cn(!strong && "tabular-nums")}>{value}</span>
    </div>
  );
}

function SummaryLines({
  items,
  quote,
  quoteLoading,
  quoteFailed,
  showLocalEstimate,
}: {
  items: CartItem[];
  quote: CheckoutQuote | null;
  quoteLoading: boolean;
  /** True only on a genuine request failure (network error, malformed response) -- NOT for a
   *  resolved quote that simply has shippingUnavailable:true, which still renders normally with a
   *  "To be confirmed" shipping row. */
  quoteFailed: boolean;
  showLocalEstimate: boolean;
}) {
  return (
    <>
      <ul className="space-y-4">
        {items.map((item) => (
          <li key={item.id} className="flex items-start gap-3">
            <div className="relative size-14 shrink-0 overflow-hidden rounded-lg bg-canvas">
              <ProductImage src={item.image} alt="" sizes="56px" className="object-cover" iconClassName="size-5" showLabel={false} />
              <span className="absolute -right-1.5 -top-1.5 flex size-5 items-center justify-center rounded-full bg-ink-950 text-[10px] font-bold text-white">
                {item.quantity}
              </span>
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-ink-900">{item.name}</p>
              <p className="truncate text-xs text-muted">
                {item.colourName}
                {item.sizeBreakdown && item.sizeBreakdown.length > 0 && (
                  <> · {item.sizeBreakdown.map((s) => `${s.size} ×${s.qty}`).join(", ")}</>
                )}
              </p>
              {item.customizationType === "CUSTOM" && (
                <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-wide text-crimson">Custom design</p>
              )}
            </div>
          </li>
        ))}
      </ul>

      <div className="mt-5 space-y-1.5 border-t border-sand pt-4 text-sm">
        {quoteFailed ? (
          <p className="py-2 text-sm text-muted" aria-live="polite">
            Shipping &amp; tax will be confirmed once we have a shipping quote for this order.
          </p>
        ) : quoteLoading && !quote ? (
          // Only the very first load (nothing to show at all yet) gets the generic skeleton --
          // once ANY quote response has arrived, real/explicit rows (below) replace it, even while
          // a later re-fetch (e.g. after a keystroke) is in flight.
          <div aria-live="polite">
            <p className="sr-only">Calculating your total…</p>
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex items-center justify-between py-0.5">
                <span className="h-4 w-20 animate-pulse rounded bg-sand" aria-hidden="true" />
                <span className="h-4 w-14 animate-pulse rounded bg-sand" aria-hidden="true" />
              </div>
            ))}
            <div className="flex items-center justify-between border-t border-sand pt-2">
              <span className="h-5 w-12 animate-pulse rounded bg-sand" aria-hidden="true" />
              <span className="h-5 w-16 animate-pulse rounded bg-sand" aria-hidden="true" />
            </div>
          </div>
        ) : quote ? (
          <>
            {(() => {
              // Phase 3: the cart's own displayed price (item.startingPrice, set once when the
              // item was added -- see unitPriceFor()/cartItemPrice.ts) is never refreshed; this
              // quote is the real, freshly-recomputed server-authoritative price. The two can
              // legitimately disagree (a catalogue price change between add-to-cart and checkout)
              // -- the charged amount is always correct either way (computeQuote.ts/priceCartItem.ts
              // never trust the cart's own number), but a customer deserves to be told when what
              // they're about to pay differs from what the cart showed, not just silently charged
              // a different total. Priced items only (unitPriceFor returns null for quote-only
              // lines, which never factor into subtotalCents either).
              const cartExpectedCents = items.reduce((sum, item) => {
                const unit = unitPriceFor(item);
                return unit === null ? sum : sum + Math.round(unit * 100) * item.quantity;
              }, 0);
              const differs = Math.abs(cartExpectedCents - quote.subtotalCents) >= 1;
              if (!differs) return null;
              return (
                <p className="flex items-start gap-1.5 rounded-lg bg-canvas px-3 py-2 text-xs text-ink-900" aria-live="polite">
                  <Info className="mt-0.5 size-3.5 shrink-0 text-muted" weight="bold" />
                  Your subtotal has been updated to {money(quote.subtotalCents)} since these items were added to your
                  cart (was {money(cartExpectedCents)}) — the amount below is correct and reflects current pricing.
                </p>
              );
            })()}
            <Row label="Subtotal" value={money(quote.subtotalCents)} />

            <Row
              label={quote.shippingResolved ? quote.shippingOption?.label ?? "Shipping" : "Shipping"}
              value={
                quote.shippingResolved
                  ? quote.shippingCents === 0
                    ? "Free"
                    : money(quote.shippingCents!)
                  : "To be confirmed"
              }
            />
            {!quote.shippingResolved && showLocalEstimate && LOCAL_DELIVERY_ESTIMATE && (
              <div className="flex items-start gap-1.5 pt-0.5 text-xs text-muted">
                <Info className="mt-0.5 size-3.5 shrink-0" weight="bold" />
                <p>
                  Estimated local delivery: {money(LOCAL_DELIVERY_ESTIMATE.minCents)}–{money(LOCAL_DELIVERY_ESTIMATE.maxCents)} CAD*
                  <br />
                  <span className="text-muted/80">*{LOCAL_DELIVERY_ESTIMATE_DISCLAIMER}</span>
                </p>
              </div>
            )}

            {quote.taxCents === null ? (
              <Row label="Tax" value="Calculated at checkout" />
            ) : quote.taxBreakdown.length === 0 ? (
              <Row label="Tax" value={money(quote.taxCents)} />
            ) : (
              quote.taxBreakdown.map((entry) => (
                <Row
                  key={entry.label}
                  label={entry.ratePercent ? `${entry.label} (${entry.ratePercent})` : entry.label}
                  value={money(entry.cents)}
                />
              ))
            )}
            {quote.taxCents !== null && quote.taxProvisional && (
              <p className="text-xs italic text-muted">Estimated — will update once your shipping cost is confirmed.</p>
            )}

            {quote.totalCents !== null ? (
              <div className="border-t border-sand pt-2">
                <Row label="Total" value={money(quote.totalCents)} strong />
              </div>
            ) : quote.estimatedTotalBeforeShippingCents !== null ? (
              <div className="border-t border-sand pt-2">
                <Row label="Estimated total before shipping" value={money(quote.estimatedTotalBeforeShippingCents)} strong />
              </div>
            ) : null}
          </>
        ) : null}
      </div>
    </>
  );
}

export function OrderSummary({
  items,
  quote,
  quoteLoading,
  quoteFailed = false,
  showLocalEstimate = false,
}: {
  items: CartItem[];
  quote: CheckoutQuote | null;
  quoteLoading: boolean;
  quoteFailed?: boolean;
  showLocalEstimate?: boolean;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <>
      {/* Desktop — sticky, always expanded */}
      <div className="hidden lg:sticky lg:top-6 lg:block lg:rounded-[24px] lg:bg-white lg:p-6">
        <h2 className="font-display text-sm font-semibold uppercase tracking-wide text-muted">Order Summary</h2>
        <div className="mt-4">
          <SummaryLines items={items} quote={quote} quoteLoading={quoteLoading} quoteFailed={quoteFailed} showLocalEstimate={showLocalEstimate} />
        </div>
      </div>

      {/* Mobile — collapsible bar near the top */}
      <div className="rounded-[20px] bg-white lg:hidden">
        <button
          type="button"
          onClick={() => setMobileOpen((v) => !v)}
          className="flex w-full items-center justify-between px-5 py-4"
          aria-expanded={mobileOpen}
        >
          <span className="text-sm font-semibold text-ink-900">
            Order Summary ·{" "}
            {quote?.totalCents !== null && quote?.totalCents !== undefined
              ? money(quote.totalCents)
              : quote?.estimatedTotalBeforeShippingCents !== null && quote?.estimatedTotalBeforeShippingCents !== undefined
                ? `~${money(quote.estimatedTotalBeforeShippingCents)}`
                : "…"}
          </span>
          <CaretDown className={cn("size-4 text-ink-900/60 transition-transform", mobileOpen && "rotate-180")} weight="bold" />
        </button>
        <AnimatePresence initial={false}>
          {mobileOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="overflow-hidden"
            >
              <div className="px-5 pb-5">
                <SummaryLines items={items} quote={quote} quoteLoading={quoteLoading} quoteFailed={quoteFailed} showLocalEstimate={showLocalEstimate} />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </>
  );
}
