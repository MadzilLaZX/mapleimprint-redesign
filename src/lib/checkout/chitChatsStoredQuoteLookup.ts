import type { SupabaseClient } from "@supabase/supabase-js";

export interface StoredShippingQuoteInfo {
  carrier: string;
  service: string;
  /** e.g. "chitchats-chit_chats_canada_tracked" -- see postageTypeFromServiceCode in
   *  chitChatsPostagePurchase.ts for how the admin purchase control derives the real
   *  `postage_type` Chit Chats' buy endpoint needs from this. Null for historical rows written
   *  before this column existed. */
  serviceCode: string | null;
  originalQuotedCents: number;
  chitChatsShipmentId: string | null;
  quotedAt: string;
}

/**
 * Looks up the genuine Chit Chats quote durably associated with this exact order, for the admin
 * order detail page -- a direct, exact lookup by MapleOrderShippingQuote.orderId (migration 015),
 * not a fingerprint reconstructed from stored order data. That reconstruction approach was
 * considered and rejected: MapleOrderLine doesn't store subcategorySlug/slug, so a historical
 * order's quote key couldn't be rebuilt reliably after the fact, and a looser address+subtotal-only
 * match risked showing a real row quoted for a DIFFERENT package as if it were this order's.
 * chitChatsOrderQuoteAssociation.ts closes that gap at the moment of order creation instead, using
 * the real live request data the quote was actually computed from in that same request.
 *
 * Returns null -- an honest "no stored quote" -- whenever no row exists: a pickup order (never
 * calls the real shipping provider), an order placed before this table existed, or one where no
 * persisted Chit Chats quote existed to associate in the first place (e.g. the coordinator wasn't
 * wired, or packagingProfiles.ts had no real entry yet, so the request never produced a quote
 * worth persisting). Never fabricated.
 */
/** Chit Chats' own documented public tracking page (confirmed against the live API spec at
 *  https://chitchats.com/docs/api/v1, not assumed): "if the Chit Chats shipment ID is Y2F0B87U1H
 *  you can get the public tracking page at: https://chitchats.com/tracking/y2f0b87u1h" --
 *  lowercase, no API credentials needed to view it. This is the STORED QUOTE's shipment id (the
 *  draft shipment created at checkout time to get a rate), which is NOT necessarily the shipment
 *  that was actually fulfilled -- postage purchasing (chitChatsPostagePurchase.ts) is still an
 *  unimplemented stub in this codebase, so no real purchased shipment exists for any order today.
 *  Safe for STAFF to use as a quick reference/debugging link (they understand it's the quote's
 *  draft, not a confirmed shipment) -- deliberately NOT surfaced to customers as a "track your
 *  package" link for that same reason; see docs/shipping-configuration.md. */
export function chitChatsTrackingUrl(chitChatsShipmentId: string): string {
  return `https://chitchats.com/tracking/${chitChatsShipmentId.toLowerCase()}`;
}

export async function findStoredShippingQuoteForOrder(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabaseAdmin: SupabaseClient<any, any, any>,
  order: { id: string },
): Promise<StoredShippingQuoteInfo | null> {
  const { data } = await supabaseAdmin
    .from("MapleOrderShippingQuote")
    .select("carrier, service, serviceCode, originalQuotedCents, chitChatsShipmentId, quotedAt")
    .eq("orderId", order.id)
    .maybeSingle();
  return data ?? null;
}
