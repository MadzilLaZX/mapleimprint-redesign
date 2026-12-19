import type { SupabaseClient } from "@supabase/supabase-js";
import { ShippingRateUnavailableError } from "./canadaPostShippingProvider.ts";
import type { ChitChatsQuoteStore } from "./chitChatsQuoteStore.ts";
import { chitChatsShipmentUrl, chitChatsShipmentBuyUrl, chitChatsRequestHeaders } from "../server/chitChatsClient.ts";
import { CHIT_CHATS_REQUEST_TIMEOUT_MS } from "./chitChatsShippingProvider.ts";
import { isChitChatsPostagePurchaseEnabled, ChitChatsPostagePurchaseDisabledError } from "./chitChatsPostagePurchaseGate.ts";
import { isPostagePurchaseClaimEnabled } from "./postagePurchaseClaimGate.ts";
import {
  SupabaseChitChatsPostagePurchaseClaimStore,
  ChitChatsPostagePurchaseClaimSchemaError,
  type ChitChatsPostagePurchaseClaimStore,
} from "./chitChatsPostagePurchaseClaim.ts";

export { ChitChatsPostagePurchaseDisabledError } from "./chitChatsPostagePurchaseGate.ts";

// Real (non-stub) PATCH /clients/<client_id>/shipments/{id}/buy adapter -- gated OFF by
// isChitChatsPostagePurchaseEnabled() (chitChatsPostagePurchaseGate.ts), which defaults to
// disabled and must be explicitly, deliberately turned on by an operator. Chit Chats has no
// sandbox: the only reachable account is a real production one, so this code path is written and
// tested entirely against mocked HTTP responses (chitChatsPostagePurchase.test.ts) and has NEVER
// been exercised against the real endpoint in any round of this engagement. Mirrors the exact
// error-handling shape fetchChitChatsRates (chitChatsShippingProvider.ts) already established:
// credential-check -> request -> network-failure catch -> status handling -> parse-failure catch.
//
// Response/error shapes below (envelope `{ "shipment": {...} }` on success, `{ "error": {
// "message": "..." } }` on failure, `postage_type` as the one request field) are taken from Chit
// Chats' own published OpenAPI spec (https://chitchats.com/docs/api/v1), not invented.

export interface ChitChatsShipmentSnapshot {
  id: string;
  /** Chit Chats' own authoritative lifecycle state for this shipment -- confirmed enum values
   *  include "unpaid", "pending", "ready" (postage purchased), "postage_requested" (a buy request
   *  was accepted and is still being processed -- buying "can take a few seconds" per Chit Chats'
   *  own docs), and "postage_purchase_failed". Typed as `string`, not a literal union, so an
   *  unrecognized future value never fails to parse -- callers that branch on specific values
   *  already treat anything else conservatively (see purchasePostageForOrder below). */
  status: string;
  trackingUrl: string | null;
  carrierTrackingCode: string | null;
  postageLabelPngUrl: string | null;
  postageLabelPdfUrl: string | null;
  postageLabelZplUrl: string | null;
  /** String, not a number -- mirrors Chit Chats' own wire format (same posture as `purchase_amount`
   *  on rate entries elsewhere in this codebase); null until a purchase has actually succeeded. */
  purchaseAmount: string | null;
}

interface ChitChatsRawShipment {
  id?: string;
  status?: string;
  tracking_url?: string | null;
  carrier_tracking_code?: string | null;
  postage_label_png_url?: string | null;
  postage_label_pdf_url?: string | null;
  postage_label_zpl_url?: string | null;
  purchase_amount?: string | null;
}

interface ChitChatsShipmentEnvelope {
  shipment?: ChitChatsRawShipment;
}

function mapChitChatsShipmentSnapshot(raw: ChitChatsRawShipment): ChitChatsShipmentSnapshot {
  return {
    id: raw.id ?? "",
    status: typeof raw.status === "string" ? raw.status : "unknown",
    trackingUrl: raw.tracking_url ?? null,
    carrierTrackingCode: raw.carrier_tracking_code ?? null,
    postageLabelPngUrl: raw.postage_label_png_url ?? null,
    postageLabelPdfUrl: raw.postage_label_pdf_url ?? null,
    postageLabelZplUrl: raw.postage_label_zpl_url ?? null,
    purchaseAmount: raw.purchase_amount ?? null,
  };
}

export class ChitChatsPostageAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ChitChatsPostageAuthError";
  }
}

export class ChitChatsPostageValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ChitChatsPostageValidationError";
  }
}

/** Thrown whenever real postage purchasing is enabled (CHIT_CHATS_POSTAGE_PURCHASE_ENABLED=true)
 *  but durable, cross-instance purchase-claim coordination is not -- either because the claim
 *  gate itself is off, or because the claim store hit a real database error (most likely:
 *  migration 019 isn't applied). This is a hard fail-closed boundary, not a graceful degradation:
 *  once real purchasing can spend real money, this codebase never falls back to the weaker
 *  same-process-only lock (postagePurchaseInFlight) for the sake of "working anyway" -- a billable
 *  operation either has real cross-instance duplicate-purchase protection or it does not run at
 *  all. See purchasePostageForOrder below for the exact decision tree. */
export class ChitChatsPostagePurchaseCoordinationRequiredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ChitChatsPostagePurchaseCoordinationRequiredError";
  }
}

/** The outcome of a purchase attempt could not be confirmed either way (a network failure/timeout
 *  during the PATCH call itself, or a 2xx response this code couldn't parse) -- NEVER treated as a
 *  confirmed failure (which would make it look safe to retry) or a confirmed success (which would
 *  make this code claim postage was bought when it might not have been). The one safe recovery
 *  path is re-checking the shipment's own status via fetchChitChatsShipment on the NEXT attempt --
 *  see purchasePostageForOrder's preflight check below -- never an automatic retry of the buy call
 *  itself. */
export class ChitChatsPostageAmbiguousOutcomeError extends Error {
  public readonly chitChatsShipmentId: string;
  constructor(chitChatsShipmentId: string, message: string) {
    super(message);
    this.name = "ChitChatsPostageAmbiguousOutcomeError";
    this.chitChatsShipmentId = chitChatsShipmentId;
  }
}

async function parseErrorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: { message?: unknown } };
    return typeof body?.error?.message === "string" ? body.error.message : "";
  } catch {
    return "";
  }
}

/** Real (non-stub), read-only GET /clients/<client_id>/shipments/{id} -- always safe to call,
 *  never gated, never spends money. This is the one mechanism this round relies on for durable,
 *  migration-free duplicate-purchase protection: Chit Chats' own `status` field is authoritative
 *  and persists on their side regardless of how many Supabase rows or server instances this app
 *  has, so checking it immediately before every buy attempt is a real safeguard, not a
 *  best-effort guess. */
export async function fetchChitChatsShipment(chitChatsShipmentId: string): Promise<ChitChatsShipmentSnapshot> {
  let url: string;
  let headers: Record<string, string>;
  try {
    url = chitChatsShipmentUrl(chitChatsShipmentId);
    headers = chitChatsRequestHeaders();
  } catch {
    throw new Error("Chit Chats credentials are not configured -- cannot check this shipment's status.");
  }

  let response: Response;
  try {
    response = await fetch(url, { headers, signal: AbortSignal.timeout(CHIT_CHATS_REQUEST_TIMEOUT_MS) });
  } catch {
    throw new Error("Couldn't reach Chit Chats to check this shipment's status.");
  }

  if (response.status === 401) {
    throw new ChitChatsPostageAuthError("Chit Chats rejected our credentials while checking this shipment's status.");
  }
  if (response.status === 404) {
    throw new Error("Chit Chats has no record of this shipment.");
  }
  if (!response.ok) {
    throw new Error(`Chit Chats couldn't return this shipment's status (status ${response.status}).`);
  }

  let data: ChitChatsShipmentEnvelope;
  try {
    data = (await response.json()) as ChitChatsShipmentEnvelope;
  } catch {
    throw new Error("Chit Chats returned an unreadable response while checking this shipment's status.");
  }
  if (!data.shipment?.id) {
    throw new Error("Chit Chats' response didn't include shipment details.");
  }
  return mapChitChatsShipmentSnapshot(data.shipment);
}

/** MapleOrderShippingQuote.serviceCode stores the SAME `id` mapChitChatsRateEntries produces for a
 *  rate option -- `chitchats-${postage_type}` (chitChatsShippingProvider.ts). This recovers the
 *  real `postage_type` Chit Chats' buy endpoint needs from that stored value, so the admin
 *  purchase control never has to guess or default to "unknown" (which purchasePostageViaChitChats
 *  explicitly refuses to buy with). Returns null -- never a guessed fallback -- for historical
 *  rows written before the serviceCode column existed, or any value that doesn't match the
 *  expected shape. */
export function postageTypeFromServiceCode(serviceCode: string | null): string | null {
  if (!serviceCode?.startsWith("chitchats-")) return null;
  const postageType = serviceCode.slice("chitchats-".length);
  return postageType || null;
}

export type ChitChatsPostagePurchaser = (chitChatsShipmentId: string, postageType: string) => Promise<ChitChatsShipmentSnapshot>;

/** The real PATCH /shipments/{id}/buy call. Gated OFF by default (isChitChatsPostagePurchaseEnabled)
 *  -- throws ChitChatsPostagePurchaseDisabledError unconditionally unless an operator has explicitly
 *  set CHIT_CHATS_POSTAGE_PURCHASE_ENABLED=true, which has never been done in any environment this
 *  round has access to. NOT the default export's old unconditional-throw stub -- that behavior now
 *  lives entirely in the gate, so this function is honest about exactly one thing standing between
 *  "implemented" and "reachable." */
const purchasePostageViaChitChats: ChitChatsPostagePurchaser = async (chitChatsShipmentId, postageType) => {
  if (!isChitChatsPostagePurchaseEnabled()) {
    throw new ChitChatsPostagePurchaseDisabledError();
  }
  if (!postageType.trim() || postageType === "unknown") {
    throw new ChitChatsPostageValidationError("A specific postage_type is required to purchase postage -- refusing to guess one.");
  }

  let url: string;
  let headers: Record<string, string>;
  try {
    url = chitChatsShipmentBuyUrl(chitChatsShipmentId);
    headers = chitChatsRequestHeaders();
  } catch {
    throw new Error("Chit Chats credentials are not configured -- cannot purchase postage.");
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ postage_type: postageType }),
      signal: AbortSignal.timeout(CHIT_CHATS_REQUEST_TIMEOUT_MS),
    });
  } catch {
    // Network failure or timeout DURING the buy call itself -- Chit Chats may have already
    // processed the purchase and we simply never heard back. Must not be reported as a failure
    // (which would read as "safe to try again" and risk a second real purchase) and must not be
    // auto-retried here.
    throw new ChitChatsPostageAmbiguousOutcomeError(
      chitChatsShipmentId,
      "Chit Chats didn't respond in time -- we can't confirm whether this purchase went through. Check this shipment's status before trying again.",
    );
  }

  if (response.status === 401) {
    throw new ChitChatsPostageAuthError("Chit Chats rejected our credentials -- postage was not purchased.");
  }
  if (response.status === 400) {
    const detail = await parseErrorMessage(response);
    throw new ChitChatsPostageValidationError(detail || "Chit Chats rejected this purchase request -- postage was not purchased.");
  }
  if (response.status === 404) {
    throw new Error("Chit Chats has no record of this shipment -- postage was not purchased.");
  }
  if (!response.ok) {
    throw new Error(`Chit Chats couldn't complete this purchase (status ${response.status}) -- postage was not purchased.`);
  }

  let data: ChitChatsShipmentEnvelope;
  try {
    data = (await response.json()) as ChitChatsShipmentEnvelope;
  } catch {
    // A 2xx status but an unreadable body: Chit Chats says this succeeded but we can't read the
    // details. Same ambiguous treatment as a network failure -- we genuinely don't know enough to
    // call this a confirmed success, and it must not be confused with one.
    throw new ChitChatsPostageAmbiguousOutcomeError(
      chitChatsShipmentId,
      "Chit Chats returned a successful status but an unreadable response. Check this shipment's status before trying again.",
    );
  }
  if (!data.shipment?.id) {
    throw new ChitChatsPostageAmbiguousOutcomeError(
      chitChatsShipmentId,
      "Chit Chats' response didn't include shipment details. Check this shipment's status before trying again.",
    );
  }

  return mapChitChatsShipmentSnapshot(data.shipment);
};

export type PostagePurchaseOutcome =
  | { kind: "purchased"; shipment: ChitChatsShipmentSnapshot }
  | { kind: "already_purchased"; shipment: ChitChatsShipmentSnapshot }
  /** Chit Chats' own status says a purchase is currently being processed (status
   *  "postage_requested") -- NOT safe to attempt another buy call; staff should wait briefly and
   *  check again, which re-runs the same safe preflight GET rather than ever retrying buy blindly. */
  | { kind: "reconciliation_required"; shipment: ChitChatsShipmentSnapshot };

/**
 * Purchases postage for an already-quoted, already-paid order's shipment, then marks the quote
 * row purchased so cleanup (ChitChatsQuoteStore.deleteExpiredUnpurchased) can never remove it
 * afterward. NOT called anywhere in this codebase today -- see this file's header for the two
 * conditions that must both hold before a real caller wires this in.
 *
 * Idempotent against being called twice for the same fingerprint: if the quote has no
 * chitChatsShipmentId (never actually quoted through a real fetcher) this throws rather than
 * inventing a shipment to buy postage for.
 */
export async function purchasePostageForQuote(
  quoteStore: ChitChatsQuoteStore,
  fingerprint: string,
  postageType: string,
  now: Date,
  purchaser: ChitChatsPostagePurchaser = purchasePostageViaChitChats,
): Promise<ChitChatsShipmentSnapshot> {
  const quote = await quoteStore.findReady(fingerprint, now);
  if (!quote) {
    throw new ShippingRateUnavailableError("This shipping quote has expired or was never completed -- it cannot be purchased.");
  }
  if (quote.purchasedAt) {
    throw new Error("This quote's postage has already been purchased.");
  }
  if (!quote.chitChatsShipmentId) {
    throw new Error("This quote has no associated Chit Chats shipment id -- nothing to purchase postage for.");
  }

  const shipment = await purchaser(quote.chitChatsShipmentId, postageType);
  await quoteStore.markPurchased(fingerprint, now);
  return shipment;
}

/**
 * The admin-facing counterpart to purchasePostageForQuote above, for a STAFF MEMBER deliberately
 * acting on one specific, already-known order -- not the checkout-time concurrency/dedup path
 * (ChitChatsQuoteStore, keyed by fingerprint), which exists to prevent two SIMULTANEOUS checkout
 * requests from creating duplicate quotes.
 *
 * Duplicate-purchase protection here is deliberately NOT a new database column (MapleOrderShippingQuote,
 * migration 015, has no "purchasedAt" -- adding one needs a migration, and Supabase staging access
 * has been unavailable this round to safely test one against). Instead, this always consults Chit
 * Chats' OWN authoritative, durable shipment status via fetchChitChatsShipment immediately before
 * ever attempting a buy:
 *   - status "ready" (or a non-null purchase_amount): postage was already purchased, by this or any
 *     earlier attempt (including one whose own response we never saw) -- returns "already_purchased",
 *     never calls buy again.
 *   - status "postage_requested": a purchase is actively being processed right now -- returns
 *     "reconciliation_required", never calls buy again (this is the one case this round concluded a
 *     narrow, safe poll -- re-running this same function -- is justified; see
 *     docs/shipping-configuration.md section 8).
 *   - any other status (unpaid/pending/postage_purchase_failed/unrecognized): safe to attempt a buy.
 * This is a real safeguard against the two realistic duplicate-purchase scenarios the directive
 * named -- a double-click/retry-after-timeout, and an already-completed purchase from an earlier
 * session -- because Chit Chats' status is checked fresh from their system every time, not read
 * from a local cache that could be stale or never written. The one gap this does NOT close is two
 * requests that both pass the preflight check in the same narrow instant before either calls buy;
 * see postagePurchaseInFlight below for the practical (not fully cross-instance-durable) mitigation,
 * and docs/shipping-configuration.md for why a fully durable fix needs a migration this round can't
 * safely add.
 */
async function attemptPurchase(
  chitChatsShipmentId: string,
  postageType: string,
  purchaser: ChitChatsPostagePurchaser,
  statusFetcher: (chitChatsShipmentId: string) => Promise<ChitChatsShipmentSnapshot>,
): Promise<PostagePurchaseOutcome> {
  let snapshot: ChitChatsShipmentSnapshot;
  try {
    snapshot = await statusFetcher(chitChatsShipmentId);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn't verify this shipment's status.";
    throw new Error(`${message} Not attempting a purchase without confirming current status first.`);
  }

  if (snapshot.status === "ready" || snapshot.purchaseAmount) {
    return { kind: "already_purchased", shipment: snapshot };
  }
  if (snapshot.status === "postage_requested") {
    return { kind: "reconciliation_required", shipment: snapshot };
  }

  const purchased = await purchaser(chitChatsShipmentId, postageType);
  return { kind: "purchased", shipment: purchased };
}

export async function purchasePostageForOrder(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabaseAdmin: SupabaseClient<any, any, any>,
  orderId: string,
  postageType: string,
  purchaser: ChitChatsPostagePurchaser = purchasePostageViaChitChats,
  statusFetcher: (chitChatsShipmentId: string) => Promise<ChitChatsShipmentSnapshot> = fetchChitChatsShipment,
  claimStore?: ChitChatsPostagePurchaseClaimStore,
): Promise<PostagePurchaseOutcome> {
  const { data: quote } = await supabaseAdmin
    .from("MapleOrderShippingQuote")
    .select("chitChatsShipmentId")
    .eq("orderId", orderId)
    .maybeSingle();
  if (!quote) {
    throw new ShippingRateUnavailableError("No stored shipping quote exists for this order -- nothing to purchase postage for.");
  }
  if (!quote.chitChatsShipmentId) {
    throw new Error("This order's quote has no associated Chit Chats shipment id -- nothing to purchase postage for.");
  }
  const chitChatsShipmentId: string = quote.chitChatsShipmentId;

  // FAIL-CLOSED INVARIANT, not a graceful degradation: once real purchasing can spend real money
  // (CHIT_CHATS_POSTAGE_PURCHASE_ENABLED=true), durable cross-instance claim coordination is
  // MANDATORY, not optional -- this function must never fall back to the weaker
  // same-process-only lock (postagePurchaseInFlight) for a billable operation, regardless of why
  // the durable claim is unavailable (gate off, migration missing, any database error). While
  // real purchasing is OFF (the only state this has ever run in), purchasePostageViaChitChats's
  // own internal gate check is an independent, unconditional backstop that makes the non-durable
  // path harmless either way -- so the fallback below is only ever reachable in a state where it
  // cannot possibly reach a real network call.
  const realPurchaseEnabled = isChitChatsPostagePurchaseEnabled();

  if (!isPostagePurchaseClaimEnabled()) {
    if (realPurchaseEnabled) {
      throw new ChitChatsPostagePurchaseCoordinationRequiredError(
        "Real postage purchasing is enabled, but durable purchase-claim coordination (POSTAGE_PURCHASE_DURABLE_CLAIM_ENABLED) is not. Refusing to purchase without it -- this is a hard safety requirement, not a configuration suggestion.",
      );
    }
    return postagePurchaseInFlight(chitChatsShipmentId, () => attemptPurchase(chitChatsShipmentId, postageType, purchaser, statusFetcher));
  }

  // Durable, cross-instance claim path -- see chitChatsPostagePurchaseClaim.ts and migration
  // 019's header for why the GET-status preflight alone (attemptPurchase above) isn't sufficient
  // across server instances.
  const store = claimStore ?? new SupabaseChitChatsPostagePurchaseClaimStore(supabaseAdmin);
  const now = new Date();
  let claim: Awaited<ReturnType<ChitChatsPostagePurchaseClaimStore["claim"]>>;
  try {
    claim = await store.claim(orderId, now);
  } catch (err) {
    if (err instanceof ChitChatsPostagePurchaseClaimSchemaError) {
      if (realPurchaseEnabled) {
        // FAIL CLOSED -- never fall back to a weaker protection for a billable operation. A
        // schema error here most likely means migration 019 isn't actually applied to this
        // database yet, despite the claim gate being on.
        throw new ChitChatsPostagePurchaseCoordinationRequiredError(
          `Durable purchase-claim coordination is unavailable (${err.message}), and real postage purchasing is enabled -- refusing to purchase. Contact engineering before retrying.`,
        );
      }
      // Real purchasing is OFF -- safe to degrade to the non-durable path for rehearsal/testing
      // purposes only; purchasePostageViaChitChats's own gate check still makes a real network
      // call unreachable regardless of this fallback.
      console.error("[checkout] postage-purchase claim store unavailable, falling back to non-durable path (real purchasing is disabled, so this is safe):", err.message);
      return postagePurchaseInFlight(chitChatsShipmentId, () => attemptPurchase(chitChatsShipmentId, postageType, purchaser, statusFetcher));
    }
    throw err;
  }

  if (claim.kind === "already_purchased" || claim.kind === "reconciliation_required") {
    const snapshot = await statusFetcher(chitChatsShipmentId);
    return { kind: claim.kind, shipment: snapshot };
  }
  if (claim.kind === "claimed_by_other") {
    throw new Error("Another request is already purchasing postage for this order right now -- please wait a moment and try again.");
  }

  try {
    const outcome = await attemptPurchase(chitChatsShipmentId, postageType, purchaser, statusFetcher);
    if (outcome.kind === "purchased" || outcome.kind === "already_purchased") {
      // Both cases mean the order IS genuinely purchased (either by this call, or discovered via
      // the GET-status preflight's own independent check -- see attemptPurchase) -- mark the
      // local claim state to match reality, so no future claim attempt is needed to rediscover it.
      await store.markPurchased(orderId, claim.claimToken, now);
    } else if (outcome.kind === "reconciliation_required") {
      // Discovered via the preflight (Chit Chats itself reports `postage_requested`), not via a
      // thrown ambiguous-outcome error -- still a real "don't retry yet" signal, so the local
      // claim must reflect it too, not just release back to immediately-retryable.
      await store.markReconciliationRequired(orderId, claim.claimToken, now);
    }
    return outcome;
  } catch (err) {
    if (err instanceof ChitChatsPostageAmbiguousOutcomeError) {
      await store.markReconciliationRequired(orderId, claim.claimToken, now);
    } else {
      await store.release(orderId, claim.claimToken);
    }
    throw err;
  }
}

// Best-effort, SAME-PROCESS mutual exclusion for the realistic "staff double-clicked the same
// button" / "a retry fired while the first request was still in flight" case -- closes the narrow
// window between this function's own preflight status check and its buy call that
// fetchChitChatsShipment's result alone can't close (two requests could both observe "pending"
// before either has called buy). Deliberately NOT a claim of cross-instance/cross-process
// durability: a second request landing on a DIFFERENT warm serverless instance has no way to see
// this map. The durable backstop for "was this already bought" remains the preflight status check
// itself (Chit Chats' own record, consulted fresh every call) -- this map only removes the need to
// race it in the common single-instance case. A fully cross-instance-safe lock needs a database
// row to coordinate on, which needs a migration -- deferred this round per this file's own header.
const inFlightPurchases = new Map<string, Promise<PostagePurchaseOutcome>>();

async function postagePurchaseInFlight(
  chitChatsShipmentId: string,
  attempt: () => Promise<PostagePurchaseOutcome>,
): Promise<PostagePurchaseOutcome> {
  const existing = inFlightPurchases.get(chitChatsShipmentId);
  if (existing) return existing;

  const promise = attempt().finally(() => {
    inFlightPurchases.delete(chitChatsShipmentId);
  });
  inFlightPurchases.set(chitChatsShipmentId, promise);
  return promise;
}
