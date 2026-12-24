import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { Check, SpinnerGap } from "@phosphor-icons/react/dist/ssr";
import { Container } from "@/components/ui/Container";
import { createAdminClient } from "@/lib/server/supabaseAdmin";
import { buildFileInventory } from "@/lib/admin/fileInventory";
import { checkRateLimit, getClientIp, RATE_LIMITS } from "@/lib/server/rateLimit";

// The reference token is this page's only access control (see the comment below) -- if a search
// engine ever indexed one, the token itself would be discoverable via search, exposing a specific
// customer's order details to anyone who found it. Same noindex posture as /account.
export const metadata: Metadata = {
  robots: { index: false, follow: true },
};

interface OrderLine {
  productName: string;
  quantity: number;
  colourName: string | null;
  customizationType: string | null;
  sizeBreakdown: { size: string; qty: number }[] | null;
}

/**
 * `reference` is a high-entropy, non-sequential token (see generateOrderReference.ts) — it IS the
 * access control for this page, since it reads via the service-role client. Do not add a lookup
 * that also works by internal id, and never list/enumerate orders from this route.
 *
 * SECURITY FIX (2026-12-22): high entropy alone doesn't stop a sustained, unthrottled scripted
 * guesser — this page had no rate limiting at all, unlike every other abuse-sensitive route in
 * this codebase. Added below, same per-IP posture as the API routes.
 */
export default async function OrderConfirmationPage({ params }: { params: Promise<{ reference: string }> }) {
  const { reference } = await params;
  const supabaseAdmin = createAdminClient();

  const rateLimit = await checkRateLimit(
    supabaseAdmin,
    `order-confirmation:${getClientIp(await headers())}`,
    RATE_LIMITS.REFERENCE_LOOKUP.maxCount,
    RATE_LIMITS.REFERENCE_LOOKUP.windowSeconds,
  );
  if (!rateLimit.allowed) {
    return (
      <Container className="max-w-lg py-24 text-center">
        <h1 className="font-display text-2xl font-semibold text-ink-900">Too many requests</h1>
        <p className="mt-3 text-sm text-muted">Please wait a few minutes and try this link again.</p>
      </Container>
    );
  }

  const { data: order } = await supabaseAdmin
    .from("MapleOrder")
    .select(
      "id, reference, status, contactName, contactEmail, shippingAddress, subtotalCents, taxCents, shippingCents, totalCents, currency, fulfillmentStatus, shippingCarrier, trackingNumber",
    )
    .eq("reference", reference)
    .maybeSingle();

  if (!order) {
    return (
      <Container className="max-w-lg py-24 text-center">
        <h1 className="font-display text-2xl font-semibold text-ink-900">Order not found</h1>
        <p className="mt-3 text-sm text-muted">
          We couldn&apos;t find an order with that reference. Double-check the link, or{" "}
          <Link href="/contact" className="underline underline-offset-2">
            contact us
          </Link>{" "}
          if you think this is a mistake.
        </p>
      </Container>
    );
  }

  const { data: lines } = await supabaseAdmin
    .from("MapleOrderLine")
    .select("productName, quantity, colourName, customizationType, sizeBreakdown, designProjectId, designSnapshot")
    .eq("orderId", order.id);

  // Customer-facing: only the composited preview image and the customer's own uploaded original —
  // never the 300dpi production files (print-shop use only), same split as /quote/[reference]/status.
  const inventory = order.status === "PAID" ? await buildFileInventory(supabaseAdmin, lines ?? []) : [];
  const linesWithFiles = inventory.filter((line) => line.preview.length > 0 || line.assets.length > 0);

  const hasCustomDesign = (lines ?? []).some((l) => l.customizationType === "CUSTOM");
  const firstName = order.contactName.split(" ")[0] || order.contactName;
  const address = order.shippingAddress as
    | { city?: string; province?: string; fulfillmentMethod?: "delivery" | "pickup"; pickupLocation?: { label: string; addressLine1: string; addressLine2: string; city: string; province: string; postalCode: string } }
    | null;
  const isPickup = address?.fulfillmentMethod === "pickup";

  if (order.status !== "PAID") {
    return (
      <Container className="max-w-lg py-24 text-center">
        <SpinnerGap className="mx-auto size-8 animate-spin text-muted" weight="bold" />
        <h1 className="mt-4 font-display text-2xl font-semibold text-ink-900">Confirming your payment…</h1>
        <p className="mt-3 text-sm text-muted">
          {order.status === "PAYMENT_FAILED" || order.status === "CANCELLED"
            ? "This order's payment didn't go through. If you were charged, contact us with this reference."
            : "This usually takes just a few seconds. Refresh this page in a moment."}
        </p>
        <p className="mt-4 text-xs text-muted">Order {order.reference}</p>
      </Container>
    );
  }

  return (
    <Container className="max-w-lg py-16 text-center lg:py-24">
      <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-crimson/10 text-crimson">
        <Check className="size-6" weight="bold" />
      </span>
      <h1 className="mt-5 font-display text-2xl font-semibold text-ink-900 lg:text-3xl">Order confirmed</h1>
      <p className="mt-2 text-sm font-semibold text-ink-900">{order.reference}</p>
      <p className="mt-4 text-sm text-muted">
        Thanks, {firstName}. We&apos;ve received your order.
        <br />
        Confirmation sent to {order.contactEmail}.
      </p>
      {isPickup && address?.pickupLocation ? (
        <p className="mt-1 text-sm text-muted">
          Pickup at {address.pickupLocation.label} — {address.pickupLocation.addressLine1}, {address.pickupLocation.city}
        </p>
      ) : (
        address?.city && (
          <p className="mt-1 text-sm text-muted">
            Shipping to {address.city}
            {address.province ? `, ${address.province}` : ""}
          </p>
        )
      )}

      <div className="mt-8 rounded-[24px] bg-white p-6 text-left">
        <ul className="divide-y divide-sand">
          {(lines ?? []).map((line: OrderLine, i: number) => (
            <li key={i} className="flex items-center justify-between py-3 text-sm">
              <span className="text-ink-900">
                {line.productName}
                {line.colourName ? ` (${line.colourName})` : ""} × {line.quantity}
                {line.sizeBreakdown && line.sizeBreakdown.length > 0 && (
                  <> · {line.sizeBreakdown.map((s) => `${s.size} ×${s.qty}`).join(", ")}</>
                )}
              </span>
              {line.customizationType === "CUSTOM" && (
                <span className="text-[10px] font-semibold uppercase tracking-wide text-crimson">Custom</span>
              )}
            </li>
          ))}
        </ul>
        <div className="mt-3 space-y-1 border-t border-sand pt-3 text-sm text-ink-900/70">
          <div className="flex justify-between">
            <span>Subtotal</span>
            <span>${(order.subtotalCents / 100).toFixed(2)}</span>
          </div>
          <div className="flex justify-between">
            <span>{isPickup ? "Pickup" : "Shipping"}</span>
            <span>{order.shippingCents === 0 ? "Free" : `$${(order.shippingCents / 100).toFixed(2)}`}</span>
          </div>
          {/* Only shown once non-zero -- avoids implying tax was charged on orders placed before
              activation, or on any future order where it genuinely doesn't apply (e.g. export). */}
          {order.taxCents > 0 && (
            <div className="flex justify-between">
              <span>Tax</span>
              <span>${(order.taxCents / 100).toFixed(2)}</span>
            </div>
          )}
        </div>
        <div className="mt-2 flex justify-between border-t border-sand pt-3 font-display text-base font-semibold text-ink-900">
          <span>Total paid</span>
          <span>${(order.totalCents / 100).toFixed(2)}</span>
        </div>
      </div>

      {linesWithFiles.length > 0 && (
        <div className="mt-8 rounded-[24px] bg-white p-6 text-left">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">Your files</p>
          <div className="mt-3 space-y-4">
            {linesWithFiles.map((line) => (
              <div key={line.lineIndex}>
                <p className="text-sm font-semibold text-ink-900">{line.productName}</p>
                {line.preview.length > 0 && (
                  <ul className="mt-2 flex flex-wrap gap-3">
                    {line.preview.map((p) =>
                      p.url ? (
                        <li key={p.sideType}>
                          {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed Supabase Storage URL */}
                          <img src={p.url} alt={`${line.productName} — ${p.sideType} preview`} className="h-24 w-24 rounded-xl object-cover" />
                        </li>
                      ) : (
                        <li
                          key={p.sideType}
                          className="flex h-24 w-24 items-center justify-center rounded-xl bg-canvas text-center text-xs text-muted"
                        >
                          Preview temporarily unavailable
                        </li>
                      ),
                    )}
                  </ul>
                )}
                {line.assets.length > 0 && (
                  <ul className="mt-2 space-y-1">
                    {line.assets.map((a, i) => (
                      <li key={`${a.originalFileName}-${i}`}>
                        {a.url ? (
                          <a href={a.url} target="_blank" rel="noreferrer" className="text-sm text-ink-900 underline-offset-2 hover:underline">
                            {a.originalFileName}
                          </a>
                        ) : (
                          <span className="text-sm text-muted">{a.originalFileName} (temporarily unavailable)</span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="mt-8 rounded-[24px] bg-canvas p-6 text-left">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">What happens next</p>
        <ol className="mt-3 space-y-2 text-sm text-ink-900">
          {/* "Design approved" only applies to orders with an actual custom-printed design
              (customizationType "CUSTOM") -- a blank/undecorated order never went through
              Studio's approval step, and claiming it did would be describing a step that never
              happened for this specific order. */}
          {hasCustomDesign && <li>✓ Design approved</li>}
          <li>✓ Payment received</li>
          {/* Driven by the order's REAL fulfillmentStatus column (supabase/migrations/014_order_
              fulfillment_status.sql), not a static always-the-same list -- a step only shows ✓
              once staff have actually recorded it, and the still-ahead steps show as upcoming,
              never implying progress that hasn't really happened. fulfillmentStatus is null only
              for an order paid before this feature existed; treated the same as AWAITING_PRODUCTION. */}
          {(() => {
            const steps: { key: string; label: string }[] = [
              { key: "AWAITING_PRODUCTION", label: "Preparing for production" },
              { key: "IN_PRODUCTION", label: "Printing" },
              { key: isPickup ? "READY_FOR_PICKUP" : "SHIPPED", label: isPickup ? "Ready for pickup" : "Shipped" },
              { key: "COMPLETED", label: isPickup ? "Picked up" : "Delivered" },
            ];
            const statusOrder = ["AWAITING_PRODUCTION", "IN_PRODUCTION", isPickup ? "READY_FOR_PICKUP" : "SHIPPED", "COMPLETED"];
            const currentIndex = statusOrder.indexOf(order.fulfillmentStatus ?? "AWAITING_PRODUCTION");
            return steps.map((step, i) => (
              <li key={step.key} className={i <= currentIndex ? "" : "text-muted"}>
                {i <= currentIndex ? "✓ " : ""}
                {step.label}
                {step.key === "SHIPPED" && i <= currentIndex && (order.trackingNumber || order.shippingCarrier) && (
                  <span className="ml-1 text-muted">
                    — {order.shippingCarrier ?? "carrier not recorded"}
                    {order.trackingNumber ? `, tracking ${order.trackingNumber}` : ""}
                  </span>
                )}
              </li>
            ));
          })()}
        </ol>
      </div>

      <Link href="/shop" className="mt-8 inline-block rounded-full bg-maple-gradient px-6 py-3 text-sm font-semibold text-ink-950">
        Continue shopping
      </Link>
    </Container>
  );
}
