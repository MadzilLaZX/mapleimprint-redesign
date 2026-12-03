"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { QUOTE_STATUSES, QUOTE_STATUS_LABELS, type QuoteStatus } from "@/lib/checkout/quoteStatus";

/** Staff-facing status control for a single quote (src/app/(admin)/admin/(dashboard)/quotes/
 *  [reference]/page.tsx). Unlike OrderFulfillmentControl, every status is always selectable --
 *  there's no state machine to mirror here (see the API route's own comment for why). A
 *  confirmation step is deliberately included for WON/LOST/CANCELLED specifically: those read as
 *  final outcomes to a customer-facing sales process, and this control has no undo button. */
export function QuoteStatusControl({ reference, currentStatus }: { reference: string; currentStatus: QuoteStatus }) {
  const router = useRouter();
  const [pending, setPending] = useState<QuoteStatus | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const FINAL_STATUSES: readonly QuoteStatus[] = ["WON", "LOST", "CANCELLED"];

  async function commit(toStatus: QuoteStatus) {
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/admin/quotes/${reference}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ toStatus }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Couldn't update quote status.");
        return;
      }
      setPending(null);
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  function handleSelect(toStatus: QuoteStatus) {
    if (toStatus === currentStatus) return;
    if (FINAL_STATUSES.includes(toStatus)) {
      setPending(toStatus);
      return;
    }
    commit(toStatus);
  }

  return (
    <div className="rounded-[24px] bg-white p-6">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">Quote status</p>

      {error && <p className="mt-3 rounded-lg bg-crimson/10 px-3 py-2 text-xs font-medium text-crimson">{error}</p>}

      {pending ? (
        <div className="mt-4 space-y-3 rounded-xl bg-canvas p-3">
          <p className="text-sm text-ink-900">
            Mark this quote <strong>{QUOTE_STATUS_LABELS[pending]}</strong>? This doesn&apos;t notify the customer or
            change anything else — it just updates what staff see.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => commit(pending)}
              className="flex-1 rounded-full bg-ink-900 px-5 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              Confirm {QUOTE_STATUS_LABELS[pending]}
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => setPending(null)}
              className="flex-1 rounded-full border border-sand px-5 py-2 text-sm font-semibold text-ink-900 disabled:opacity-50"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <select
          value={currentStatus}
          disabled={submitting}
          onChange={(e) => handleSelect(e.target.value as QuoteStatus)}
          className="mt-3 w-full rounded-full border border-sand px-4 py-2 text-sm disabled:opacity-50"
        >
          {QUOTE_STATUSES.map((status) => (
            <option key={status} value={status}>
              {QUOTE_STATUS_LABELS[status]}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
