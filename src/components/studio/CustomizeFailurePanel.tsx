"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowClockwise, ChatCircleText, ShoppingBag } from "@phosphor-icons/react/dist/ssr";
import { QUOTE_PREFILL_KEY } from "@/components/cart/CartProvider";
import { BUSINESS } from "@/lib/constants";

/**
 * Shown in place of the plain red error text every Studio-launching configurator used to render
 * (`{studioError && <p>...</p>}`) -- found live, 2026-12-19: when `POST /api/studio` 500s with an
 * empty body (a missing required server environment variable, not something retrying with
 * different input fixes), the raw browser exception text ("Failed to execute 'json' on
 * 'Response': Unexpected end of JSON input") was reaching the customer verbatim. Two things fixed
 * that raw text specifically (friendlyErrorMessage.ts now maps SyntaxError to a real sentence, and
 * every configurator passes its caught error through it) -- this component is the second half:
 * a dead end shouldn't look like a dead end. Never unmounts the configurator behind it (the
 * customer's product/colour/size/quantity selection stays exactly as it was -- this renders
 * alongside it, not instead of it), and never hides the phone/email line behind a second failure,
 * since `/api/quote` depends on the same Supabase connection `/api/studio` does and can fail for
 * the identical reason -- a customer who's already hit one broken button shouldn't have to find
 * out the second one is broken too before learning they can just call.
 */
export function CustomizeFailurePanel({
  message,
  onRetry,
  quoteSummary,
}: {
  /** Already passed through friendlyErrorMessage() by the caller -- never the raw thrown error. */
  message: string;
  onRetry: () => void;
  /** Plain-text description of what they were trying to customize (e.g. product name, colour,
   *  quantity) -- prefilled into the quote form the same way every configurator's own existing
   *  "Request a quote" action already does, so a customer who clicks through doesn't have to
   *  retype what they just configured. */
  quoteSummary: string;
}) {
  const router = useRouter();

  function handleRequestQuote() {
    window.sessionStorage.setItem(QUOTE_PREFILL_KEY, quoteSummary);
    router.push("/contact?type=quote");
  }

  return (
    <div className="mt-3 rounded-2xl border border-crimson/20 bg-crimson/5 p-4">
      <p className="text-sm font-semibold text-ink-900">Customization is temporarily unavailable.</p>
      <p className="mt-1 text-xs text-muted">
        We&apos;re having trouble opening the design studio. You can try again or send us your design
        requirements for a custom quote.
      </p>
      {message && <p className="mt-2 text-xs text-crimson">{message}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 rounded-full bg-ink-950 px-4 py-2 text-xs font-semibold text-white"
        >
          <ArrowClockwise className="size-3.5" weight="bold" />
          Try Again
        </button>
        <button
          type="button"
          onClick={handleRequestQuote}
          className="inline-flex items-center gap-1.5 rounded-full border border-ink-950/20 px-4 py-2 text-xs font-semibold text-ink-900"
        >
          <ChatCircleText className="size-3.5" weight="bold" />
          Request Customization
        </button>
        <Link
          href="/shop"
          className="inline-flex items-center gap-1.5 rounded-full border border-ink-950/20 px-4 py-2 text-xs font-semibold text-ink-900"
        >
          <ShoppingBag className="size-3.5" weight="bold" />
          Continue Shopping
        </Link>
      </div>
      <p className="mt-3 text-xs text-muted">
        Still stuck? Call{" "}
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
