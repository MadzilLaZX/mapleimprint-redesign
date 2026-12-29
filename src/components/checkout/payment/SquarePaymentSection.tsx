"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Script from "next/script";
import { WarningCircle } from "@phosphor-icons/react/dist/ssr";
import type { CheckoutCartItemInput } from "@/lib/checkout/priceCartItem";
import { ExpressCheckoutButtons } from "@/components/checkout/payment/ExpressCheckoutButtons";
import { CheckoutDisabledPanel } from "@/components/checkout/payment/CheckoutDisabledPanel";
import { CHECKOUT_DISABLED_MESSAGE } from "@/lib/checkout/checkoutKillSwitch";
import { PICKUP_LOCATION } from "@/lib/checkout/pickupLocation";

const ENVIRONMENT = process.env.NEXT_PUBLIC_SQUARE_ENVIRONMENT === "production" ? "production" : "sandbox";
const SQUARE_JS_SRC =
  ENVIRONMENT === "production" ? "https://web.squarecdn.com/v1/square.js" : "https://sandbox.web.squarecdn.com/v1/square.js";

interface PayPayload {
  items: CheckoutCartItemInput[];
  contact: { fullName: string; email: string; phone: string };
  /** Absent for pickup -- a pickup order has no delivery address to pass through. */
  shippingAddress?: {
    addressLine1: string;
    addressLine2?: string;
    city: string;
    province: string;
    postalCode: string;
    country: string;
  };
  fulfillmentMethod: "delivery" | "pickup";
  /** Optional free-text delivery/handling note -- plain text only, never used for payment. */
  orderNotes?: string;
}

export function SquarePaymentSection({
  totalCents,
  payload,
  onSuccess,
}: {
  totalCents: number;
  payload: PayPayload;
  onSuccess: (orderReference: string) => void;
}) {
  const [sdkReady, setSdkReady] = useState(false);
  const [payments, setPayments] = useState<SquarePayments | null>(null);
  const [cardReady, setCardReady] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cardRef = useRef<SquareCard | null>(null);
  // Mirrors `submitting` but updates synchronously, unlike React state (which only takes effect
  // after a render commit -- too late to stop a second click dispatched in the same browser task,
  // before React has re-rendered the disabled button). This is the actual double-submit guard;
  // `submitting` state remains purely for UI (disabling the button, loading copy). Found via a
  // real CI run of squarePaymentMock.spec.ts's double-click test still timing out even after
  // moving setSubmitting(true) earlier (Round 5C Directive Phase 1, checkout-isolated.yml).
  const submittingRef = useRef(false);
  const idempotencyKeyRef = useRef<string>(crypto.randomUUID());
  // Stable for this whole checkout session -- unlike idempotencyKeyRef above, deliberately NEVER
  // reassigned on failure/retry (see docs/payment-idempotency-design.md). This is what lets the
  // server recognize "this is the same checkout attempt retrying" even though the Square source
  // token and idempotencyKey are necessarily different on every retry.
  const checkoutAttemptIdRef = useRef<string>(crypto.randomUUID());

  useEffect(() => {
    if (!sdkReady || payments) return;
    // Deferred a tick so this stays an async continuation rather than a synchronous setState
    // directly in the effect body (see the identical pattern in CheckoutClient's quote effect).
    const timer = setTimeout(() => {
      const appId = process.env.NEXT_PUBLIC_SQUARE_APPLICATION_ID;
      const locationId = process.env.NEXT_PUBLIC_SQUARE_LOCATION_ID;
      if (!window.Square || !appId || !locationId) {
        setError("Payment isn't available right now. Please try again later.");
        return;
      }
      setPayments(window.Square.payments(appId, locationId));
    }, 0);
    return () => clearTimeout(timer);
  }, [sdkReady, payments]);

  useEffect(() => {
    if (!payments || cardRef.current) return;
    let cancelled = false;

    payments
      // No postalCode seed here, for either fulfillment method -- found live during UAT: Square's
      // `card({ postalCode })` option doesn't pre-fill an editable hint the customer can correct,
      // it DISABLES the zip field and asserts that exact value is the cardholder's real billing
      // postal code. Seeding it with the pickup location's own address (which isn't the
      // customer's billing zip at all) left the field disabled and failing Square's own
      // validation, blocking every pickup order's payment with no way to proceed. The same
      // mechanism would also silently assert the wrong billing zip for a delivery customer whose
      // billing address differs from their shipping address. Leaving this unset gives Square's own
      // default empty, editable, required zip field -- the customer enters their real billing
      // postal code, same as any other online checkout.
      .card()
      .then((card) => card.attach("#square-card-container").then(() => card))
      .then((card) => {
        if (cancelled) {
          card.destroy().catch(() => {});
          return;
        }
        cardRef.current = card;
        setCardReady(true);
      })
      .catch((err) => {
        console.error("[checkout] Square card setup failed:", err);
        setError("Couldn't load the payment form. Please refresh and try again.");
      });

    return () => {
      cancelled = true;
    };
  }, [payments]);

  useEffect(
    () => () => {
      cardRef.current?.destroy().catch(() => {});
    },
    [],
  );

  // Shared by the Card "Pay" button and both express-wallet buttons — the server doesn't care
  // which method produced the token, it only ever sees a sourceId + sourceType.
  const submitToken = useCallback(
    async (token: string, sourceType: "CARD" | "APPLE_PAY" | "GOOGLE_PAY") => {
      submittingRef.current = true;
      setSubmitting(true);
      setError(null);
      try {
        const res = await fetch("/api/checkout/pay", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...payload,
            sourceId: token,
            sourceType,
            idempotencyKey: idempotencyKeyRef.current,
            checkoutAttemptId: checkoutAttemptIdRef.current,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          // A fresh idempotency key for the NEXT attempt — reusing this one with a changed
          // request would conflict with Square's idempotency contract on retry.
          idempotencyKeyRef.current = crypto.randomUUID();
          setError(data.error ?? "Your payment didn't go through. Please try again.");
          submittingRef.current = false;
          setSubmitting(false);
          return;
        }
        onSuccess(data.orderReference);
      } catch {
        idempotencyKeyRef.current = crypto.randomUUID();
        setError("Couldn't reach the payment server. Check your connection and try again.");
        submittingRef.current = false;
        setSubmitting(false);
      }
    },
    [payload, onSuccess],
  );

  async function handleCardPay() {
    // submittingRef (not the `submitting` state) is the real guard -- a ref mutation is visible
    // immediately to any handler invoked afterward, even within the same browser task, before
    // React has re-rendered the disabled button. `submitting` state only updates on the next
    // render and was proven insufficient by a real CI run of squarePaymentMock.spec.ts's
    // double-click test still timing out even after moving setSubmitting(true) earlier (Round 5C
    // Directive Phase 1, checkout-isolated.yml).
    if (!cardRef.current || submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    const [givenName, ...familyNameParts] = payload.contact.fullName.trim().split(/\s+/);
    const tokenResult = await cardRef.current.tokenize({
      amount: (totalCents / 100).toFixed(2),
      currencyCode: "CAD",
      intent: "CHARGE",
      // Both required by Square's tokenize() (see the ambient type's comment) — this is a
      // customer typing their own card into a checkout form, never merchant-keyed-in.
      customerInitiated: true,
      sellerKeyedIn: false,
      billingContact: {
        givenName,
        familyName: familyNameParts.join(" ") || undefined,
        email: payload.contact.email,
        phone: payload.contact.phone,
        // Pickup has no customer-entered address to use for AVS -- falls back to the pickup
        // location's own real, confirmed address rather than dropping AVS data entirely or
        // inventing a billing address field this checkout has never collected.
        addressLines: [
          payload.shippingAddress?.addressLine1 ?? PICKUP_LOCATION.addressLine1,
          payload.shippingAddress?.addressLine2 ?? PICKUP_LOCATION.addressLine2,
        ].filter((line): line is string => Boolean(line)),
        city: payload.shippingAddress?.city ?? PICKUP_LOCATION.city,
        state: payload.shippingAddress?.province ?? PICKUP_LOCATION.province,
        countryCode: payload.shippingAddress?.country ?? PICKUP_LOCATION.country,
        postalCode: payload.shippingAddress?.postalCode ?? PICKUP_LOCATION.postalCode,
      },
    });
    if (tokenResult.status !== "OK" || !tokenResult.token) {
      setError(tokenResult.errors?.[0]?.message ?? "Couldn't process your card. Check the details and try again.");
      submittingRef.current = false;
      setSubmitting(false);
      return;
    }
    await submitToken(tokenResult.token, "CARD");
  }

  return (
    <div>
      <Script src={SQUARE_JS_SRC} strategy="afterInteractive" onLoad={() => setSdkReady(true)} />

      {payments && (
        <ExpressCheckoutButtons
          payments={payments}
          totalCents={totalCents}
          disabled={submitting}
          onToken={(token, sourceType) => {
            submitToken(token, sourceType);
          }}
        />
      )}

      <div id="square-card-container" className="min-h-[90px] rounded-2xl border border-sand p-4" />
      {!cardReady && !error && <p className="mt-2 text-xs text-muted">Loading payment form…</p>}

      {error && error === CHECKOUT_DISABLED_MESSAGE ? (
        <CheckoutDisabledPanel items={payload.items} />
      ) : (
        error && (
          <p className="mt-3 flex items-start gap-1.5 text-sm text-crimson" role="alert" aria-live="assertive">
            <WarningCircle className="mt-0.5 size-4 shrink-0" weight="bold" />
            {error}
          </p>
        )
      )}

      <button
        type="button"
        disabled={!cardReady || submitting}
        onClick={handleCardPay}
        aria-live="polite"
        className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-maple-gradient px-6 py-3.5 text-sm font-semibold text-ink-950 transition-opacity disabled:cursor-not-allowed disabled:opacity-50"
      >
        {submitting ? "Processing…" : `Pay $${(totalCents / 100).toFixed(2)}`}
      </button>
    </div>
  );
}
