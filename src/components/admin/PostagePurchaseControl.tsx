"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

interface ShipmentSnapshot {
  id: string;
  status: string;
  trackingUrl: string | null;
  carrierTrackingCode: string | null;
  postageLabelPngUrl: string | null;
  postageLabelPdfUrl: string | null;
  postageLabelZplUrl: string | null;
  purchaseAmount: string | null;
}

/** Staff-facing "purchase postage" action for a delivery order with a stored Chit Chats quote
 *  (src/app/(admin)/admin/(dashboard)/orders/[reference]/page.tsx). Always reaches a clear,
 *  honest 503 "not available yet" today -- the real adapter (chitChatsPostagePurchase.ts) is
 *  fully implemented against Chit Chats' confirmed API contract, but stays behind a server-side
 *  gate (CHIT_CHATS_POSTAGE_PURCHASE_ENABLED) that defaults to disabled and has never been turned
 *  on in any environment this codebase can reach. This control shows every field the directive
 *  asked for (order reference, destination, service, quoted cost, current shipment id/tracking
 *  reference, and a required confirm step) so staff can review exactly what they're about to buy
 *  -- not because it works yet, but so the real workflow doesn't have to be designed from scratch
 *  under launch pressure later. */
export function PostagePurchaseControl({
  reference,
  carrier,
  service,
  postageType,
  originalQuotedCents,
  chitChatsShipmentId,
  destinationSummary,
}: {
  reference: string;
  carrier: string;
  service: string;
  /** Derived from the stored quote's serviceCode (postageTypeFromServiceCode) -- null when it
   *  can't be determined (e.g. a historical row from before that column existed), in which case
   *  purchasing is disabled entirely rather than guessing a postage type to buy with. */
  postageType: string | null;
  originalQuotedCents: number;
  chitChatsShipmentId: string;
  destinationSummary: string;
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shipment, setShipment] = useState<ShipmentSnapshot | null>(null);
  const [outcome, setOutcome] = useState<"purchased" | "already_purchased" | "reconciliation_required" | null>(null);

  async function handleConfirmPurchase() {
    if (!postageType) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/orders/${reference}/purchase-postage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: true, postageType }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Couldn't purchase postage for this order.");
        if (json.outcome === "ambiguous") setOutcome("reconciliation_required");
        return;
      }
      setOutcome(json.outcome);
      setShipment(json.shipment ?? null);
      router.refresh();
    } finally {
      setSubmitting(false);
      setConfirming(false);
    }
  }

  return (
    <div className="mt-3 space-y-2 rounded-xl bg-canvas p-3">
      <dl className="space-y-1 text-xs text-ink-900">
        <div className="flex justify-between">
          <dt className="text-muted">Order</dt>
          <dd>{reference}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-muted">Destination</dt>
          <dd className="text-right">{destinationSummary}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-muted">Service</dt>
          <dd>
            {carrier} — {service}
          </dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-muted">Quoted cost</dt>
          <dd>${(originalQuotedCents / 100).toFixed(2)}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-muted">Draft shipment</dt>
          <dd className="font-mono">{chitChatsShipmentId}</dd>
        </div>
      </dl>

      {!postageType && (
        <p className="text-xs text-muted">
          This quote doesn&apos;t have a known postage type on file -- purchasing isn&apos;t available for it.
        </p>
      )}

      {error && <p className="rounded-lg bg-crimson/10 px-3 py-2 text-xs font-medium text-crimson">{error}</p>}

      {outcome === "already_purchased" && (
        <p className="rounded-lg bg-emerald-900/10 px-3 py-2 text-xs font-medium text-ink-900">
          Postage for this shipment was already purchased{shipment?.purchaseAmount ? ` ($${shipment.purchaseAmount})` : ""} -- no new charge
          was made.
        </p>
      )}
      {outcome === "purchased" && (
        <p className="rounded-lg bg-emerald-900/10 px-3 py-2 text-xs font-medium text-ink-900">
          Postage purchased{shipment?.purchaseAmount ? ` ($${shipment.purchaseAmount})` : ""}.{" "}
          {shipment?.trackingUrl && (
            <a href={shipment.trackingUrl} target="_blank" rel="noopener noreferrer" className="underline">
              Tracking
            </a>
          )}
        </p>
      )}
      {outcome === "reconciliation_required" && (
        <p className="rounded-lg bg-crimson/10 px-3 py-2 text-xs font-medium text-crimson">
          This purchase&apos;s outcome couldn&apos;t be confirmed. Do not click purchase again yet -- wait a moment, then reopen this page to
          re-check the shipment&apos;s real status with Chit Chats before trying again.
        </p>
      )}

      {postageType && !confirming && (
        <button
          type="button"
          disabled={submitting}
          onClick={() => setConfirming(true)}
          className="rounded-full border border-sand px-4 py-2 text-xs font-semibold text-ink-900 hover:bg-white disabled:opacity-50"
        >
          Purchase postage
        </button>
      )}
      {postageType && confirming && (
        <div className="space-y-2">
          <p className="text-xs font-medium text-ink-900">
            Purchase {carrier} — {service} postage for ${(originalQuotedCents / 100).toFixed(2)}? This cannot be undone from this app.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={handleConfirmPurchase}
              className="flex-1 rounded-full bg-ink-900 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
            >
              Confirm purchase
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => setConfirming(false)}
              className="flex-1 rounded-full border border-sand px-4 py-2 text-xs font-semibold text-ink-900 disabled:opacity-50"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
