"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Minus, Plus, ShoppingBag, SpinnerGap, Trash } from "@phosphor-icons/react/dist/ssr";
import { Button } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { ProductImage } from "@/components/ui/ProductImage";
import { useCart, QUOTE_PREFILL_KEY, QUOTE_CART_LINES_KEY, type QuoteCartHandoff } from "@/components/cart/CartProvider";
import { PRIMARY_CTA } from "@/lib/constants";
import { cn } from "@/lib/cn";
import { unitPriceFor } from "@/lib/pricing/cartItemPrice";
import { FREE_SHIPPING_THRESHOLD_CENTS } from "@/lib/checkout/chitChatsShippingProvider";
import { friendlyErrorMessage } from "@/lib/friendlyErrorMessage";

// Dollars, matching chitChatsShippingProvider.ts's own cents constant -- kept derived from the
// single source of truth rather than a second hardcoded "300" here, so the two can't drift.
const FREE_SHIPPING_THRESHOLD_DOLLARS = FREE_SHIPPING_THRESHOLD_CENTS / 100;

export function CartView() {
  const { items, removeItem, updateQuantity, totalCount } = useCart();
  const router = useRouter();
  const [revisingItemId, setRevisingItemId] = useState<string | null>(null);
  const [reviseError, setReviseError] = useState<string | null>(null);

  // Round 5 Phase 1/5: a CUSTOM line's quantity is "fixed at approval time" (see the design-freeze
  // mechanism) because the price/production package is priced for exactly that quantity -- but
  // that must not mean removing and completely redesigning from scratch is the only way to change
  // it. Reopens the SAME artwork in Studio at a new quantity via POST /api/studio/[id]/revise
  // (which clones the design, never mutates the original -- see revise.ts), then lets the customer
  // review/re-approve before it replaces this cart line. Only offered for a single-size line --
  // a multi-size breakdown's per-size split isn't editable from this simple +/- control yet (see
  // docs/ROUND-5-MASTER-EXECUTION.md's Phase 5 section for that follow-up).
  async function reviseQuantity(item: (typeof items)[number], delta: number) {
    if (!item.designProjectId || !item.sizeBreakdown || item.sizeBreakdown.length !== 1) return;
    const newQty = item.sizeBreakdown[0].qty + delta;
    if (newQty < 1) return;
    setReviseError(null);
    setRevisingItemId(item.id);
    try {
      const res = await fetch(`/api/studio/${item.designProjectId}/revise`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          totalQuantity: newQty,
          sizeBreakdown: [{ size: item.sizeBreakdown[0].size, qty: newQty }],
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Couldn't start your revision.");
      router.push(`/studio/${data.id}?revisedFromCartItemId=${encodeURIComponent(item.id)}`);
    } catch (err) {
      setReviseError(friendlyErrorMessage(err, "Couldn't start your revision. Please try again."));
      setRevisingItemId(null);
    }
  }

  const pricedItems = items.filter((i) => unitPriceFor(i) !== null);
  const unpricedCount = items.length - pricedItems.length;
  const estimatedSubtotal = pricedItems.reduce((sum, i) => sum + (unitPriceFor(i) ?? 0) * i.quantity, 0);

  function handleGetQuote() {
    const summary = items.map((i) => `${i.name} x${i.quantity}`).join(", ");
    window.sessionStorage.setItem(QUOTE_PREFILL_KEY, summary);
    // Forward the real cart structure alongside the text summary — previously this was the only
    // thing written, which silently dropped every frozen Studio design (designProjectId/
    // designFrozenRevision) and Mystery/Designer's Choice brief (assistanceBrief, including its
    // uploaded file) the moment a mixed cart needed a quote instead of checkout.
    const lines: QuoteCartHandoff[] = items.map((i) => ({
      cartItemId: i.id,
      name: i.name,
      quantity: i.quantity,
      categorySlug: i.categorySlug,
      categoryName: i.categoryName,
      colourName: i.colourName,
      sizeBreakdown: i.sizeBreakdown,
      customizationType: i.customizationType,
      designProjectId: i.designProjectId,
      designFrozenRevision: i.designFrozenRevision,
      assistanceBrief: i.assistanceBrief,
      productSlug: i.productSlug,
      subcategorySlug: i.subcategorySlug,
    }));
    window.sessionStorage.setItem(QUOTE_CART_LINES_KEY, JSON.stringify(lines));
    router.push("/contact?type=quote");
  }

  if (items.length === 0) {
    return (
      <Container className="max-w-lg text-center">
        <span className="mx-auto flex size-16 items-center justify-center rounded-full bg-white">
          <ShoppingBag className="size-7 text-muted" />
        </span>
        <h2 className="mt-6 font-display text-2xl font-semibold text-ink-900">Your cart is empty</h2>
        <p className="mt-3 text-sm leading-relaxed text-muted">
          Browse the shop and add items you&apos;re interested in. We&apos;ll turn your cart into a scoped
          quote, no payment required yet.
        </p>
        <Button href={PRIMARY_CTA.href} className="mt-8" showArrow>
          Browse products
        </Button>
      </Container>
    );
  }

  return (
    <Container className="max-w-3xl">
      {reviseError && (
        <p className="mb-4 rounded-xl bg-crimson/10 px-4 py-3 text-sm font-medium text-crimson">{reviseError}</p>
      )}
      <div className="flex items-center justify-between">
        <h2 className="font-display text-xl font-semibold text-ink-900">
          {totalCount} item{totalCount === 1 ? "" : "s"}
        </h2>
      </div>

      <ul className="mt-6 divide-y divide-sand rounded-[28px] bg-white px-6">
        {items.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center gap-4 py-5">
            <Link
              href={`/products/${item.categorySlug}`}
              aria-label={`Browse ${item.categoryName}`}
              className="relative size-20 shrink-0 overflow-hidden rounded-xl bg-canvas"
            >
              <ProductImage src={item.image} alt="" sizes="80px" className="object-cover" iconClassName="size-6" showLabel={false} />
            </Link>
            {/* min-w-[9rem], not min-w-0 -- found this round via a real mobile-viewport test
                failure: with min-w-0, this column's `flex: 1 1 0%` is explicitly allowed to
                shrink all the way to ZERO width whenever the row's fixed-size siblings (image,
                quantity control, remove button) alone exceed the container's width, which they
                do on a narrow phone viewport. The product name/colour/price became genuinely
                invisible (0px computed width, confirmed via direct layout inspection), not just
                visually cramped. A real minimum width, combined with flex-wrap on the <li> above,
                makes the quantity control and remove button wrap to their own row instead of
                squeezing this column out of existence -- desktop/tablet widths are unaffected
                since everything already fits on one line there. */}
            <div className="min-w-[9rem] flex-1">
              <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">
                {item.categoryName}
              </p>
              <p className="mt-0.5 truncate font-display font-semibold text-ink-900">{item.name}</p>
              {item.colourName && (
                <p className="mt-0.5 truncate text-xs text-muted">
                  {item.colourName}
                  {item.sizeBreakdown && item.sizeBreakdown.length > 0 && (
                    <> · {item.sizeBreakdown.map((s) => `${s.size} ×${s.qty}`).join(", ")}</>
                  )}
                </p>
              )}
              {item.customizationType && (
                <p
                  className={cn(
                    "mt-1 inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
                    item.customizationType === "BLANK" && "bg-canvas text-ink-900/70",
                    item.customizationType === "CUSTOM" && "bg-crimson/10 text-crimson",
                    item.customizationType === "MAPLE_DESIGNER" && "bg-orange/10 text-orange",
                  )}
                >
                  {item.customizationType === "BLANK" && "Blank — no printing"}
                  {item.customizationType === "CUSTOM" && "Custom design"}
                  {item.customizationType === "MAPLE_DESIGNER" && "✦ Surprise me — designer's choice"}
                </p>
              )}
              {(() => {
                const price = unitPriceFor(item);
                return price !== null ? (
                  <p className="mt-0.5 text-xs text-muted">${price.toFixed(2)} / unit</p>
                ) : null;
              })()}
            </div>
            {item.customizationType === "CUSTOM" && item.designProjectId && item.sizeBreakdown?.length === 1 ? (
              // Revising opens the SAME approved design in Studio at a new quantity instead of
              // forcing a remove-and-redesign-from-scratch -- see reviseQuantity() above.
              <div className="flex shrink-0 items-center gap-1 rounded-full border border-sand p-1">
                <button
                  type="button"
                  aria-label={`Decrease quantity of ${item.name} (reopens your design in Studio)`}
                  onClick={() => reviseQuantity(item, -1)}
                  disabled={revisingItemId === item.id || item.quantity <= 1}
                  className="flex size-7 items-center justify-center rounded-full text-ink-900 transition-colors hover:bg-canvas disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Minus className="size-3.5" weight="bold" />
                </button>
                <span className="w-6 text-center text-sm font-semibold text-ink-900">
                  {revisingItemId === item.id ? <SpinnerGap className="mx-auto size-3.5 animate-spin" weight="bold" /> : item.quantity}
                </span>
                <button
                  type="button"
                  aria-label={`Increase quantity of ${item.name} (reopens your design in Studio)`}
                  onClick={() => reviseQuantity(item, 1)}
                  disabled={revisingItemId === item.id}
                  className="flex size-7 items-center justify-center rounded-full text-ink-900 transition-colors hover:bg-canvas disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Plus className="size-3.5" weight="bold" />
                </button>
              </div>
            ) : item.customizationType === "CUSTOM" ? (
              // Multi-size breakdowns aren't revisable from this simple +/- control yet (see
              // docs/ROUND-5-MASTER-EXECUTION.md's Phase 5 section) -- still fixed at approval time.
              <span
                title="Set in Studio — remove and redesign to change quantity"
                className="shrink-0 rounded-full border border-sand px-3 py-1.5 text-sm font-semibold text-ink-900/70"
              >
                Qty {item.quantity}
              </span>
            ) : (
              <div className="flex shrink-0 items-center gap-1 rounded-full border border-sand p-1">
                <button
                  type="button"
                  aria-label={`Decrease quantity of ${item.name}`}
                  onClick={() => updateQuantity(item.id, item.quantity - 1)}
                  className="flex size-7 items-center justify-center rounded-full text-ink-900 transition-colors hover:bg-canvas"
                >
                  <Minus className="size-3.5" weight="bold" />
                </button>
                <span className="w-6 text-center text-sm font-semibold text-ink-900">{item.quantity}</span>
                <button
                  type="button"
                  aria-label={`Increase quantity of ${item.name}`}
                  onClick={() => updateQuantity(item.id, item.quantity + 1)}
                  className="flex size-7 items-center justify-center rounded-full text-ink-900 transition-colors hover:bg-canvas"
                >
                  <Plus className="size-3.5" weight="bold" />
                </button>
              </div>
            )}
            <button
              type="button"
              aria-label={`Remove ${item.name} from cart`}
              onClick={() => removeItem(item.id)}
              className="shrink-0 rounded-full p-2 text-muted transition-colors hover:bg-crimson/10 hover:text-crimson"
            >
              <Trash className="size-4" />
            </button>
          </li>
        ))}
      </ul>

      <div className="mt-6 rounded-[28px] bg-canvas p-6">
        {pricedItems.length > 0 && (
          <div className="mb-4 flex items-center justify-between border-b border-ink-950/10 pb-4">
            <p className="text-sm font-semibold text-ink-900">Estimated subtotal</p>
            <p className="font-display text-lg font-semibold text-ink-900">
              ${estimatedSubtotal.toFixed(2)}
            </p>
          </div>
        )}
        {pricedItems.length > 0 &&
          // Compared in integer cents, matching chitChatsShippingProvider.ts's own basis -- a raw
          // float-dollar comparison at an exact $300.00 boundary risks drifting from the
          // server's authoritative decision due to floating-point summation error.
          (Math.round(estimatedSubtotal * 100) >= FREE_SHIPPING_THRESHOLD_CENTS ? (
            // A subtotal-only preview -- the cart has no delivery address yet, so true
            // eligibility (destination + carrier serviceability) is only confirmed at checkout
            // once a real quote runs. Worded to reflect that, not as a final promise.
            <p className="mb-4 text-sm font-semibold text-ink-900">
              ✓ Your order qualifies for free Canada-wide shipping — we&apos;ll confirm this at checkout.
            </p>
          ) : (
            <p className="mb-4 text-sm text-muted">
              Add ${(FREE_SHIPPING_THRESHOLD_DOLLARS - estimatedSubtotal).toFixed(2)} more to qualify for free
              shipping anywhere in Canada (orders of ${FREE_SHIPPING_THRESHOLD_DOLLARS.toFixed(2)} or more).
            </p>
          ))}
        <p className="text-sm leading-relaxed text-muted">
          {pricedItems.length > 0
            ? `Based on each item's lowest quantity price, before decoration or rush fees${unpricedCount > 0 ? `. ${unpricedCount} item${unpricedCount === 1 ? "" : "s"} in your cart ${unpricedCount === 1 ? "doesn't" : "don't"} have pricing yet and will be quoted directly.` : ", confirmed exactly in your quote."}`
            : "Pricing depends on decoration, quantity tiers and turnaround, so it's confirmed in your quote rather than shown here."}
          {" "}Submitting sends this list straight into a project quote request.
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          {unpricedCount === 0 ? (
            <Button href="/checkout" showArrow>
              Proceed to checkout
            </Button>
          ) : (
            <Button onClick={handleGetQuote} showArrow>
              Get a quote for these items
            </Button>
          )}
          <Button href={PRIMARY_CTA.href} variant="secondary" tone="light">
            Keep browsing
          </Button>
        </div>
      </div>
    </Container>
  );
}
