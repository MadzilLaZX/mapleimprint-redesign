import type { SupabaseClient } from "@supabase/supabase-js";
import { buildFileInventory } from "../admin/fileInventory.ts";
import { canDispatchRealFulfillmentSideEffect, captureSimulatedDispatch } from "../server/externalDispatchGuard.ts";
import { dispatchN8nOrderConfirmation, MAX_N8N_DISPATCH_ATTEMPTS, type N8nDispatchOutbox } from "./n8nDispatchOutbox.ts";
import { buildN8nOrderConfirmationPayload } from "./fulfillOrder.ts";

export const N8N_DISPATCH_SWEEP_BATCH_LIMIT = 20;

/** Pure readiness check: every line that was ever customized (has a designProjectId) must have
 *  its DesignProject's export either finished successfully ("READY") or given up ("FAILED") --
 *  "PROCESSING" or null (not started, or the project row itself couldn't be found) means this
 *  order's staff handoff isn't complete yet, so dispatch must wait for a later sweep rather than
 *  send a payload missing files that will exist in a few seconds/minutes anyway. A line with no
 *  designProjectId at all (never customized -- BLANK) needs no export and never blocks this. */
export function isOrderReadyForN8nDispatch(lines: { designProjectId: string | null; exportStatus: string | null }[]): boolean {
  return lines.every((line) => line.designProjectId === null || line.exportStatus === "READY" || line.exportStatus === "FAILED");
}

export interface PendingN8nDispatch {
  orderId: string;
  reference: string;
  dispatchAttempts: number;
  /** The EXACT fetch call this dispatch would make -- returns true only on a confirmed 2xx. */
  send: () => Promise<boolean>;
  /** The fully-built payload, kept alongside `send` so a caller that decides NOT to dispatch for
   *  real (canDispatchRealFulfillmentSideEffect returning false) can still capture/inspect it. */
  payload: unknown;
}

interface PendingOrderRow {
  id: string;
  reference: string;
  contactName: string;
  contactEmail: string;
  totalCents: number;
  subtotalCents: number | null;
  shippingCents: number | null;
  taxCents: number | null;
  shippingAddress: unknown;
  orderNotes: string | null;
  squareLocationId: string | null;
  n8nDispatchAttempts: number;
}

interface PendingOrderLineRow {
  id: string;
  orderId: string;
  productName: string;
  categorySlug: string;
  colourName: string | null;
  quantity: number;
  sizeBreakdown: { size: string; qty: number }[] | null;
  unitPriceCents: number | null;
  lineTotalCents: number | null;
  customizationType: string | null;
  designProjectId: string | null;
  designSnapshot: unknown;
}

/** Real (non-stub) query layer: finds PAID orders genuinely eligible for an n8n dispatch attempt
 *  -- n8nDispatchedAt is still null, any existing claim has either never been taken or has gone
 *  stale, and (unlike the notification-retry sweep's per-event budget) a not-READY export is
 *  never counted against `dispatchAttempts` at all -- only a genuine claimed-and-attempted send
 *  does that, via markAttempt below, mirroring this codebase's established "don't burn retry
 *  budget on a non-failure" rule (see fulfillmentNotificationRetrySweep.ts's blockedByPolicy). */
export async function findPendingN8nDispatches(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabaseAdmin: SupabaseClient<any, any, any>,
  now: Date,
  leaseMs: number,
  limit: number = N8N_DISPATCH_SWEEP_BATCH_LIMIT,
): Promise<{ ready: PendingN8nDispatch[]; waitingOnExport: number; gaveUp: number }> {
  const staleBefore = new Date(now.getTime() - leaseMs).toISOString();

  // Two separate conditional fetches, same reasoning this codebase already established for
  // chitChatsQuoteStore.ts/fulfillmentNotificationOutbox.ts/fulfillmentNotificationRetrySweep.ts:
  // the exact PostgREST `.or()` grouping for "claimedAt IS NULL OR claimedAt < X" hasn't been
  // verified against a live project.
  const selectCols =
    "id, reference, contactName, contactEmail, totalCents, subtotalCents, shippingCents, taxCents, shippingAddress, orderNotes, squareLocationId, n8nDispatchAttempts";
  const unclaimed = await supabaseAdmin
    .from("MapleOrder")
    .select(selectCols)
    .eq("status", "PAID")
    .is("n8nDispatchedAt", null)
    .is("n8nDispatchClaimedAt", null)
    .order("createdAt", { ascending: true })
    .limit(limit);
  const stale = await supabaseAdmin
    .from("MapleOrder")
    .select(selectCols)
    .eq("status", "PAID")
    .is("n8nDispatchedAt", null)
    .lt("n8nDispatchClaimedAt", staleBefore)
    .order("createdAt", { ascending: true })
    .limit(limit);

  const orders = [...(unclaimed.data ?? []), ...(stale.data ?? [])].slice(0, limit) as PendingOrderRow[];
  if (orders.length === 0) return { ready: [], waitingOnExport: 0, gaveUp: 0 };

  const orderIds = orders.map((o) => o.id);
  const { data: lineRows } = await supabaseAdmin
    .from("MapleOrderLine")
    .select("id, orderId, productName, categorySlug, colourName, quantity, sizeBreakdown, unitPriceCents, lineTotalCents, customizationType, designProjectId, designSnapshot")
    .in("orderId", orderIds);
  const linesByOrder = new Map<string, PendingOrderLineRow[]>();
  for (const line of (lineRows ?? []) as PendingOrderLineRow[]) {
    const list = linesByOrder.get(line.orderId) ?? [];
    list.push(line);
    linesByOrder.set(line.orderId, list);
  }

  const ready: PendingN8nDispatch[] = [];
  let waitingOnExport = 0;
  let gaveUp = 0;

  for (const order of orders) {
    const lines = linesByOrder.get(order.id) ?? [];
    const inventory = await buildFileInventory(supabaseAdmin, lines);
    if (!isOrderReadyForN8nDispatch(inventory.map((i) => ({ designProjectId: i.designProjectId, exportStatus: i.exportStatus })))) {
      waitingOnExport++;
      continue;
    }
    if (order.n8nDispatchAttempts >= MAX_N8N_DISPATCH_ATTEMPTS) {
      gaveUp++;
      continue;
    }

    const addressRecord = order.shippingAddress as
      | { fulfillmentMethod?: "delivery" | "pickup"; pickupLocation?: { label: string; addressLine1: string; addressLine2: string; city: string; province: string; postalCode: string; hours: { days: string; time: string }[] } }
      | null;
    const fulfillment =
      addressRecord?.fulfillmentMethod === "pickup" && addressRecord.pickupLocation
        ? {
            method: "pickup" as const,
            pickupLabel: addressRecord.pickupLocation.label,
            pickupAddressLine: `${addressRecord.pickupLocation.addressLine1}, ${addressRecord.pickupLocation.addressLine2}, ${addressRecord.pickupLocation.city}, ${addressRecord.pickupLocation.province} ${addressRecord.pickupLocation.postalCode}`,
            pickupHoursLines: addressRecord.pickupLocation.hours.map((h) => `${h.days}: ${h.time}`),
          }
        : { method: "delivery" as const };
    const amountBreakdown =
      order.subtotalCents != null ? { subtotalCents: order.subtotalCents, shippingCents: order.shippingCents ?? 0, taxCents: order.taxCents ?? 0 } : undefined;

    const payload = buildN8nOrderConfirmationPayload({
      orderId: order.id,
      reference: order.reference,
      contactName: order.contactName,
      contactEmail: order.contactEmail,
      totalCents: order.totalCents,
      amountBreakdown,
      fulfillment,
      orderNotes: order.orderNotes,
      lines: lines.map((line, i) => ({
        id: line.id,
        productName: line.productName,
        categorySlug: line.categorySlug,
        colourName: line.colourName,
        quantity: line.quantity,
        sizeBreakdown: line.sizeBreakdown,
        unitPriceCents: line.unitPriceCents ?? undefined,
        lineTotalCents: line.lineTotalCents ?? undefined,
        customizationType: line.customizationType,
        designProjectId: line.designProjectId,
        designSnapshot: line.designSnapshot,
        exportStatus: inventory[i]?.exportStatus ?? null,
        productionFiles: inventory[i]?.production ?? [],
        previewFiles: inventory[i]?.preview ?? [],
      })),
    });

    const n8nWebhookUrl = process.env.N8N_ORDER_CONFIRMATION_WEBHOOK_URL;
    const dispatchOptions = { orderSquareLocationId: order.squareLocationId };
    ready.push({
      orderId: order.id,
      reference: order.reference,
      dispatchAttempts: order.n8nDispatchAttempts,
      payload,
      send: async () => {
        if (!n8nWebhookUrl || !canDispatchRealFulfillmentSideEffect(undefined, undefined, dispatchOptions)) {
          captureSimulatedDispatch({
            kind: "n8n-order-confirmation",
            reference: order.reference,
            reason: n8nWebhookUrl ? "not a Production deployment with a Production Square environment" : "N8N_ORDER_CONFIRMATION_WEBHOOK_URL is not configured",
            detail: payload,
          });
          // Simulated dispatch is treated as a confirmed "send" for outbox purposes -- exactly
          // mirroring the old inline code's behavior, where the simulated branch was the deliberate
          // alternative to a real fetch, never a failure to retry. Outside Production this sweep
          // will therefore mark every ready order dispatched (simulated) on its first attempt.
          return true;
        }
        try {
          const res = await fetch(n8nWebhookUrl, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
          return res.ok;
        } catch (err) {
          console.error("[checkout] n8n order-confirmation webhook failed:", err);
          return false;
        }
      },
    });
  }

  return { ready, waitingOnExport, gaveUp };
}

export async function markN8nDispatchAttempt(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabaseAdmin: SupabaseClient<any, any, any>,
  orderId: string,
  attempts: number,
): Promise<void> {
  await supabaseAdmin.from("MapleOrder").update({ n8nDispatchAttempts: attempts }).eq("id", orderId);
}

export interface N8nDispatchSweepResult {
  scanned: number;
  dispatched: number;
  stillPending: number;
  waitingOnExport: number;
  gaveUp: number;
}

/** Attempts dispatch for each ready order, in order, via the outbox's claim/send/markSent CAS --
 *  mirrors sweepPendingFulfillmentNotifications's structure exactly. `markAttempt` is called
 *  BEFORE each dispatch (so a crash mid-send still counts), but ONLY for orders already filtered
 *  to `ready` by findPendingN8nDispatches -- an order still waiting on export is never passed in
 *  here at all, so it can never burn attempt budget for something that isn't its fault. */
export async function sweepPendingN8nDispatches(
  outbox: N8nDispatchOutbox,
  now: Date,
  found: { ready: PendingN8nDispatch[]; waitingOnExport: number; gaveUp: number },
  markAttempt: (orderId: string, attempts: number) => Promise<void>,
): Promise<N8nDispatchSweepResult> {
  let dispatched = 0;
  let stillPending = 0;

  for (const order of found.ready) {
    await markAttempt(order.orderId, order.dispatchAttempts + 1);
    const result = await dispatchN8nOrderConfirmation(outbox, order.orderId, now, order.send);
    if (result === "sent" || result === "already_sent") dispatched++;
    else stillPending++;
  }

  return {
    scanned: found.ready.length + found.waitingOnExport + found.gaveUp,
    dispatched,
    stillPending,
    waitingOnExport: found.waitingOnExport,
    gaveUp: found.gaveUp,
  };
}
