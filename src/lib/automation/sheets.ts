import { google } from "googleapis";
import { getGoogleAuth } from "./google";
import type { ScoredInquiry } from "./types";

const SHEET_NAME = "Leads";
// Keep this in sync with the header row created by AUTOMATION.md's setup steps.
const COLUMNS = [
  "Timestamp",
  "Reference",
  "Source",
  "Score",
  "Tags",
  "Name",
  "Organization",
  "Email",
  "Phone",
  "Preferred Contact",
  "Project Type",
  "Product Description",
  "Quantity",
  "Budget Range",
  "Decoration Method",
  "Placements",
  "Design Help",
  "Needed By",
  "Event Date",
  "Delivery Method",
  "Postal Code",
  "Message",
  "File Links",
  "Status",
] as const;

function getSheets() {
  const auth = getGoogleAuth();
  if (!auth) return null;
  return google.sheets({ version: "v4", auth });
}

function rowFor(inquiry: ScoredInquiry, fileLinks: string[]): string[] {
  const values: Record<(typeof COLUMNS)[number], string> = {
    Timestamp: new Date().toISOString(),
    Reference: inquiry.reference,
    Source: inquiry.source,
    Score: String(inquiry.score),
    Tags: inquiry.tags.join(", "),
    Name: inquiry.name,
    Organization: inquiry.organization ?? "",
    Email: inquiry.email,
    Phone: inquiry.phone ?? "",
    "Preferred Contact": inquiry.preferredContact ?? "",
    "Project Type": inquiry.projectType ?? "",
    "Product Description": inquiry.productDescription ?? "",
    Quantity: inquiry.quantity ?? "",
    "Budget Range": inquiry.budgetRange ?? "",
    "Decoration Method": inquiry.decorationMethod ?? "",
    Placements: inquiry.placements ?? "",
    "Design Help": inquiry.designHelp ? "Yes" : "",
    "Needed By": inquiry.neededBy ?? "",
    "Event Date": inquiry.eventDate ?? "",
    "Delivery Method": inquiry.deliveryMethod ?? "",
    "Postal Code": inquiry.postalCode ?? "",
    Message: inquiry.message ?? "",
    "File Links": fileLinks.join(", "),
    Status: "New",
  };
  return COLUMNS.map((c) => values[c]);
}

/**
 * Appends one row per inquiry to the "Leads" sheet. No-ops (logs a warning)
 * when Google credentials aren't configured, so submissions keep working
 * before the spreadsheet is wired up.
 */
export async function appendInquiryRow(inquiry: ScoredInquiry, fileLinks: string[] = []): Promise<void> {
  const sheets = getSheets();
  const sheetId = process.env.GOOGLE_SHEET_ID;
  if (!sheets || !sheetId) {
    console.warn("[automation] Google Sheets not configured; skipping lead log for", inquiry.reference);
    return;
  }

  try {
    await sheets.spreadsheets.values.append({
      spreadsheetId: sheetId,
      range: `${SHEET_NAME}!A:A`,
      valueInputOption: "USER_ENTERED",
      requestBody: { values: [rowFor(inquiry, fileLinks)] },
    });
  } catch (err) {
    console.error("[automation] Failed to append lead row:", err);
  }
}

const ORDERS_SHEET_NAME = "Orders";
// Keep this in sync with the header row documented in AUTOMATION.md's Orders-tab setup step.
const ORDER_COLUMNS = [
  "Timestamp",
  "Order Reference",
  "Payment Status",
  "Customer Name",
  "Customer Email",
  "Fulfillment Method",
  "Products",
  "Subtotal (CAD)",
  "Tax (CAD)",
  "Shipping (CAD)",
  "Total (CAD)",
] as const;

export interface PaidOrderLineSummary {
  productName: string;
  quantity: number;
  /** True when this line references a Studio DesignProject (customer-customized), false for a
   *  blank/stock line -- deliberately not the design itself: this sheet never carries artwork
   *  content or a project id, only a yes/no customization signal, per the explicit instruction
   *  not to expose private customer artwork through a spreadsheet. */
  isCustomized: boolean;
}

export interface PaidOrderRow {
  reference: string;
  contactName: string;
  contactEmail: string;
  fulfillmentMethod: "pickup" | "delivery";
  lines: PaidOrderLineSummary[];
  subtotalCents?: number;
  taxCents?: number;
  shippingCents?: number;
  totalCents: number;
}

function formatMoney(cents: number | undefined): string {
  return cents == null ? "" : (cents / 100).toFixed(2);
}

/** Exported purely so the row-building logic is unit-testable without mocking the Google API
 *  client itself -- same reasoning as resend.ts's injectable ResendSender seam. */
export function rowForOrder(order: PaidOrderRow): string[] {
  const products = order.lines
    .map((l) => `${l.productName} x${l.quantity}${l.isCustomized ? " (Customized)" : ""}`)
    .join("; ");
  const values: Record<(typeof ORDER_COLUMNS)[number], string> = {
    Timestamp: new Date().toISOString(),
    "Order Reference": order.reference,
    "Payment Status": "PAID",
    "Customer Name": order.contactName,
    "Customer Email": order.contactEmail,
    "Fulfillment Method": order.fulfillmentMethod,
    Products: products,
    "Subtotal (CAD)": formatMoney(order.subtotalCents),
    "Tax (CAD)": formatMoney(order.taxCents),
    "Shipping (CAD)": formatMoney(order.shippingCents),
    "Total (CAD)": formatMoney(order.totalCents),
  };
  return ORDER_COLUMNS.map((c) => values[c]);
}

/**
 * Appends one row per newly-PAID order to the "Orders" tab of the same spreadsheet the lead log
 * already uses (GOOGLE_SHEET_ID) -- no new credential, scope, or spreadsheet needed, since the
 * existing service account's `spreadsheets` scope already covers any tab in that one sheet.
 * Deliberately excludes raw artwork/design references and the full shipping address -- only a
 * yes/no customization flag and the fulfillment method, matching the "no sensitive payment
 * details or private customer artwork in a sheet" instruction this was built for. Best-effort,
 * same no-op-when-unconfigured/catch-and-log posture as appendInquiryRow -- never throws, so a
 * missing spreadsheet or a transient Sheets outage can never affect the real PAID transition or
 * either notification email, both of which have already completed by the time the caller reaches
 * this. Idempotency is inherited from the caller's own one-shot guarantee (fulfillOrder.ts only
 * ever reaches this code path once per order, gated by `newly_paid`/`already_emailed`) -- this
 * function does not need its own duplicate-row check on top of that.
 */
export async function appendOrderRow(order: PaidOrderRow): Promise<void> {
  const sheets = getSheets();
  const sheetId = process.env.GOOGLE_SHEET_ID;
  if (!sheets || !sheetId) {
    console.warn("[automation] Google Sheets not configured; skipping order log for", order.reference);
    return;
  }

  try {
    await sheets.spreadsheets.values.append({
      spreadsheetId: sheetId,
      range: `${ORDERS_SHEET_NAME}!A:A`,
      valueInputOption: "USER_ENTERED",
      requestBody: { values: [rowForOrder(order)] },
    });
  } catch (err) {
    console.error("[automation] Failed to append order row:", err);
  }
}

/** A refund Square reported happened for an already-logged order -- appended as a NEW row (same
 *  Orders tab, same columns) rather than editing the original PAID row in place. The Sheets API
 *  has no cheap "find the row for this reference and edit it" operation without reading the whole
 *  sheet back first, and this tab is a log/record, not a live status dashboard -- a second row
 *  with Payment Status=REFUNDED/PARTIALLY_REFUNDED for the same Order Reference is unambiguous to
 *  read and keeps appendOrderRow's simple append-only contract for every caller. */
export async function appendRefundRow(order: {
  reference: string;
  contactName: string;
  contactEmail: string;
  refundedCents: number;
  isFullRefund: boolean;
}): Promise<void> {
  const sheets = getSheets();
  const sheetId = process.env.GOOGLE_SHEET_ID;
  if (!sheets || !sheetId) {
    console.warn("[automation] Google Sheets not configured; skipping refund log for", order.reference);
    return;
  }

  const row = ORDER_COLUMNS.map((c) => {
    switch (c) {
      case "Timestamp":
        return new Date().toISOString();
      case "Order Reference":
        return order.reference;
      case "Payment Status":
        return order.isFullRefund ? "REFUNDED" : "PARTIALLY_REFUNDED";
      case "Customer Name":
        return order.contactName;
      case "Customer Email":
        return order.contactEmail;
      case "Total (CAD)":
        return `-${formatMoney(order.refundedCents)}`;
      default:
        return "";
    }
  });

  try {
    await sheets.spreadsheets.values.append({
      spreadsheetId: sheetId,
      range: `${ORDERS_SHEET_NAME}!A:A`,
      valueInputOption: "USER_ENTERED",
      requestBody: { values: [row] },
    });
  } catch (err) {
    console.error("[automation] Failed to append refund row:", err);
  }
}

/**
 * Counts existing references starting with today's `MI-YYYYMMDD-` prefix,
 * used to derive the next sequence number. Returns null when Sheets isn't
 * configured, so the caller can fall back to a random suffix.
 */
export async function countReferencesWithPrefix(prefix: string): Promise<number | null> {
  const sheets = getSheets();
  const sheetId = process.env.GOOGLE_SHEET_ID;
  if (!sheets || !sheetId) return null;

  try {
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId: sheetId,
      range: `${SHEET_NAME}!B:B`,
    });
    const rows = res.data.values ?? [];
    return rows.filter((r) => typeof r[0] === "string" && r[0].startsWith(prefix)).length;
  } catch (err) {
    console.error("[automation] Failed to read reference column:", err);
    return null;
  }
}
