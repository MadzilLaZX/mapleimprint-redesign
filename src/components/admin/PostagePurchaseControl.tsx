"use client";

import { useState } from "react";

/** Staff-facing "request postage" action for a delivery order with a stored Chit Chats quote
 *  (src/app/(admin)/admin/(dashboard)/orders/[reference]/page.tsx). Always reaches a clear,
 *  honest error today -- purchasePostageForOrder's underlying purchaser is a deliberate throwing
 *  stub (chitChatsPostagePurchase.ts), since Chit Chats has no sandbox/test environment and
 *  implementing the real call would create a route that could spend real money the moment it's
 *  reachable. This control exists so staff see a real, discoverable "what's next" action and an
 *  honest "not available yet" message, rather than this feature not existing in the UI at all. */
export function PostagePurchaseControl({ reference }: { reference: string }) {
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);

  async function handleRequestPostage() {
    setSubmitting(true);
    setResult(null);
    try {
      const res = await fetch(`/api/admin/orders/${reference}/purchase-postage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const json = await res.json();
      if (!res.ok) {
        setIsError(true);
        setResult(json.error ?? "Couldn't purchase postage for this order.");
        return;
      }
      setIsError(false);
      setResult("Postage purchased.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mt-3 rounded-xl bg-canvas p-3">
      <button
        type="button"
        disabled={submitting}
        onClick={handleRequestPostage}
        className="rounded-full border border-sand px-4 py-2 text-xs font-semibold text-ink-900 hover:bg-white disabled:opacity-50"
      >
        Request postage
      </button>
      {result && (
        <p className={`mt-2 text-xs ${isError ? "text-crimson" : "text-ink-900"}`}>{result}</p>
      )}
    </div>
  );
}
