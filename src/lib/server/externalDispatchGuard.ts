/** Single source of truth for whether this deployment is allowed to cause a REAL external side
 *  effect -- one a third party (n8n's production automation, a real shared Google Sheet/Drive
 *  folder, Chit Chats' real account, a human's inbox) would see or act on -- as opposed to
 *  simulating it and capturing it locally instead.
 *
 *  Round 3B's safety audit found N8N_ORDER_CONFIRMATION_WEBHOOK_URL fires unconditionally the
 *  moment any order reaches PAID, gated only by "is the env var set" -- true on Preview, which
 *  carries real Square Sandbox credentials. The same shape of gap (a feature flag or credential's
 *  mere presence, with no cross-check against which deployment this actually is) existed or could
 *  trivially recur for every other integration this round's audit covered (Sheets order/refund
 *  logging, Chit Chats postage purchase). This function is the one mandatory second check every
 *  one of those call sites now goes through.
 *
 *  Reuses squareEnvironmentGuard.ts's own vercelEnv/squareEnv pairing rather than inventing a
 *  second notion of "is this really Production" -- that pairing is already the one value this
 *  codebase refuses to let drift (squareEnvironmentGuard throws on a mismatch before any payment
 *  is even taken), so anchoring fulfillment dispatch to the same pairing means a misconfigured
 *  Preview that somehow also carried real Production-shaped credentials for some OTHER integration
 *  still can't dispatch: Square's own environment would have to also claim "production" for that,
 *  which would itself already be refused elsewhere.
 *
 *  Round 3C's audit found this deployment-level pairing is necessary but not sufficient: it only
 *  proves "this deployment is genuinely Production," never "this specific order row actually came
 *  from a Production checkout" -- a Sandbox-shaped order manually imported, migrated, or
 *  reprocessed into the Production database (data-migration mistake, manual staff reprocessing of
 *  an old/synthetic row, a background job pointed at the wrong table) would still pass the
 *  deployment check and dispatch a REAL side effect for what was actually a test transaction.
 *  `orderSquareLocationId` closes that gap: every MapleOrder row already stores the
 *  `squareLocationId` the checkout route resolved at creation time (see
 *  src/app/api/checkout/pay/route.ts), and Sandbox/Production are entirely separate Square
 *  accounts with their own location ids -- so a genuine Production order's stored location id can
 *  only ever match the CURRENT deployment's own configured location id if it was truly created
 *  under this same Production Square account. Passing it is opt-in (callers that only need the
 *  blanket deployment check, e.g. the admin diagnostic routes and the Chit Chats purchase flag,
 *  keep calling this with no arguments) -- every call site that already has an order's own row in
 *  hand now threads it through.
 *
 *  Deliberately returns false rather than throwing -- every call site treats "not allowed" as
 *  "simulate or locally capture instead," never as a request failure. The thing that must never
 *  happen is a real dispatch outside Production; an order that otherwise completed successfully
 *  must never be turned into an error just because its fulfillment side effects were simulated. */
export function canDispatchRealFulfillmentSideEffect(
  vercelEnv: string | undefined = process.env.VERCEL_ENV,
  squareEnv: string | undefined = process.env.NEXT_PUBLIC_SQUARE_ENVIRONMENT,
  options?: {
    /** The specific order row's own stored squareLocationId -- omit when there is no particular
     *  order in hand (a general deployment-capability check, not a per-order dispatch decision). */
    orderSquareLocationId?: string | null;
    currentSquareLocationId?: string | undefined;
  },
): boolean {
  if (vercelEnv !== "production" || squareEnv !== "production") return false;
  const orderSquareLocationId = options?.orderSquareLocationId;
  if (orderSquareLocationId == null) return true;
  const currentSquareLocationId = options?.currentSquareLocationId ?? process.env.NEXT_PUBLIC_SQUARE_LOCATION_ID;
  return orderSquareLocationId === currentSquareLocationId;
}

export interface SimulatedDispatchRecord {
  /** Short, stable identifier for which integration this would have been -- e.g.
   *  "n8n-order-confirmation", "sheets-order-row", "sheets-refund-row", "chitchats-postage-purchase". */
  kind: string;
  reference: string;
  reason: string;
  at: string;
  detail?: unknown;
}

// In-process, non-persistent capture of what WOULD have been dispatched, so a blocked dispatch is
// observable (Phase 3's local test-fulfillment receiver) instead of a silent no-op. This is a
// development/debugging aid only -- not a durable store, not shared across serverless instances,
// and reset on every cold start. Capped so a long-lived instance can't grow this unboundedly.
const MAX_CAPTURED = 200;
const simulatedDispatchLog: SimulatedDispatchRecord[] = [];

export function captureSimulatedDispatch(record: Omit<SimulatedDispatchRecord, "at">): void {
  simulatedDispatchLog.push({ ...record, at: new Date().toISOString() });
  if (simulatedDispatchLog.length > MAX_CAPTURED) simulatedDispatchLog.shift();
  console.warn(`[fulfillment-guard] Simulated (not really dispatched): ${record.kind} for ${record.reference} -- ${record.reason}`);
}

export function getSimulatedDispatchLog(): readonly SimulatedDispatchRecord[] {
  return simulatedDispatchLog;
}

/** Test-only reset -- keeps each test's capture log independent of whatever earlier tests in the
 *  same process already pushed into the shared module-level array. */
export function clearSimulatedDispatchLog(): void {
  simulatedDispatchLog.length = 0;
}
