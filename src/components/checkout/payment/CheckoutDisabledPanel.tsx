"use client";

import { useRouter } from "next/navigation";
import { ChatCircleText } from "@phosphor-icons/react/dist/ssr";
import { QUOTE_PREFILL_KEY, QUOTE_CART_LINES_KEY, type QuoteCartHandoff } from "@/components/cart/CartProvider";
import { BUSINESS } from "@/lib/constants";
import type { CheckoutCartItemInput } from "@/lib/checkout/priceCartItem";

/**
 * Shown in place of the plain crimson error line specifically when `CHECKOUT_DISABLED` is set --
 * never for a real payment failure (a declined card, a Square outage) at this same error slot,
 * which keeps its existing plain-text treatment. Distinguished by exact string match against
 * `CHECKOUT_DISABLED_MESSAGE` (see SquarePaymentSection.tsx's call site), since both land in the
 * same `error` state.
 *
 * Unlike CustomizeFailurePanel, there's no "Try Again" here -- while the flag is set, retrying
 * payment can never succeed, so offering it would be misleading. "Request a Quote" carries the
 * real cart contents across (same QUOTE_PREFILL_KEY/QUOTE_CART_LINES_KEY handoff every other
 * quote-fallback path in this app already uses), so a customer who got this far doesn't have to
 * re-describe what they were buying.
 */
export function CheckoutDisabledPanel({ items }: { items: CheckoutCartItemInput[] }) {
  const router = useRouter();

  function handleRequestQuote() {
    const summary =
      items.length === 1
        ? `${items[0].name}${items[0].colourName ? ` (${items[0].colourName})` : ""} — qty ${items[0].quantity}`
        : `${items.length} items from cart, ${items.reduce((n, i) => n + i.quantity, 0)} units total`;
    window.sessionStorage.setItem(QUOTE_PREFILL_KEY, summary);
    const lines: QuoteCartHandoff[] = items.map((item) => ({
      cartItemId: item.id,
      name: item.name,
      quantity: item.quantity,
      categorySlug: item.categorySlug,
      categoryName: item.categoryName,
      colourName: item.colourName,
      sizeBreakdown: item.sizeBreakdown,
      customizationType: item.customizationType,
      designProjectId: item.designProjectId,
      designFrozenRevision: item.designFrozenRevision,
      productSlug: item.productSlug,
      subcategorySlug: item.subcategorySlug,
    }));
    window.sessionStorage.setItem(QUOTE_CART_LINES_KEY, JSON.stringify(lines));
    router.push("/contact?type=quote");
  }

  return (
    <div className="mt-3 rounded-2xl border border-crimson/20 bg-crimson/5 p-4" role="alert">
      <p className="text-sm font-semibold text-ink-900">Online checkout is temporarily unavailable.</p>
      <p className="mt-1 text-xs text-muted">
        You can still customize your products and request a personalized quote from our team.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={handleRequestQuote}
          className="inline-flex items-center gap-1.5 rounded-full bg-ink-950 px-4 py-2 text-xs font-semibold text-white"
        >
          <ChatCircleText className="size-3.5" weight="bold" />
          Request a Quote
        </button>
      </div>
      <p className="mt-3 text-xs text-muted">
        Or call{" "}
        <a href={BUSINESS.phoneHref} className="font-medium text-ink-900 underline-offset-2 hover:underline">
          {BUSINESS.phoneDisplay}
        </a>{" "}
        or email{" "}
        <a href={`mailto:${BUSINESS.email}`} className="font-medium text-ink-900 underline-offset-2 hover:underline">
          {BUSINESS.email}
        </a>
        .
      </p>
    </div>
  );
}
