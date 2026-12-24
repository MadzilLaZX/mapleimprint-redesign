# Shipping and fulfillment readiness — Phase 5
**2026-12-22, production recovery continuation**

## Chit Chats: already correctly guards against every failure mode the directive asked about

Reviewed `src/lib/checkout/chitChatsShippingProvider.ts` and its real call site in `/api/checkout/pay`. All four explicit requirements are already satisfied by the existing design, not something this round needed to add:

- **Unknown shipping never displays as free**: `getOptions()` *always* attempts a real Chit Chats rate request first, for every destination, before it ever decides whether the result should be zeroed out for the $300+ free-shipping policy. A destination/parcel Chit Chats can't actually quote throws `ShippingRateUnavailableError` and never falls through to a fabricated $0 — confirmed directly in the code, not just by the comments describing it.
- **Unavailable rates have a professional fallback**: every `ShippingRateUnavailableError` is caught in `/api/checkout/pay/route.ts` (lines 164-170) and returned as a 422 with `shippingUnavailable: true`, which the frontend already uses to offer a "Request a Shipping Quote" path.
- **Incorrect totals cannot be charged**: the Square Order's line items are built from the server's own authoritative `totalCents` (shipping + tax + subtotal), never a client-supplied total — this was already true before this round and isn't shipping-specific.
- **Pickup remains functional**: Ottawa pickup (`OTTAWA_PICKUP_OPTION`) is handled entirely outside this provider and never calls Chit Chats at all — unaffected by anything shipping-related.

**The actual blocker, confirmed again, not newly discovered**: `packagingProfiles.ts`'s `PACKAGING_PROFILES`/`PRODUCT_PACKAGING_ASSIGNMENTS` are empty by design — no box has been physically measured yet. Chit Chats' real API requires `size_x`/`size_y`/`size_z` on every request (confirmed against the live OpenAPI spec), so `fetchChitChatsRates` correctly refuses before ever calling the network. **This is a data-entry task for the owner/staff (see `docs/packaging-measurement-worksheet.md`), not something I can complete** — I will not invent box dimensions. The moment real measurements are entered, rates activate automatically with no further code change, by design.

## n8n / Google Drive handoff

### Confirmed again: Production is missing `N8N_ORDER_CONFIRMATION_WEBHOOK_URL`

Vercel's env var listing shows this key exists for **Preview** only. In Production, `fulfillOrder.ts`'s webhook call (`if (n8nWebhookUrl)`) silently no-ops — a real paid order today would correctly log to the Orders Google Sheet (that path *is* configured in Production) but the n8n-driven handoff that builds structured `design.json`/`design-summary.txt`/asset files into Drive for production staff would never fire.

**What I can't do**: add the real value myself. The Preview URL points at whatever n8n workflow was set up for Preview/test traffic — pointing Production at that same URL without owner confirmation would risk real customer order data flowing into a non-production workflow (or none, if it's since been deactivated). This needs the owner to either confirm the Preview URL is safe to reuse for Production, or provide the correct Production workflow's webhook URL.

**What I did instead — payload correctness, tested with mocked data**: extracted the exact JSON body this webhook sends into a pure, directly-testable function (`buildN8nOrderConfirmationPayload`, `src/lib/checkout/fulfillOrder.ts`) and added `fulfillOrderN8nPayload.test.ts` covering:
- Multiple products with multiple distinct designs in one order — confirmed each line's own `designProjectId`/`designSnapshot` stays separate, never merged or shared by reference.
- A blank/non-customized line (no design, i.e. "missing assets") — confirmed it passes through with `designProjectId`/`designSnapshot` both `null`, never fabricated.
- A mixed cart (customized + blank lines together) — confirmed per-line data stays correctly attributed.
- Exact field naming (`orderLineId`, not a bare `id`) that the n8n side presumably keys off of.

"Duplicate events" (also requested) is not a separate case for this specific function to handle — it's already prevented one layer up: `markOrderPaidAndNotify` only ever reaches this payload builder when the database's own atomic `newly_paid` check succeeds, which happens at most once per order regardless of how many times a webhook redelivers. This is the same guarantee verified in Phase 2's migration rehearsal and the existing gated integration test, not re-proven here.

## What's still an owner decision, not an engineering task

1. Provide (or confirm reuse of) the real Production n8n webhook URL.
2. Provide real, physically-measured box dimensions for at least the highest-volume products (see the packaging worksheet) — shipping rates stay blocked for everyone until this exists, regardless of any other work done here.
