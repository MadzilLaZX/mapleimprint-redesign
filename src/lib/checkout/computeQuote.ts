import { createAdminClient } from "@/lib/server/supabaseAdmin";
import { priceCartItem, type CheckoutCartItemInput, type PricedCartLine } from "@/lib/checkout/priceCartItem";
import { taxProvider as defaultTaxProvider, type TaxProvider } from "@/lib/checkout/taxProvider";
import { taxBreakdownWithPercent } from "@/lib/checkout/canadianTaxRates";
import { shippingProvider as defaultShippingProvider, type ShippingQuoteProvider } from "@/lib/checkout/shippingProvider";
import { ShippingRateUnavailableError, OTTAWA_PICKUP_OPTION } from "@/lib/checkout/canadaPostShippingProvider";
import { PICKUP_LOCATION } from "@/lib/checkout/pickupLocation";
import { buildServiceUnavailableResult } from "@/lib/checkout/checkoutServiceError";
import type { SupabaseClient } from "@supabase/supabase-js";

export interface QuoteRequestBody {
  items: CheckoutCartItemInput[];
  /** Required for "delivery", absent/ignored for "pickup" -- the fulfillment selector never
   *  collects a delivery address when pickup is chosen. `name`/`addressLine1`/`city` are optional
   *  for backward compatibility with any caller that only sends province/country/postalCode, but
   *  CheckoutClient.tsx now sends all of them once the delivery form has them -- a real carrier
   *  rate request (ChitChatsShippingProvider) needs the full address to confirm serviceability,
   *  not just a province/postal-code preview; see that provider's own
   *  `assertFullChitChatsAddress` note for why there's no lighter-weight path to a real answer. */
  shippingAddress?: { province: string; country: string; postalCode: string; name?: string; addressLine1?: string; city?: string };
  /** Defaults to "delivery" -- existing callers that don't send this field are unaffected.
   *  "pickup" means Ottawa local pickup: free, and taxed at Ontario's point-of-sale rate
   *  regardless of shippingAddress. */
  fulfillmentMethod?: "delivery" | "pickup";
}

/** One line of a priced cart item, with the design snapshot stripped (display never needs it). */
type DisplayLine = Omit<PricedCartLine, "designSnapshot">;

export interface QuoteResponseBody {
  lines: DisplayLine[];
  subtotalCents: number;
  fulfillmentMethod: "delivery" | "pickup";
  /** True once a REAL shipping rate has been confirmed (a live Chit Chats quote, or Ottawa
   *  pickup's own always-available option) -- never true just because an address was typed. */
  shippingResolved: boolean;
  shippingCents: number | null;
  shippingOption: { id: string; label: string; cents: number } | null;
  /** True only when a real rate ATTEMPT was made and failed (unsupported destination, no
   *  packaging dimensions yet, carrier outage) -- distinct from simply "not attempted yet because
   *  the address isn't complete," which leaves this false and shippingResolved false too. */
  shippingUnavailable: boolean;
  shippingError: string | null;
  /** Null only when no jurisdiction is known at all yet (no province selected, not pickup) --
   *  Phase 1's "Tax: Calculated at checkout" state. Once a province is known, this is always a
   *  real number, even before shipping resolves (see taxProvisional). */
  taxCents: number | null;
  /** True when taxCents was computed on subtotal alone (shipping not yet confirmed) -- shipping
   *  itself is also taxable (see taxProvider.ts), so this figure will be superseded by a slightly
   *  higher one once a real shipping cost is confirmed and its own tax is added. Never double-
   *  taxes: this is always a full recompute, not an increment. */
  taxProvisional: boolean;
  taxBreakdown: { label: string; cents: number; ratePercent: string | null }[];
  /** The real, final payable total -- null until shipping is resolved. Never includes an
   *  unconfirmed shipping amount, per this round's explicit "do not include an unconfirmed
   *  shipping amount in a final payable total" instruction. */
  totalCents: number | null;
  /** subtotal + provisional tax -- available the moment a province is known, regardless of whether
   *  shipping has resolved. This is what the UI shows as "Estimated total before shipping". */
  estimatedTotalBeforeShippingCents: number | null;
  currency: "CAD";
}

export type QuoteComputationResult = { ok: true; body: QuoteResponseBody } | { ok: false; status: number; body: Record<string, unknown> };

function emptyTaxResult() {
  return { taxCents: null as number | null, taxProvisional: false, taxBreakdown: [] as QuoteResponseBody["taxBreakdown"] };
}

/**
 * The real quote computation, independent of the HTTP layer around it (/api/checkout/quote/route.ts
 * is a thin wrapper around this) — kept in its own module, with no `next/server` import, so it can
 * be exercised directly in tests (FULL CUSTOMER JOURNEY RECOVERY, Priority 6) with injected fakes
 * for `supabaseAdmin`/`shippingProvider`/`taxProvider` — plain `node --test` can't load a module
 * that imports `next/server` at all, confirmed this round. Every real caller (the route) omits
 * `deps` and gets the real, live singletons — this parameter exists purely for tests.
 *
 * PROGRESSIVE RESOLUTION: unlike /api/checkout/pay (which only ever runs once every requirement is
 * already satisfied), this is called continuously while the customer is still filling in the
 * form — it must answer usefully at every stage, not just the final one. Always resolves with
 * whatever is genuinely known: subtotal/lines as soon as the cart is priceable (no address needed
 * at all), a provisional tax figure the moment a province is known (even before a full street
 * address), and the final shipping/tax/total only once a real carrier rate (or Ottawa pickup) has
 * actually been confirmed. Nothing here is ever a guess: every null means "genuinely not known
 * yet," never "assumed zero."
 */
export async function computeQuote(
  body: QuoteRequestBody,
  deps: {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    supabaseAdmin?: SupabaseClient<any, any, any>;
    shippingProvider?: ShippingQuoteProvider;
    taxProvider?: TaxProvider;
  } = {},
): Promise<QuoteComputationResult> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let supabaseAdmin: SupabaseClient<any, any, any>;
  try {
    // The one construction step that can throw here (a missing SUPABASE_SERVICE_ROLE_KEY/
    // NEXT_PUBLIC_SUPABASE_URL) — caught narrowly, right at the source, rather than wrapping this
    // whole function in a catch-all that would also swallow a genuine downstream bug (pricing,
    // tax, shipping) as a misleading "service unavailable," making a real defect harder to find.
    supabaseAdmin = deps.supabaseAdmin ?? createAdminClient();
  } catch (err) {
    const result = buildServiceUnavailableResult("computeQuote", err);
    return { ok: false, status: result.status, body: result.body };
  }
  const shippingProvider = deps.shippingProvider ?? defaultShippingProvider;
  const taxProvider = deps.taxProvider ?? defaultTaxProvider;

  if (!Array.isArray(body.items) || body.items.length === 0) {
    return { ok: false, status: 400, body: { error: "Your cart is empty." } };
  }

  const results = await Promise.all(body.items.map((item) => priceCartItem(item, supabaseAdmin)));

  const unresolved = results.filter((r) => !r.ok) as Extract<(typeof results)[number], { ok: false }>[];
  if (unresolved.length > 0) {
    return {
      ok: false,
      status: 422,
      body: {
        error: "Some items in your cart can't be checked out yet.",
        unresolvedItems: unresolved.map((r) => ({ cartItemId: r.cartItemId, reason: r.reason })),
      },
    };
  }

  const lines = results
    .filter((r): r is Extract<(typeof results)[number], { ok: true }> => r.ok)
    .map((r) => r.line);

  const subtotalCents = lines.reduce((sum, l) => sum + l.lineTotalCents, 0);
  const isPickup = body.fulfillmentMethod === "pickup";
  const fulfillmentMethod: "delivery" | "pickup" = isPickup ? "pickup" : "delivery";

  // --- Shipping: resolved (pickup or a real confirmed rate), unresolved-but-not-yet-attempted
  //     (address incomplete), or unresolved-and-failed (a real attempt that came back refused). ---
  let shippingResolved = false;
  let shippingCents: number | null = null;
  let shippingOption: QuoteResponseBody["shippingOption"] = null;
  let shippingUnavailable = false;
  let shippingError: string | null = null;

  if (isPickup) {
    shippingResolved = true;
    shippingCents = OTTAWA_PICKUP_OPTION.cents;
    shippingOption = OTTAWA_PICKUP_OPTION;
  } else if (body.shippingAddress?.name?.trim() && body.shippingAddress?.addressLine1?.trim() && body.shippingAddress?.city?.trim()) {
    // Only attempt a real carrier call once the full address exists -- matches
    // ChitChatsShippingProvider's own assertFullChitChatsAddress requirement, so this never sends a
    // request guaranteed to fail that check.
    try {
      const options = await shippingProvider.getOptions(
        body.shippingAddress,
        subtotalCents,
        lines.map((l) => ({ unitWeightLb: l.unitWeightLb, quantity: l.quantity, productId: l.productId })),
      );
      const best = options[0];
      if (best) {
        shippingResolved = true;
        shippingCents = best.cents;
        shippingOption = best;
      }
    } catch (err) {
      shippingUnavailable = true;
      if (err instanceof ShippingRateUnavailableError) {
        shippingError = err.message;
      } else {
        console.error("[checkout] shipping quote failed:", err);
        shippingError = "We couldn't get a shipping rate for this address right now. Please try again or contact us.";
      }
    }
  }
  // else: delivery selected but address not complete enough to attempt a real quote yet -- stays
  // fully unresolved, with no error (this is a normal, expected mid-form state, not a failure).

  // --- Tax: computable the moment a jurisdiction is known (pickup, or a province selected),
  //     independent of whether shipping itself has resolved -- shipping's own tax is added once a
  //     real shipping cost is confirmed, never guessed or double-counted. ---
  const haveJurisdiction = isPickup || Boolean(body.shippingAddress?.province?.trim() && body.shippingAddress?.country?.trim());
  const taxResult = haveJurisdiction
    ? await (async () => {
        const taxAddress = isPickup ? PICKUP_LOCATION : body.shippingAddress!;
        const { taxCents, breakdown } = await taxProvider.calculate({
          subtotalCents,
          shippingCents: shippingResolved ? (shippingCents ?? 0) : 0,
          shippingAddress: taxAddress,
          isPickup,
        });
        return {
          taxCents,
          taxProvisional: !shippingResolved,
          taxBreakdown: taxBreakdownWithPercent(breakdown, taxAddress.province),
        };
      })()
    : emptyTaxResult();

  const estimatedTotalBeforeShippingCents = taxResult.taxCents === null ? null : subtotalCents + taxResult.taxCents;
  const totalCents = shippingResolved && taxResult.taxCents !== null ? subtotalCents + (shippingCents ?? 0) + taxResult.taxCents : null;

  const response: QuoteResponseBody = {
    lines: lines.map(({ designSnapshot: _designSnapshot, ...rest }) => rest),
    subtotalCents,
    fulfillmentMethod,
    shippingResolved,
    shippingCents,
    shippingOption,
    shippingUnavailable,
    shippingError,
    taxCents: taxResult.taxCents,
    taxProvisional: taxResult.taxProvisional,
    taxBreakdown: taxResult.taxBreakdown,
    totalCents,
    estimatedTotalBeforeShippingCents,
    currency: "CAD",
  };

  return { ok: true, body: response };
}
