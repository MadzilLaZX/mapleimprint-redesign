import Link from "next/link";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/server/supabaseAdmin";
import { buildFileInventory } from "@/lib/admin/fileInventory";
import { LineFileCard } from "@/components/admin/LineFileCard";
import { OrderFulfillmentControl } from "@/components/admin/OrderFulfillmentControl";
import type { FulfillmentStatus } from "@/lib/checkout/orderFulfillment";
import { findStoredShippingQuoteForOrder, chitChatsTrackingUrl } from "@/lib/checkout/chitChatsStoredQuoteLookup";
import { postageTypeFromServiceCode } from "@/lib/checkout/chitChatsPostagePurchase";
import { PostagePurchaseControl } from "@/components/admin/PostagePurchaseControl";

export default async function AdminOrderDetailPage({ params }: { params: Promise<{ reference: string }> }) {
  const { reference } = await params;
  const supabaseAdmin = createAdminClient();

  const { data: order } = await supabaseAdmin
    .from("MapleOrder")
    .select(
      "id, reference, status, contactName, contactEmail, contactPhone, shippingAddress, subtotalCents, taxCents, shippingCents, totalCents, refundedCents, currency, createdAt, fulfillmentStatus, shippingCarrier, trackingNumber, orderNotes",
    )
    .eq("reference", reference)
    .maybeSingle();

  if (!order) notFound();

  // Round 6 Phase 8: this select does NOT yet request supplierCode/supplierName/
  // supplierProductReference/supplierSku -- those columns don't exist in any live database today
  // (migration 029_order_line_supplier_reference.sql is prepared, not applied). Add them here,
  // and pass a real supplierInfo prop to LineFileCard below, in the same change that applies 029
  // -- see that migration's own header and LineFileCard's SupplierInfo doc comment.
  const { data: lines } = await supabaseAdmin
    .from("MapleOrderLine")
    .select("productName, categorySlug, colourName, quantity, sizeBreakdown, customizationType, designProjectId, designSnapshot")
    .eq("orderId", order.id);

  const inventory = await buildFileInventory(supabaseAdmin, lines ?? []);
  const address = order.shippingAddress as
    | {
        addressLine1?: string;
        city?: string;
        province?: string;
        postalCode?: string;
        fulfillmentMethod?: "delivery" | "pickup";
        pickupLocation?: { label: string; addressLine1: string; addressLine2: string; city: string; province: string; postalCode: string };
      }
    | null;
  const isPickup = address?.fulfillmentMethod === "pickup";
  const storedQuote = isPickup ? null : await findStoredShippingQuoteForOrder(supabaseAdmin, order);

  return (
    <div>
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold text-ink-900">Order {order.reference}</h1>
          <p className="mt-1 text-sm text-muted">
            {order.contactName} · {order.contactEmail}
            {order.contactPhone ? ` · ${order.contactPhone}` : ""}
          </p>
          {isPickup && address?.pickupLocation ? (
            <p className="mt-1 text-sm font-semibold text-ink-900">
              🏬 Pickup — {address.pickupLocation.label}, {address.pickupLocation.addressLine1}, {address.pickupLocation.city}
            </p>
          ) : (
            address?.city && (
              <p className="mt-1 text-sm text-muted">
                {/* addressLine1, not the previous "line1" -- that key was never actually written
                    by /api/checkout/pay (which stores DeliveryAddressInput's addressLine1), so
                    this line always rendered without a street address for every real order. */}
                Shipping to {address.addressLine1 ? `${address.addressLine1}, ` : ""}
                {address.city}
                {address.province ? `, ${address.province}` : ""} {address.postalCode ?? ""}
              </p>
            )
          )}
        </div>
        <div className="text-right">
          <span className="rounded-full bg-sand px-3 py-1 text-xs font-semibold uppercase tracking-wide text-ink-900">
            {order.status}
          </span>
          <p className="mt-2 font-display text-lg font-semibold text-ink-900">
            ${(order.totalCents / 100).toFixed(2)} {order.currency}
          </p>
          {/* refundedCents is cumulative across however many separate Square refund events have
              arrived for this order (021_refund_tracking.sql) -- this app never issues a refund
              itself (no Square refunds.create() call exists anywhere in this codebase, by design;
              see that migration's own header), it only reflects one a staff member already
              completed directly in Square's own dashboard, so staff looking here aren't left
              checking Square separately to see whether, or how much, was actually returned. */}
          {order.refundedCents > 0 && (
            <p className="mt-1 text-sm font-semibold text-crimson">
              Refunded ${(order.refundedCents / 100).toFixed(2)}
              {order.refundedCents < order.totalCents ? " (partial)" : ""}
            </p>
          )}
          <p className="mt-1 text-xs text-muted">
            Subtotal ${(order.subtotalCents / 100).toFixed(2)} · {isPickup ? "Pickup" : "Shipping"}{" "}
            {order.shippingCents === 0 ? "Free" : `$${(order.shippingCents / 100).toFixed(2)}`}
            {order.taxCents > 0 && ` · Tax $${(order.taxCents / 100).toFixed(2)}`}
          </p>
          <a
            href={`/api/admin/orders/${order.reference}/zip`}
            className="mt-3 inline-block rounded-full bg-ink-900 px-5 py-2 text-sm font-semibold text-white"
          >
            Download all files (.zip)
          </a>
        </div>
      </div>

      {order.orderNotes && (
        <div className="mt-6 rounded-[24px] bg-white p-6">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">Customer order notes</p>
          <p className="mt-2 whitespace-pre-wrap text-sm text-ink-900">{order.orderNotes}</p>
        </div>
      )}

      {order.status === "PAID" && (
        <div className="mt-6">
          <OrderFulfillmentControl
            reference={order.reference}
            currentStatus={order.fulfillmentStatus as FulfillmentStatus | null}
            isPickup={isPickup}
            shippingCarrier={order.shippingCarrier}
            trackingNumber={order.trackingNumber}
          />
        </div>
      )}

      {!isPickup && (
        <div className="mt-6 rounded-[24px] bg-white p-6">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">Shipping rate quote</p>
          {storedQuote ? (
            <div className="mt-2 space-y-1 text-sm text-ink-900">
              <p>
                {storedQuote.carrier} — {storedQuote.service}: ${(storedQuote.originalQuotedCents / 100).toFixed(2)}
              </p>
              {storedQuote.chitChatsShipmentId && (
                <p className="text-xs text-muted">
                  Draft shipment (quote only, not necessarily what shipped):{" "}
                  <a href={chitChatsTrackingUrl(storedQuote.chitChatsShipmentId)} target="_blank" rel="noopener noreferrer" className="underline">
                    {storedQuote.chitChatsShipmentId}
                  </a>
                </p>
              )}
              <p className="text-xs text-muted">Quoted {new Date(storedQuote.quotedAt).toLocaleString()}</p>
              {order.status === "PAID" && storedQuote.chitChatsShipmentId && (
                <PostagePurchaseControl
                  reference={order.reference}
                  carrier={storedQuote.carrier}
                  service={storedQuote.service}
                  postageType={postageTypeFromServiceCode(storedQuote.serviceCode)}
                  originalQuotedCents={storedQuote.originalQuotedCents}
                  chitChatsShipmentId={storedQuote.chitChatsShipmentId}
                  destinationSummary={`${address?.addressLine1 ? `${address.addressLine1}, ` : ""}${address?.city ?? ""}${
                    address?.province ? `, ${address.province}` : ""
                  } ${address?.postalCode ?? ""}`.trim()}
                />
              )}
            </div>
          ) : (
            <p className="mt-2 text-sm text-muted">No stored carrier quote for this order.</p>
          )}
        </div>
      )}

      <div className="mt-8 space-y-4">
        {inventory.map((line) => (
          <LineFileCard key={line.lineIndex} line={line} />
        ))}
      </div>

      <Link href="/admin/orders" className="mt-8 inline-block text-sm text-muted hover:text-ink-900">
        ← Back to orders
      </Link>
    </div>
  );
}
