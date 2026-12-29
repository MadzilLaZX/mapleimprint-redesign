"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { WarningCircle, Check, Truck, Storefront, LockSimple } from "@phosphor-icons/react/dist/ssr";
import { AnimatePresence, motion } from "framer-motion";
import { useCart } from "@/components/cart/CartProvider";
import { FieldLabel, FieldError, TextInput, SelectInput, TextArea } from "@/components/ui/Field";
import { OrderSummary, type CheckoutQuote } from "@/components/checkout/OrderSummary";
import { SquarePaymentSection } from "@/components/checkout/payment/SquarePaymentSection";
import { CheckoutDisabledPanel } from "@/components/checkout/payment/CheckoutDisabledPanel";
import { CANADIAN_PROVINCES } from "@/lib/checkout/provinces";
import { PICKUP_LOCATION } from "@/lib/checkout/pickupLocation";
import {
  validateFullName,
  validateEmail,
  validatePhone,
  validateAddressLine1,
  validateCity,
  validateProvince,
  validatePostalCode,
  formatCanadianPostalCode,
  validateOrderNotes,
  ORDER_NOTES_MAX_LENGTH,
} from "@/lib/checkout/validation";
import type { CheckoutCartItemInput } from "@/lib/checkout/priceCartItem";
import { buildShippingQuoteRequestMessage } from "@/components/checkout/shippingQuoteRequestMessage";
import { isEligibleForLocalEstimate } from "@/lib/checkout/localDeliveryEstimate";

const QUOTE_DEBOUNCE_MS = 500;

type FulfillmentMethod = "delivery" | "pickup";

interface ContactState {
  fullName: string;
  email: string;
  phone: string;
}

interface DeliveryState {
  addressLine1: string;
  addressLine2: string;
  city: string;
  province: string;
  postalCode: string;
  country: string;
}

type TouchedMap = Record<string, boolean>;

/** The three high-level steps shown in the progress indicator -- a simplified view over the same
 *  underlying validity checks already used to gate payment, never a second source of truth. */
type StepStatus = "done" | "current" | "upcoming";

function ProgressIndicator({ steps }: { steps: { label: string; status: StepStatus }[] }) {
  return (
    <ol className="mb-6 flex items-center gap-2 sm:gap-3" aria-label="Checkout progress">
      {steps.map((step, i) => (
        <li key={step.label} className="flex flex-1 items-center gap-2 sm:gap-3">
          <div className="flex items-center gap-2">
            <span
              className={`flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold transition-colors ${
                step.status === "done"
                  ? "bg-ink-950 text-white"
                  : step.status === "current"
                    ? "border-2 border-ink-950 text-ink-950"
                    : "border border-sand text-muted"
              }`}
              aria-current={step.status === "current" ? "step" : undefined}
            >
              {step.status === "done" ? <Check className="size-3.5" weight="bold" /> : String(i + 1).padStart(2, "0").slice(-2) || i + 1}
            </span>
            <span className={`text-xs font-semibold uppercase tracking-wide ${step.status === "upcoming" ? "text-muted" : "text-ink-900"}`}>
              {step.label}
            </span>
          </div>
          {i < steps.length - 1 && <span className="h-px flex-1 bg-sand" aria-hidden="true" />}
        </li>
      ))}
    </ol>
  );
}

export function CheckoutClient({ checkoutDisabled = false }: { checkoutDisabled?: boolean } = {}) {
  const { items, clearCart } = useCart();
  const router = useRouter();

  const [contact, setContact] = useState<ContactState>({ fullName: "", email: "", phone: "" });
  // Explicitly selected by the customer, never inferred/defaulted from a failed shipping
  // lookup -- "delivery" is only the initial form state, not a silent fallback for pickup.
  const [fulfillmentMethod, setFulfillmentMethod] = useState<FulfillmentMethod>("delivery");
  const [delivery, setDelivery] = useState<DeliveryState>({
    addressLine1: "",
    addressLine2: "",
    city: "",
    province: "",
    postalCode: "",
    country: "CA",
  });
  const [touched, setTouched] = useState<TouchedMap>({});
  const [orderNotes, setOrderNotes] = useState("");
  const orderNotesError = validateOrderNotes(orderNotes);

  const [quote, setQuote] = useState<CheckoutQuote | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  // A genuine request-level failure (network error, malformed body, unresolved cart items) --
  // distinct from a resolved quote whose shipping simply isn't confirmed yet (see `quote.shippingUnavailable` below).
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [unresolvedItems, setUnresolvedItems] = useState<{ cartItemId: string; reason: string }[]>([]);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const formTopRef = useRef<HTMLDivElement>(null);
  // Round 5B Section 08: payment success clears the cart, then navigates to the confirmation
  // page -- but router.push() doesn't unmount this component synchronously, so a render lands
  // in between with items=[] and nothing else distinguishing it from a genuinely empty cart,
  // flashing "Your cart is empty" for a frame before the confirmation page takes over. Setting
  // this alongside clearCart() in the same handler relies on React's batching to land both
  // updates in one render, so there's never a render with items=[] and this still false.
  const [justCompletedCheckout, setJustCompletedCheckout] = useState(false);

  const contactErrors = {
    fullName: validateFullName(contact.fullName),
    email: validateEmail(contact.email),
    phone: validatePhone(contact.phone),
  };
  const deliveryErrors = {
    addressLine1: validateAddressLine1(delivery.addressLine1),
    city: validateCity(delivery.city),
    province: validateProvince(delivery.province),
    postalCode: validatePostalCode(delivery.postalCode, delivery.country),
  };
  const contactValid = Object.values(contactErrors).every((e) => e === null);
  // Pickup customers are never asked to fill in the delivery fields at all, so those fields'
  // validity is simply irrelevant to whether payment can show -- not bypassed as a side effect of
  // a shipping failure, but because there is no delivery address to validate for this method.
  const deliveryValid = fulfillmentMethod === "pickup" || Object.values(deliveryErrors).every((e) => e === null);
  const shippingConfirmed = quote?.shippingResolved ?? false;
  const canShowPayment =
    contactValid && deliveryValid && orderNotesError === null && unresolvedItems.length === 0 && shippingConfirmed && quote?.totalCents != null;

  // Ordered field list used both for the required-field legend's semantics and for "Continue to
  // payment"'s scroll-to-first-incomplete-field behaviour -- one list, not duplicated logic.
  const orderedRequiredFields: { id: string; error: string | null }[] = [
    { id: "fullName", error: contactErrors.fullName },
    { id: "email", error: contactErrors.email },
    { id: "phone", error: contactErrors.phone },
    ...(fulfillmentMethod === "delivery"
      ? [
          { id: "addressLine1", error: deliveryErrors.addressLine1 },
          { id: "city", error: deliveryErrors.city },
          { id: "province", error: deliveryErrors.province },
          { id: "postalCode", error: deliveryErrors.postalCode },
        ]
      : []),
  ];

  // Phase 3's dynamic status message -- one specific sentence naming exactly what's left, rather
  // than a generic "please complete the form."
  const statusMessage = !contactValid
    ? "Complete your contact information."
    : fulfillmentMethod === "delivery" && !deliveryValid
      ? "Enter your delivery address."
      : unresolvedItems.length > 0
        ? "Resolve the items flagged in your cart."
        : !shippingConfirmed
          ? quote?.shippingUnavailable
            ? "We couldn't confirm a shipping cost — request a quote below."
            : "Confirm your shipping cost."
          : "Ready for payment.";

  const progressSteps: { label: string; status: StepStatus }[] = [
    { label: "Contact", status: contactValid ? "done" : "current" },
    {
      label: "Delivery",
      status: !contactValid ? "upcoming" : deliveryValid ? "done" : "current",
    },
    {
      label: "Payment",
      status: canShowPayment ? "done" : contactValid && deliveryValid ? "current" : "upcoming",
    },
  ];

  function markTouched(field: string) {
    setTouched((t) => ({ ...t, [field]: true }));
  }
  function shown(field: string, error: string | null) {
    return touched[field] ? error : null;
  }

  function handleContinueToPayment() {
    const firstIncomplete = orderedRequiredFields.find((f) => f.error !== null);
    if (!firstIncomplete) return;
    setTouched((t) => ({ ...t, ...Object.fromEntries(orderedRequiredFields.map((f) => [f.id, true])) }));
    const el = document.getElementById(firstIncomplete.id);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    el?.focus();
  }

  const quoteItems: CheckoutCartItemInput[] = useMemo(
    () =>
      items.map((i) => ({
        id: i.id,
        name: i.name,
        categorySlug: i.categorySlug,
        categoryName: i.categoryName,
        quantity: i.quantity,
        colourName: i.colourName,
        sizeBreakdown: i.sizeBreakdown,
        customizationType: i.customizationType,
        designProjectId: i.designProjectId,
        designFrozenRevision: i.designFrozenRevision,
        productSlug: i.productSlug,
        subcategorySlug: i.subcategorySlug,
      })),
    [items],
  );

  // Only meaningful while quote?.shippingUnavailable is true (see render below) -- built eagerly
  // anyway since it's cheap and purely derived from state already in scope, no extra fetch.
  const shippingQuoteRequestUrl = useMemo(() => {
    const message = buildShippingQuoteRequestMessage(
      items.map((i) => ({ name: i.name, quantity: i.quantity, colourName: i.colourName ?? null })),
      delivery,
    );
    return `/contact?type=general&message=${encodeURIComponent(message)}`;
  }, [items, delivery]);

  // Phase 4's Ottawa/Gatineau provisional local-delivery estimate -- see
  // localDeliveryEstimate.ts for why this is false for every real cart today (LOCAL_DELIVERY_ESTIMATE
  // is unset, so isEligibleForLocalEstimate() short-circuits to false before even looking at the
  // arguments below). CartItem carries no client-side weight/bundle-type field (those only exist
  // server-side, on PricedCartLine, after a real quote resolves) -- passing a real weight/bundle
  // flag through from here would need threading /api/checkout/quote's own `lines` response back
  // into this check, which is only worth building once a real estimate range actually exists to
  // gate. Until then this intentionally never reports a false positive (weight: null always fails
  // closed, isBundle: false is the permissive default) precisely because the outer null check
  // already makes the result false regardless.
  const showLocalEstimate = useMemo(
    () =>
      isEligibleForLocalEstimate(
        fulfillmentMethod,
        delivery.city,
        delivery.province,
        items.map((i) => ({ quantity: i.quantity, isBundle: false })),
        null,
      ),
    [fulfillmentMethod, delivery.city, delivery.province, items],
  );

  // Fires as soon as the cart has priceable items -- subtotal needs no address at all. Tax
  // becomes available the moment a province is known; shipping/final total only once a real
  // carrier rate (or pickup) is confirmed. See /api/checkout/quote's own header for the full
  // progressive-resolution design this mirrors.
  useEffect(() => {
    if (quoteItems.length === 0) return;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      setQuoteLoading(true);
      fetch("/api/checkout/quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: quoteItems,
          fulfillmentMethod,
          ...(fulfillmentMethod === "delivery"
            ? {
                shippingAddress: {
                  name: contact.fullName,
                  province: delivery.province,
                  country: delivery.country,
                  postalCode: delivery.postalCode,
                  addressLine1: delivery.addressLine1,
                  city: delivery.city,
                },
              }
            : {}),
        }),
      })
        .then(async (res) => {
          const data = await res.json();
          if (!res.ok) {
            if (data.unresolvedItems) {
              setUnresolvedItems(data.unresolvedItems);
              setQuote(null);
              setQuoteError(null);
            } else {
              setQuoteError(data.error ?? "Couldn't calculate your total.");
              setQuote(null);
            }
            return;
          }
          setUnresolvedItems([]);
          setQuoteError(null);
          setQuote(data);
        })
        .catch(() => {
          setQuoteError("Couldn't calculate your total. Check your connection and try again.");
        })
        .finally(() => setQuoteLoading(false));
    }, QUOTE_DEBOUNCE_MS);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
    // Only the fields that actually affect tax/shipping should retrigger the quote -- re-running
    // on every keystroke elsewhere (e.g. phone) would spam the endpoint for no reason.
  }, [quoteItems, fulfillmentMethod, contact.fullName, delivery.addressLine1, delivery.city, delivery.province, delivery.country, delivery.postalCode]);

  if (items.length === 0 && !justCompletedCheckout) {
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-lg flex-col items-center justify-center px-6 text-center">
        <h1 className="font-display text-2xl font-semibold text-ink-900">Your cart is empty</h1>
        <p className="mt-3 text-sm text-muted">Add something to your cart before checking out.</p>
        <Link href="/shop" className="mt-6 rounded-full bg-maple-gradient px-6 py-3 text-sm font-semibold text-ink-950">
          Browse products
        </Link>
      </div>
    );
  }

  const shippingUnavailable = quote?.shippingUnavailable ?? false;

  return (
    <div className="mx-auto max-w-6xl px-6 py-8 lg:py-12" ref={formTopRef}>
      <h1 className="font-display text-2xl font-semibold text-ink-900 lg:text-3xl">Checkout</h1>

      {unresolvedItems.length > 0 && (
        <div className="mt-4 flex items-start gap-2 rounded-2xl bg-crimson/10 px-4 py-3 text-sm text-crimson">
          <WarningCircle className="mt-0.5 size-4 shrink-0" weight="bold" />
          <div>
            <p className="font-semibold">Some items in your cart aren&apos;t ready for checkout yet.</p>
            <p className="mt-0.5">
              <Link href="/cart" className="underline underline-offset-2">
                Go back to your cart
              </Link>{" "}
              to remove or resolve them before continuing.
            </p>
          </div>
        </div>
      )}

      <ProgressIndicator steps={progressSteps} />

      <div className="grid gap-8 lg:grid-cols-[60%_1fr]">
        <div className="order-2 space-y-6 lg:order-1">
          <p className="text-xs text-muted">
            <span className="text-crimson" aria-hidden="true">
              *
            </span>{" "}
            Required fields
          </p>

          {/* Contact */}
          <section className="rounded-[24px] bg-white p-6">
            <h2 className="font-display text-sm font-semibold uppercase tracking-wide text-muted">Contact</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <FieldLabel htmlFor="fullName" required>
                  Full name
                </FieldLabel>
                <TextInput
                  id="fullName"
                  autoComplete="name"
                  required
                  aria-required="true"
                  value={contact.fullName}
                  onChange={(e) => setContact((c) => ({ ...c, fullName: e.target.value }))}
                  onBlur={() => markTouched("fullName")}
                />
                <FieldError>{shown("fullName", contactErrors.fullName) ?? undefined}</FieldError>
              </div>
              <div>
                <FieldLabel htmlFor="email" required>
                  Email
                </FieldLabel>
                <TextInput
                  id="email"
                  type="email"
                  autoComplete="email"
                  required
                  aria-required="true"
                  value={contact.email}
                  onChange={(e) => setContact((c) => ({ ...c, email: e.target.value }))}
                  onBlur={() => markTouched("email")}
                />
                <FieldError>{shown("email", contactErrors.email) ?? undefined}</FieldError>
              </div>
              <div>
                <FieldLabel htmlFor="phone" required>
                  Phone
                </FieldLabel>
                <TextInput
                  id="phone"
                  type="tel"
                  autoComplete="tel"
                  required
                  aria-required="true"
                  value={contact.phone}
                  onChange={(e) => setContact((c) => ({ ...c, phone: e.target.value }))}
                  onBlur={() => markTouched("phone")}
                />
                <FieldError>{shown("phone", contactErrors.phone) ?? undefined}</FieldError>
              </div>
            </div>
          </section>

          {/* Fulfillment method -- explicitly selected, never auto-substituted for a failed
              shipping lookup. Delivery is only the initial default, not a fallback. */}
          <section className="rounded-[24px] bg-white p-6">
            <h2 className="font-display text-sm font-semibold uppercase tracking-wide text-muted">How would you like to get your order?</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setFulfillmentMethod("delivery")}
                aria-pressed={fulfillmentMethod === "delivery"}
                className={`flex items-start gap-3 rounded-2xl border p-4 text-left transition-colors ${
                  fulfillmentMethod === "delivery" ? "border-ink-900 bg-canvas" : "border-sand hover:bg-canvas/60"
                }`}
              >
                <Truck className="mt-0.5 size-5 shrink-0 text-ink-900" weight="bold" />
                <span>
                  <span className="block text-sm font-semibold text-ink-900">Ship to Address</span>
                  <span className="mt-0.5 block text-xs text-muted">Delivered by courier to your address.</span>
                </span>
                {fulfillmentMethod === "delivery" && <Check className="ml-auto size-4 shrink-0 text-ink-900" weight="bold" />}
              </button>
              <button
                type="button"
                onClick={() => setFulfillmentMethod("pickup")}
                aria-pressed={fulfillmentMethod === "pickup"}
                className={`flex items-start gap-3 rounded-2xl border p-4 text-left transition-colors ${
                  fulfillmentMethod === "pickup" ? "border-ink-900 bg-canvas" : "border-sand hover:bg-canvas/60"
                }`}
              >
                <Storefront className="mt-0.5 size-5 shrink-0 text-ink-900" weight="bold" />
                <span>
                  <span className="block text-sm font-semibold text-ink-900">Free Local Pickup — Ottawa</span>
                  <span className="mt-0.5 block text-xs text-muted">Collect your order at our Ottawa location.</span>
                </span>
                {fulfillmentMethod === "pickup" && <Check className="ml-auto size-4 shrink-0 text-ink-900" weight="bold" />}
              </button>
            </div>
          </section>

          {fulfillmentMethod === "delivery" ? (
            /* Delivery */
            <section className="rounded-[24px] bg-white p-6">
              <h2 className="font-display text-sm font-semibold uppercase tracking-wide text-muted">Delivery</h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <FieldLabel htmlFor="addressLine1" required>
                    Address
                  </FieldLabel>
                  <TextInput
                    id="addressLine1"
                    autoComplete="address-line1"
                    required
                    aria-required="true"
                    value={delivery.addressLine1}
                    onChange={(e) => setDelivery((d) => ({ ...d, addressLine1: e.target.value }))}
                    onBlur={() => markTouched("addressLine1")}
                  />
                  <FieldError>{shown("addressLine1", deliveryErrors.addressLine1) ?? undefined}</FieldError>
                </div>
                <div className="sm:col-span-2">
                  <FieldLabel htmlFor="addressLine2" optional>
                    Apartment / Unit
                  </FieldLabel>
                  <TextInput
                    id="addressLine2"
                    autoComplete="address-line2"
                    value={delivery.addressLine2}
                    onChange={(e) => setDelivery((d) => ({ ...d, addressLine2: e.target.value }))}
                  />
                </div>
                <div>
                  <FieldLabel htmlFor="city" required>
                    City
                  </FieldLabel>
                  <TextInput
                    id="city"
                    autoComplete="address-level2"
                    required
                    aria-required="true"
                    value={delivery.city}
                    onChange={(e) => setDelivery((d) => ({ ...d, city: e.target.value }))}
                    onBlur={() => markTouched("city")}
                  />
                  <FieldError>{shown("city", deliveryErrors.city) ?? undefined}</FieldError>
                </div>
                <div>
                  <FieldLabel htmlFor="province" required>
                    Province
                  </FieldLabel>
                  <SelectInput
                    id="province"
                    autoComplete="address-level1"
                    required
                    aria-required="true"
                    value={delivery.province}
                    onChange={(e) => setDelivery((d) => ({ ...d, province: e.target.value }))}
                    onBlur={() => markTouched("province")}
                  >
                    <option value="">Select…</option>
                    {CANADIAN_PROVINCES.map((p) => (
                      <option key={p.value} value={p.value}>
                        {p.label}
                      </option>
                    ))}
                  </SelectInput>
                  <FieldError>{shown("province", deliveryErrors.province) ?? undefined}</FieldError>
                </div>
                <div>
                  <FieldLabel htmlFor="postalCode" required>
                    Postal code
                  </FieldLabel>
                  <TextInput
                    id="postalCode"
                    autoComplete="postal-code"
                    required
                    aria-required="true"
                    value={delivery.postalCode}
                    onChange={(e) => setDelivery((d) => ({ ...d, postalCode: formatCanadianPostalCode(e.target.value) }))}
                    onBlur={() => markTouched("postalCode")}
                  />
                  <FieldError>{shown("postalCode", deliveryErrors.postalCode) ?? undefined}</FieldError>
                </div>
                <div>
                  <FieldLabel htmlFor="country" required>
                    Country
                  </FieldLabel>
                  {/* Canada-only for now (see shippingProvider.ts) — a real field, not hardcoded
                      logic, so more countries is a config change once Maple approves shipping there. */}
                  <SelectInput id="country" autoComplete="country" value={delivery.country} disabled>
                    <option value="CA">Canada</option>
                  </SelectInput>
                </div>
              </div>
            </section>
          ) : (
            /* Pickup -- the confirmed location and real, already-public business hours
                (pickupLocation.ts), never a typed delivery address. */
            <section className="rounded-[24px] bg-white p-6">
              <h2 className="font-display text-sm font-semibold uppercase tracking-wide text-muted">Pickup details</h2>
              <div className="mt-4 rounded-2xl bg-canvas p-4">
                <p className="text-sm font-semibold text-ink-900">{PICKUP_LOCATION.label}</p>
                <p className="mt-1 text-sm text-muted">
                  {PICKUP_LOCATION.addressLine1}, {PICKUP_LOCATION.addressLine2}
                  <br />
                  {PICKUP_LOCATION.city}, {PICKUP_LOCATION.province} {PICKUP_LOCATION.postalCode}
                </p>
                <ul className="mt-3 space-y-0.5 text-xs text-muted">
                  {PICKUP_LOCATION.hours.map((h) => (
                    <li key={h.days}>
                      {h.days}: {h.time}
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-xs text-muted">
                  We&apos;ll email {contact.email || "you"} when your order is ready for collection.
                </p>
              </div>
            </section>
          )}

          {/* Order notes -- entirely optional delivery/handling preference (e.g. "leave at the back
              door"). Never used to collect payment details: plain text only, never read by the
              payment call. */}
          <section className="rounded-[24px] bg-white p-6">
            <FieldLabel htmlFor="orderNotes">Order notes (optional)</FieldLabel>
            <TextArea
              id="orderNotes"
              value={orderNotes}
              onChange={(e) => setOrderNotes(e.target.value)}
              placeholder="e.g. Please leave at the back door, or call on arrival."
              maxLength={ORDER_NOTES_MAX_LENGTH}
              aria-describedby="orderNotes-count"
            />
            <div className="mt-1 flex items-center justify-between">
              <FieldError>{orderNotesError ?? undefined}</FieldError>
              <span id="orderNotes-count" className="text-xs text-muted">
                {orderNotes.length}/{ORDER_NOTES_MAX_LENGTH}
              </span>
            </div>
          </section>

          {/* Payment -- always visible from the start (Phase 3), never a section that only
              appears once ready. Shows a premium placeholder with a live status message until
              every requirement above is satisfied, then smoothly reveals the real Square form. */}
          <section className="rounded-[24px] bg-white p-6 transition-opacity">
            <h2 className="font-display text-sm font-semibold uppercase tracking-wide text-muted">Payment</h2>
            <AnimatePresence mode="wait">
              {checkoutDisabled ? (
                // Shown immediately, before the customer fills in anything further -- no reason to
                // make them complete the whole form and click Pay just to discover this. The exact
                // same panel SquarePaymentSection falls back to on a real payment attempt (kept in
                // sync by both reading the one CHECKOUT_DISABLED flag) shows here proactively,
                // using whatever cart items the quote step has already resolved.
                <motion.div key="disabled" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }} className="mt-4">
                  <CheckoutDisabledPanel items={quoteItems} />
                </motion.div>
              ) : canShowPayment && quote ? (
                <motion.div
                  key="ready"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                  className="mt-4"
                >
                  <SquarePaymentSection
                    totalCents={quote.totalCents!}
                    payload={{
                      items: quoteItems,
                      contact,
                      fulfillmentMethod,
                      orderNotes: orderNotes.trim() || undefined,
                      ...(fulfillmentMethod === "delivery" ? { shippingAddress: delivery } : {}),
                    }}
                    onSuccess={(orderReference) => {
                      setJustCompletedCheckout(true);
                      clearCart();
                      router.push(`/order/${orderReference}/confirmation`);
                    }}
                  />
                </motion.div>
              ) : (
                <motion.div
                  key="pending"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.2 }}
                  className="mt-4 flex flex-col items-center gap-3 rounded-2xl border border-dashed border-sand bg-canvas/50 px-6 py-8 text-center"
                >
                  <LockSimple className="size-6 text-ink-900/40" weight="bold" />
                  <p className="text-sm font-semibold text-ink-900">Secure payment</p>
                  <p className="text-sm text-muted" aria-live="polite">
                    {statusMessage === "Ready for payment." ? "Finishing up your total…" : statusMessage}
                  </p>
                  <button
                    type="button"
                    onClick={handleContinueToPayment}
                    className="mt-1 rounded-full bg-ink-950 px-5 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90"
                  >
                    Continue to payment
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </section>

          {quoteError && shippingUnavailable && (
            <div className="flex items-start gap-2 rounded-2xl bg-crimson/10 px-4 py-3 text-sm text-crimson">
              <WarningCircle className="mt-0.5 size-4 shrink-0" weight="bold" />
              <div>
                <p className="font-semibold">{quoteError}</p>
                <p className="mt-1 text-ink-900/70">
                  We never guess a shipping price — a real carrier rate couldn&apos;t be calculated for this
                  order. Request a shipping quote instead and we&apos;ll confirm it manually.
                </p>
                <Link
                  href={shippingQuoteRequestUrl}
                  className="mt-3 inline-flex items-center justify-center rounded-full bg-ink-950 px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
                >
                  Request a Shipping Quote
                </Link>
              </div>
            </div>
          )}
          {!quoteError && shippingUnavailable && deliveryValid && (
            <div className="flex items-start gap-2 rounded-2xl bg-crimson/10 px-4 py-3 text-sm text-crimson">
              <WarningCircle className="mt-0.5 size-4 shrink-0" weight="bold" />
              <div>
                <p className="font-semibold">We couldn&apos;t confirm a shipping cost for this address.</p>
                <p className="mt-1 text-ink-900/70">
                  We never guess a shipping price — a real carrier rate couldn&apos;t be calculated for this
                  order. Request a shipping quote instead and we&apos;ll confirm it manually.
                </p>
                <Link
                  href={shippingQuoteRequestUrl}
                  className="mt-3 inline-flex items-center justify-center rounded-full bg-ink-950 px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
                >
                  Request a Shipping Quote
                </Link>
              </div>
            </div>
          )}
          {quoteError && !shippingUnavailable && (
            <p className="flex items-center gap-1.5 text-sm text-crimson">
              <WarningCircle className="size-4" weight="bold" />
              {quoteError}
            </p>
          )}
        </div>

        <div className="order-1 lg:order-2">
          <OrderSummary
            items={items}
            quote={quote}
            quoteLoading={quoteLoading}
            quoteFailed={Boolean(quoteError) && !unresolvedItems.length}
            showLocalEstimate={showLocalEstimate}
          />
        </div>
      </div>
    </div>
  );
}
