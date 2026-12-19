import { BUSINESS, BUSINESS_ADDRESS_ONE_LINE, SITE_URL } from "@/lib/constants";
import type { ScoredInquiry } from "../types";

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function summaryLines(inquiry: ScoredInquiry): { label: string; value: string }[] {
  const lines: { label: string; value: string }[] = [{ label: "Reference", value: inquiry.reference }];
  if (inquiry.projectType) lines.push({ label: "Project type", value: inquiry.projectType });
  if (inquiry.productDescription) lines.push({ label: "Product", value: inquiry.productDescription });
  if (inquiry.quantity) lines.push({ label: "Quantity", value: inquiry.quantity });
  if (inquiry.neededBy) lines.push({ label: "Needed by", value: inquiry.neededBy });
  if (inquiry.message) lines.push({ label: "Message", value: inquiry.message });
  return lines;
}

const SOURCE_LABEL: Record<ScoredInquiry["source"], string> = {
  quote: "quote request",
  contact: "general inquiry",
  appointment: "appointment request",
};

export function customerConfirmationEmail(
  inquiry: ScoredInquiry,
  opts: { statusUrl?: string } = {},
): { subject: string; html: string; text: string } {
  const firstName = inquiry.name.split(" ")[0] || inquiry.name;
  const lines = summaryLines(inquiry);
  const subject = "We've received your request!";

  const text = [
    `Hello ${firstName},`,
    "",
    `Thank you for contacting ${BUSINESS.name}. We've received your ${SOURCE_LABEL[inquiry.source]} and our team will review the details.`,
    "You'll typically hear back within one business day.",
    "",
    ...lines.map((l) => `${l.label}: ${l.value}`),
    "",
    ...(opts.statusUrl ? [`View your request: ${opts.statusUrl}`, ""] : []),
    `${BUSINESS.name}`,
    BUSINESS.phoneDisplay,
    SITE_URL,
    BUSINESS_ADDRESS_ONE_LINE,
  ].join("\n");

  const html = `
    <div style="font-family:Arial,sans-serif;color:#1a1a1a;max-width:520px;margin:0 auto;">
      <p>Hello ${escapeHtml(firstName)},</p>
      <p>Thank you for contacting <strong>${escapeHtml(BUSINESS.name)}</strong>. We've received your
        ${escapeHtml(SOURCE_LABEL[inquiry.source])} and our team will review the details.</p>
      <p>You'll typically hear back within one business day.</p>
      <table cellpadding="6" cellspacing="0" style="width:100%;background:#f7f4ef;border-radius:8px;margin:16px 0;">
        ${lines
          .map(
            (l) =>
              `<tr><td style="font-weight:600;white-space:nowrap;">${escapeHtml(l.label)}</td><td>${escapeHtml(l.value)}</td></tr>`,
          )
          .join("")}
      </table>
      ${opts.statusUrl ? `<p><a href="${opts.statusUrl}">View your request &amp; files</a></p>` : ""}
      <p style="margin-top:24px;">
        ${escapeHtml(BUSINESS.name)}<br/>
        ${escapeHtml(BUSINESS.phoneDisplay)}<br/>
        <a href="${SITE_URL}">${SITE_URL}</a><br/>
        ${escapeHtml(BUSINESS_ADDRESS_ONE_LINE)}
      </p>
    </div>
  `;

  return { subject, html, text };
}

interface OrderFulfillmentInfo {
  method: "delivery" | "pickup";
  /** Only present when method is "pickup" -- see pickupLocation.ts, the single source for this
   *  address/hours text. Not re-imported here to keep templates.ts free of app-specific config
   *  imports; the caller (fulfillOrder.ts) passes the already-formatted strings through. */
  pickupLabel?: string;
  pickupAddressLine?: string;
  pickupHoursLines?: string[];
}

interface OrderAmountBreakdown {
  subtotalCents: number;
  shippingCents: number;
  taxCents: number;
}

interface OrderConfirmationInput {
  reference: string;
  contactName: string;
  contactEmail: string;
  totalCents: number;
  lines: { productName: string; quantity: number; colourName: string | null; sizeBreakdown?: { size: string; qty: number }[] | null }[];
  fulfillment?: OrderFulfillmentInfo;
  /** Optional so existing callers that only ever had a total keep working -- when present, shows
   *  tax as its own itemized line rather than silently folding it into "Total paid". */
  amountBreakdown?: OrderAmountBreakdown;
}

function money(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

/** Matches the "S ×2, M ×3" rendering convention already used in CartView/OrderSummary/Inspector
 *  — staff and customers reading an order email need the same size/quantity split they saw at
 *  checkout, not just a combined line-item quantity that hides which sizes were actually ordered. */
function sizeSuffix(sizeBreakdown: { size: string; qty: number }[] | null | undefined): string {
  if (!sizeBreakdown || sizeBreakdown.length === 0) return "";
  return ` (${sizeBreakdown.map((s) => `${s.size} ×${s.qty}`).join(", ")})`;
}

export function orderConfirmationEmail(order: OrderConfirmationInput): { subject: string; html: string; text: string } {
  const firstName = order.contactName.split(" ")[0] || order.contactName;
  const total = money(order.totalCents);
  const subject = `Order confirmed — ${order.reference}`;
  const confirmationUrl = `${SITE_URL}/order/${order.reference}/confirmation`;
  const isPickup = order.fulfillment?.method === "pickup";

  const itemLines = order.lines.map((l) => `${l.productName}${l.colourName ? ` (${l.colourName})` : ""} × ${l.quantity}${sizeSuffix(l.sizeBreakdown)}`);

  const pickupTextLines = isPickup
    ? [
        "",
        `Pickup: ${order.fulfillment?.pickupLabel ?? ""}`,
        order.fulfillment?.pickupAddressLine ?? "",
        ...(order.fulfillment?.pickupHoursLines ?? []),
      ].filter(Boolean)
    : [];

  // Only shown when the tax provider actually charged something -- never implies tax was
  // collected on an order where it wasn't (e.g. before activation, or a zero-rated export).
  const b = order.amountBreakdown;
  const amountTextLines = b
    ? [
        `Subtotal: ${money(b.subtotalCents)}`,
        `${isPickup ? "Pickup" : "Shipping"}: ${b.shippingCents === 0 ? "Free" : money(b.shippingCents)}`,
        ...(b.taxCents > 0 ? [`Tax: ${money(b.taxCents)}`] : []),
      ]
    : [];

  const text = [
    `Hi ${firstName},`,
    "",
    `Thanks — we've received your order and payment.`,
    "",
    `Order: ${order.reference}`,
    ...amountTextLines,
    `Total paid: ${total}`,
    ...pickupTextLines,
    "",
    "Items:",
    ...itemLines.map((l) => `- ${l}`),
    "",
    isPickup
      ? "What happens next: your design(s) move into production preparation, then printing, then we'll email you when it's ready for pickup."
      : "What happens next: your design(s) move into production preparation, then printing, then shipping.",
    "We'll be in touch if we need anything from you.",
    "",
    `View your order & files: ${confirmationUrl}`,
    "",
    `${BUSINESS.name}`,
    BUSINESS.phoneDisplay,
    SITE_URL,
    BUSINESS_ADDRESS_ONE_LINE,
  ].join("\n");

  const pickupHtmlRow = isPickup
    ? `<tr><td style="font-weight:600;white-space:nowrap;vertical-align:top;">Pickup</td><td>${escapeHtml(order.fulfillment?.pickupLabel ?? "")}<br/>${escapeHtml(order.fulfillment?.pickupAddressLine ?? "")}</td></tr>`
    : "";

  const amountHtmlRows = b
    ? `<tr><td style="white-space:nowrap;">Subtotal</td><td>${escapeHtml(money(b.subtotalCents))}</td></tr>
       <tr><td style="white-space:nowrap;">${isPickup ? "Pickup" : "Shipping"}</td><td>${escapeHtml(b.shippingCents === 0 ? "Free" : money(b.shippingCents))}</td></tr>
       ${b.taxCents > 0 ? `<tr><td style="white-space:nowrap;">Tax</td><td>${escapeHtml(money(b.taxCents))}</td></tr>` : ""}`
    : "";

  const html = `
    <div style="font-family:Arial,sans-serif;color:#1a1a1a;max-width:520px;margin:0 auto;">
      <p>Hi ${escapeHtml(firstName)},</p>
      <p>Thanks — we've received your order and payment.</p>
      <table cellpadding="6" cellspacing="0" style="width:100%;background:#f7f4ef;border-radius:8px;margin:16px 0;">
        <tr><td style="font-weight:600;white-space:nowrap;">Order</td><td>${escapeHtml(order.reference)}</td></tr>
        ${amountHtmlRows}
        <tr><td style="font-weight:600;white-space:nowrap;">Total paid</td><td>${escapeHtml(total)}</td></tr>
        ${pickupHtmlRow}
        <tr><td style="font-weight:600;white-space:nowrap;vertical-align:top;">Items</td><td>${itemLines.map(escapeHtml).join("<br/>")}</td></tr>
      </table>
      <p>${
        isPickup
          ? "What happens next: your design(s) move into production preparation, then printing, then we'll email you when it's ready for pickup."
          : "What happens next: your design(s) move into production preparation, then printing, then shipping."
      } We'll be in touch if we need anything from you.</p>
      <p><a href="${confirmationUrl}">View your order &amp; files</a></p>
      <p style="margin-top:24px;">
        ${escapeHtml(BUSINESS.name)}<br/>
        ${escapeHtml(BUSINESS.phoneDisplay)}<br/>
        <a href="${SITE_URL}">${SITE_URL}</a><br/>
        ${escapeHtml(BUSINESS_ADDRESS_ONE_LINE)}
      </p>
    </div>
  `;

  return { subject, html, text };
}

interface ShipmentNotificationInput {
  reference: string;
  contactName: string;
  contactEmail: string;
  /** Free-text, exactly what staff typed into OrderFulfillmentControl -- never invented, never
   *  assumed to be a real Chit Chats carrier even when Chit Chats is the intended provider, since
   *  today's fulfillment workflow is entirely staff-entered (see docs/shipping-configuration.md). */
  shippingCarrier: string | null;
  trackingNumber: string | null;
}

/** Sent once, the moment staff mark a delivery order "Shipped" (src/app/api/admin/orders/
 *  [reference]/fulfillment/route.ts) -- the caller is responsible for only calling this on a
 *  genuine NEW transition (comparing the order's fulfillment status before/after the RPC call),
 *  not on an idempotent repeat of an already-shipped order; this function has no way to know
 *  that itself. Pickup orders never reach "Shipped" at all (see orderFulfillment.ts's state
 *  machine), so this is delivery-only by construction, not a type this function enforces. */
export function shipmentConfirmationEmail(order: ShipmentNotificationInput): { subject: string; html: string; text: string } {
  const firstName = order.contactName.split(" ")[0] || order.contactName;
  const subject = `Your order is on its way — ${order.reference}`;
  const statusUrl = `${SITE_URL}/order/${order.reference}/confirmation`;
  const carrierLine = order.shippingCarrier ? `Carrier: ${order.shippingCarrier}` : null;
  const trackingLine = order.trackingNumber ? `Tracking number: ${order.trackingNumber}` : null;

  const text = [
    `Hi ${firstName},`,
    "",
    `Good news — your order ${order.reference} has shipped.`,
    "",
    ...(carrierLine ? [carrierLine] : []),
    ...(trackingLine ? [trackingLine] : []),
    "",
    `Track your order: ${statusUrl}`,
    "",
    `${BUSINESS.name}`,
    BUSINESS.phoneDisplay,
    SITE_URL,
    BUSINESS_ADDRESS_ONE_LINE,
  ].join("\n");

  const html = `
    <div style="font-family:Arial,sans-serif;color:#1a1a1a;max-width:520px;margin:0 auto;">
      <p>Hi ${escapeHtml(firstName)},</p>
      <p>Good news — your order <strong>${escapeHtml(order.reference)}</strong> has shipped.</p>
      ${
        carrierLine || trackingLine
          ? `<table cellpadding="6" cellspacing="0" style="width:100%;background:#f7f4ef;border-radius:8px;margin:16px 0;">
              ${carrierLine ? `<tr><td style="font-weight:600;white-space:nowrap;">Carrier</td><td>${escapeHtml(order.shippingCarrier ?? "")}</td></tr>` : ""}
              ${trackingLine ? `<tr><td style="font-weight:600;white-space:nowrap;">Tracking number</td><td>${escapeHtml(order.trackingNumber ?? "")}</td></tr>` : ""}
            </table>`
          : ""
      }
      <p><a href="${statusUrl}">Track your order</a></p>
      <p style="margin-top:24px;">
        ${escapeHtml(BUSINESS.name)}<br/>
        ${escapeHtml(BUSINESS.phoneDisplay)}<br/>
        <a href="${SITE_URL}">${SITE_URL}</a><br/>
        ${escapeHtml(BUSINESS_ADDRESS_ONE_LINE)}
      </p>
    </div>
  `;

  return { subject, html, text };
}

interface DeliveryNotificationInput {
  reference: string;
  contactName: string;
  contactEmail: string;
}

/** Sent once, the moment staff mark a DELIVERY order "Completed" -- for a pickup order,
 *  "Completed" means picked up in person (the customer is already standing there; an email would
 *  be redundant), so the caller only invokes this for delivery orders, same convention as
 *  shipmentConfirmationEmail above. No real "delivered" event exists to confirm this against
 *  (Chit Chats has no webhook support, confirmed against the live API docs) -- this reflects the
 *  staff's own manual confirmation, not an automated carrier event, and says so honestly.
 *
 *  Subject line deliberately does NOT say "has arrived" (found and fixed this round): that reads
 *  as a factual claim about the package's physical location, which nothing in this system can
 *  actually confirm (no carrier webhook, no proof of delivery) -- it would have overclaimed
 *  certainty the body text itself correctly hedges ("has been marked delivered"). The subject now
 *  matches the body's honesty: a staff action, not a carrier event. */
export function deliveryConfirmationEmail(order: DeliveryNotificationInput): { subject: string; html: string; text: string } {
  const firstName = order.contactName.split(" ")[0] || order.contactName;
  const subject = `Your order is complete — ${order.reference}`;

  const text = [
    `Hi ${firstName},`,
    "",
    `Your order ${order.reference} has been marked delivered. We hope you love it!`,
    "",
    `If anything looks off, just reply to this email and we'll sort it out.`,
    "",
    `${BUSINESS.name}`,
    BUSINESS.phoneDisplay,
    SITE_URL,
    BUSINESS_ADDRESS_ONE_LINE,
  ].join("\n");

  const html = `
    <div style="font-family:Arial,sans-serif;color:#1a1a1a;max-width:520px;margin:0 auto;">
      <p>Hi ${escapeHtml(firstName)},</p>
      <p>Your order <strong>${escapeHtml(order.reference)}</strong> has been marked delivered. We hope you love it!</p>
      <p>If anything looks off, just reply to this email and we'll sort it out.</p>
      <p style="margin-top:24px;">
        ${escapeHtml(BUSINESS.name)}<br/>
        ${escapeHtml(BUSINESS.phoneDisplay)}<br/>
        <a href="${SITE_URL}">${SITE_URL}</a><br/>
        ${escapeHtml(BUSINESS_ADDRESS_ONE_LINE)}
      </p>
    </div>
  `;

  return { subject, html, text };
}

interface AdminOrderPaidInput {
  reference: string;
  contactName: string;
  contactEmail: string;
  totalCents: number;
  lines: { productName: string; quantity: number; colourName: string | null; sizeBreakdown?: { size: string; qty: number }[] | null }[];
  fulfillment?: OrderFulfillmentInfo;
  amountBreakdown?: OrderAmountBreakdown;
}

/** Staff-facing counterpart to orderConfirmationEmail above — until now, a paid order notified
 *  *only* the customer; staff had no signal a new order existed at all short of checking Square
 *  directly. Links to the new /admin/orders/[reference] detail page. */
export function adminOrderPaidEmail(order: AdminOrderPaidInput): { subject: string; html: string; text: string } {
  const total = money(order.totalCents);
  const isPickup = order.fulfillment?.method === "pickup";
  const subject = `New paid order — ${order.reference} (${order.contactName})${isPickup ? " [PICKUP]" : ""}`;
  const adminUrl = `${SITE_URL}/admin/orders/${order.reference}`;
  const itemLines = order.lines.map((l) => `${l.productName}${l.colourName ? ` (${l.colourName})` : ""} × ${l.quantity}${sizeSuffix(l.sizeBreakdown)}`);
  const b = order.amountBreakdown;

  const text = [
    `New paid order: ${order.reference}`,
    `Customer: ${order.contactName} (${order.contactEmail})`,
    ...(b
      ? [
          `Subtotal: ${money(b.subtotalCents)}`,
          `${isPickup ? "Pickup" : "Shipping"}: ${b.shippingCents === 0 ? "Free" : money(b.shippingCents)}`,
          ...(b.taxCents > 0 ? [`Tax: ${money(b.taxCents)}`] : []),
        ]
      : []),
    `Total: ${total}`,
    `Fulfillment: ${isPickup ? `PICKUP — ${order.fulfillment?.pickupLabel ?? ""}` : "Delivery"}`,
    "",
    "Items:",
    ...itemLines.map((l) => `- ${l}`),
    "",
    `Manage: ${adminUrl}`,
  ].join("\n");

  const amountHtmlRows = b
    ? `<tr><td style="white-space:nowrap;">Subtotal</td><td>${escapeHtml(money(b.subtotalCents))}</td></tr>
       <tr><td style="white-space:nowrap;">${isPickup ? "Pickup" : "Shipping"}</td><td>${escapeHtml(b.shippingCents === 0 ? "Free" : money(b.shippingCents))}</td></tr>
       ${b.taxCents > 0 ? `<tr><td style="white-space:nowrap;">Tax</td><td>${escapeHtml(money(b.taxCents))}</td></tr>` : ""}`
    : "";

  const html = `
    <div style="font-family:Arial,sans-serif;color:#1a1a1a;max-width:560px;margin:0 auto;">
      <h2 style="margin-bottom:12px;">New paid order${isPickup ? " — PICKUP" : ""}</h2>
      <table cellpadding="6" cellspacing="0" style="width:100%;">
        <tr><td style="font-weight:600;white-space:nowrap;">Reference</td><td>${escapeHtml(order.reference)}</td></tr>
        <tr><td style="font-weight:600;white-space:nowrap;">Customer</td><td>${escapeHtml(order.contactName)} (${escapeHtml(order.contactEmail)})</td></tr>
        ${amountHtmlRows}
        <tr><td style="font-weight:600;white-space:nowrap;">Total</td><td>${escapeHtml(total)}</td></tr>
        <tr><td style="font-weight:600;white-space:nowrap;">Fulfillment</td><td>${isPickup ? `<strong>PICKUP</strong> — ${escapeHtml(order.fulfillment?.pickupLabel ?? "")}` : "Delivery"}</td></tr>
        <tr><td style="font-weight:600;white-space:nowrap;vertical-align:top;">Items</td><td>${itemLines.map(escapeHtml).join("<br/>")}</td></tr>
      </table>
      <p style="margin-top:16px;"><a href="${adminUrl}">View order & files</a></p>
    </div>
  `;

  return { subject, html, text };
}

interface AdminOrderRefundedInput {
  reference: string;
  contactName: string;
  contactEmail: string;
  refundedCents: number;
  newRefundedCents: number;
  totalCents: number;
  isFullRefund: boolean;
}

/** Staff-facing only — notifies the owner that Square reported a refund for this order (issued
 *  through Square's own dashboard/API, never this app, which has no refund-issuing code at all).
 *  Exists so a refund processed in Square doesn't go unnoticed here: no email to the CUSTOMER is
 *  sent by this app either, since Square itself already emails its own refund receipt to the
 *  cardholder -- duplicating that would risk a confusing, inconsistent second notice. */
export function adminOrderRefundedEmail(order: AdminOrderRefundedInput): { subject: string; html: string; text: string } {
  const adminUrl = `${SITE_URL}/admin/orders/${order.reference}`;
  const subject = `${order.isFullRefund ? "Order fully refunded" : "Partial refund recorded"} — ${order.reference} (${order.contactName})`;

  const text = [
    `${order.isFullRefund ? "Full refund" : "Partial refund"} recorded for order ${order.reference}.`,
    `Customer: ${order.contactName} (${order.contactEmail})`,
    `This refund: ${money(order.refundedCents)}`,
    `Total refunded so far: ${money(order.newRefundedCents)} of ${money(order.totalCents)}`,
    "",
    "This was recorded because Square reported it via webhook -- this site did not issue the refund.",
    `Manage: ${adminUrl}`,
  ].join("\n");

  const html = `
    <div style="font-family:Arial,sans-serif;color:#1a1a1a;max-width:560px;margin:0 auto;">
      <h2 style="margin-bottom:12px;">${order.isFullRefund ? "Order fully refunded" : "Partial refund recorded"}</h2>
      <table cellpadding="6" cellspacing="0" style="width:100%;">
        <tr><td style="font-weight:600;white-space:nowrap;">Reference</td><td>${escapeHtml(order.reference)}</td></tr>
        <tr><td style="font-weight:600;white-space:nowrap;">Customer</td><td>${escapeHtml(order.contactName)} (${escapeHtml(order.contactEmail)})</td></tr>
        <tr><td style="font-weight:600;white-space:nowrap;">This refund</td><td>${escapeHtml(money(order.refundedCents))}</td></tr>
        <tr><td style="font-weight:600;white-space:nowrap;">Refunded so far</td><td>${escapeHtml(money(order.newRefundedCents))} of ${escapeHtml(money(order.totalCents))}</td></tr>
      </table>
      <p style="margin-top:16px;color:#595959;font-size:13px;">Recorded from a Square webhook — this site did not issue the refund.</p>
      <p style="margin-top:8px;"><a href="${adminUrl}">View order & files</a></p>
    </div>
  `;

  return { subject, html, text };
}

export function ownerNotificationEmail(inquiry: ScoredInquiry): { subject: string; html: string; text: string } {
  const subject = `New ${SOURCE_LABEL[inquiry.source]} — ${inquiry.name}${inquiry.organization ? ` (${inquiry.organization})` : ""} — score ${inquiry.score}`;

  const rows: { label: string; value: string }[] = [
    { label: "Reference", value: inquiry.reference },
    { label: "Score", value: String(inquiry.score) },
    { label: "Tags", value: inquiry.tags.join(", ") || "none" },
    { label: "Customer", value: inquiry.name },
    ...(inquiry.organization ? [{ label: "Company", value: inquiry.organization }] : []),
    { label: "Email", value: inquiry.email },
    ...(inquiry.phone ? [{ label: "Phone", value: inquiry.phone }] : []),
    ...(inquiry.projectType ? [{ label: "Project type", value: inquiry.projectType }] : []),
    ...(inquiry.productDescription ? [{ label: "Product", value: inquiry.productDescription }] : []),
    ...(inquiry.quantity ? [{ label: "Quantity", value: inquiry.quantity }] : []),
    ...(inquiry.budgetRange ? [{ label: "Budget", value: inquiry.budgetRange }] : []),
    ...(inquiry.neededBy ? [{ label: "Deadline", value: inquiry.neededBy }] : []),
    ...(inquiry.message ? [{ label: "Message", value: inquiry.message }] : []),
    ...(inquiry.fileNames && inquiry.fileNames.length > 0
      ? [{ label: "Attachments", value: inquiry.fileNames.join(", ") }]
      : []),
    // Only quotes have an admin detail page today (contact/appointment inquiries have no
    // QuoteRequest row behind them) — see src/app/(admin)/admin/quotes/[reference]/page.tsx.
    ...(inquiry.source === "quote" ? [{ label: "Manage", value: `${SITE_URL}/admin/quotes/${inquiry.reference}` }] : []),
  ];

  const text = rows.map((r) => `${r.label}: ${r.value}`).join("\n");
  const html = `
    <div style="font-family:Arial,sans-serif;color:#1a1a1a;max-width:560px;margin:0 auto;">
      <h2 style="margin-bottom:12px;">New ${escapeHtml(SOURCE_LABEL[inquiry.source])}</h2>
      <table cellpadding="6" cellspacing="0" style="width:100%;">
        ${rows
          .map(
            (r) =>
              `<tr><td style="font-weight:600;white-space:nowrap;vertical-align:top;">${escapeHtml(r.label)}</td><td>${escapeHtml(r.value)}</td></tr>`,
          )
          .join("")}
      </table>
    </div>
  `;

  return { subject, html, text };
}
