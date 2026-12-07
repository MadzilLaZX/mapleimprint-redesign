import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

// Durable, cross-instance claim for postage purchase -- see
// supabase/migrations/019_postage_purchase_claim.sql's header for the full reasoning on why this
// is needed on top of purchasePostageForOrder's existing Chit-Chats-side GET-status preflight
// (chitChatsPostagePurchase.ts): that preflight is real, durable, cross-instance protection for
// "was this already purchased," but cannot close the narrow window where two requests on two
// different server instances both observe a safe-to-buy status before either has called buy.
//
// NOT wired into purchasePostageForOrder this round -- migration 019's columns aren't applied
// anywhere, and the real buy adapter stays behind CHIT_CHATS_POSTAGE_PURCHASE_ENABLED (disabled
// everywhere this engagement can reach) regardless, so there is no live urgency; this is prepared
// so wiring it in is a call-site change once staging access returns, not a design exercise done
// under pressure right before the gate is ever turned on.
//
// Same compare-and-swap pattern as SupabaseChitChatsQuoteStore and
// SupabaseFulfillmentNotificationOutbox -- every mutating operation is a single conditional
// UPDATE matched on exact prior state.

export const DEFAULT_PURCHASE_CLAIM_LEASE_MS = 60_000;

/** Thrown when a claim-store operation hits a real database error (most likely: migration 019's
 *  columns don't exist on the target database yet). Callers must NOT treat this the same as a
 *  normal claim outcome -- see purchasePostageForOrder (chitChatsPostagePurchase.ts), which
 *  catches this specifically and falls back to the non-durable path rather than either crashing
 *  or (worse) misreading a schema error as a legitimate "already purchased" result. */
export class ChitChatsPostagePurchaseClaimSchemaError extends Error {
  constructor(message: string) {
    super(`Postage-purchase claim store database error (is migration 019 applied?): ${message}`);
    this.name = "ChitChatsPostagePurchaseClaimSchemaError";
  }
}

export type PostagePurchaseClaimOutcome =
  | { kind: "claimed"; claimToken: string }
  | { kind: "already_purchased" }
  /** The previous attempt's outcome was ambiguous and has not yet been explicitly resolved --
   *  NEVER treated as safe to retry automatically. See resolveReconciliation. */
  | { kind: "reconciliation_required" }
  /** Another caller currently holds a live claim. */
  | { kind: "claimed_by_other"; leaseExpiresAt: Date };

export interface ChitChatsPostagePurchaseClaimStore {
  /** Attempts to claim orderId's shipping quote for a purchase attempt. */
  claim(orderId: string, now: Date, leaseMs?: number): Promise<PostagePurchaseClaimOutcome>;
  /** Marks a claimed purchase as confirmed successful -- terminal. */
  markPurchased(orderId: string, claimToken: string, now: Date): Promise<boolean>;
  /** Marks a claimed purchase as ambiguous -- blocks any further claim until explicitly resolved. */
  markReconciliationRequired(orderId: string, claimToken: string, now: Date): Promise<boolean>;
  /** Releases a claim with NO persisted outcome -- used when the failure is definite and
   *  known-not-attempted (gate disabled, validation error, auth error): nothing was risked, so an
   *  immediate retry is always safe. */
  release(orderId: string, claimToken: string): Promise<boolean>;
  /** Explicitly resolves a RECONCILIATION_REQUIRED row, given the REAL answer from a fresh
   *  Chit-Chats-side GET-status check (never resolved automatically/blindly) -- either confirming
   *  the purchase actually succeeded (-> PURCHASED) or confirming it did not and it's safe to
   *  retry (-> released back to ready/null). Only applies to a row genuinely still in
   *  RECONCILIATION_REQUIRED, so a resolution call racing a NEWER claim can never clobber it. */
  resolveReconciliation(orderId: string, confirmedPurchased: boolean, now: Date): Promise<boolean>;
}

export class SupabaseChitChatsPostagePurchaseClaimStore implements ChitChatsPostagePurchaseClaimStore {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private readonly supabaseAdmin: SupabaseClient<any, any, any>;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  constructor(supabaseAdmin: SupabaseClient<any, any, any>) {
    this.supabaseAdmin = supabaseAdmin;
  }

  async claim(orderId: string, now: Date, leaseMs: number = DEFAULT_PURCHASE_CLAIM_LEASE_MS): Promise<PostagePurchaseClaimOutcome> {
    const claimToken = randomUUID();

    // Every step below checks `.error` explicitly and throws rather than falling through to the
    // next fallback query on a database-level error (e.g. migration 019's columns don't exist on
    // the target database yet) -- silently treating a column-does-not-exist error the same as
    // "row didn't match the WHERE clause" would eventually reach the final `!row` branch below
    // and incorrectly report `already_purchased` for an order that was never purchased at all.
    // purchasePostageForOrder catches this specific error and falls back to the non-durable path.
    const freshClaim = await this.supabaseAdmin
      .from("MapleOrderShippingQuote")
      .update({ postagePurchaseState: "PURCHASE_IN_PROGRESS", postagePurchaseClaimedAt: now.toISOString(), postagePurchaseClaimToken: claimToken })
      .eq("orderId", orderId)
      .is("postagePurchaseState", null)
      .select("orderId")
      .maybeSingle();
    if (freshClaim.error) throw new ChitChatsPostagePurchaseClaimSchemaError(freshClaim.error.message);
    if (freshClaim.data) return { kind: "claimed", claimToken };

    const staleClaim = await this.supabaseAdmin
      .from("MapleOrderShippingQuote")
      .update({ postagePurchaseClaimedAt: now.toISOString(), postagePurchaseClaimToken: claimToken })
      .eq("orderId", orderId)
      .eq("postagePurchaseState", "PURCHASE_IN_PROGRESS")
      .lt("postagePurchaseClaimedAt", new Date(now.getTime() - leaseMs).toISOString())
      .select("orderId")
      .maybeSingle();
    if (staleClaim.error) throw new ChitChatsPostagePurchaseClaimSchemaError(staleClaim.error.message);
    if (staleClaim.data) return { kind: "claimed", claimToken };

    const { data: row, error: readError } = await this.supabaseAdmin
      .from("MapleOrderShippingQuote")
      .select("postagePurchaseState, postagePurchaseClaimedAt")
      .eq("orderId", orderId)
      .maybeSingle();
    if (readError) throw new ChitChatsPostagePurchaseClaimSchemaError(readError.message);
    if (!row || row.postagePurchaseState === "PURCHASED") return { kind: "already_purchased" };
    if (row.postagePurchaseState === "RECONCILIATION_REQUIRED") return { kind: "reconciliation_required" };
    const claimedAt = row.postagePurchaseClaimedAt ? new Date(row.postagePurchaseClaimedAt) : now;
    return { kind: "claimed_by_other", leaseExpiresAt: new Date(claimedAt.getTime() + leaseMs) };
  }

  async markPurchased(orderId: string, claimToken: string, now: Date): Promise<boolean> {
    const { data } = await this.supabaseAdmin
      .from("MapleOrderShippingQuote")
      .update({ postagePurchaseState: "PURCHASED", postagePurchaseClaimedAt: null, postagePurchaseClaimToken: null, postagePurchasedAt: now.toISOString() })
      .eq("orderId", orderId)
      .eq("postagePurchaseClaimToken", claimToken)
      .eq("postagePurchaseState", "PURCHASE_IN_PROGRESS")
      .select("orderId")
      .maybeSingle();
    return Boolean(data);
  }

  async markReconciliationRequired(orderId: string, claimToken: string, now: Date): Promise<boolean> {
    const { data } = await this.supabaseAdmin
      .from("MapleOrderShippingQuote")
      .update({ postagePurchaseState: "RECONCILIATION_REQUIRED", postagePurchaseClaimedAt: null, postagePurchaseClaimToken: null, postagePurchaseFlaggedAt: now.toISOString() })
      .eq("orderId", orderId)
      .eq("postagePurchaseClaimToken", claimToken)
      .eq("postagePurchaseState", "PURCHASE_IN_PROGRESS")
      .select("orderId")
      .maybeSingle();
    return Boolean(data);
  }

  async release(orderId: string, claimToken: string): Promise<boolean> {
    const { data } = await this.supabaseAdmin
      .from("MapleOrderShippingQuote")
      .update({ postagePurchaseState: null, postagePurchaseClaimedAt: null, postagePurchaseClaimToken: null })
      .eq("orderId", orderId)
      .eq("postagePurchaseClaimToken", claimToken)
      .eq("postagePurchaseState", "PURCHASE_IN_PROGRESS")
      .select("orderId")
      .maybeSingle();
    return Boolean(data);
  }

  async resolveReconciliation(orderId: string, confirmedPurchased: boolean, now: Date): Promise<boolean> {
    const { data } = await this.supabaseAdmin
      .from("MapleOrderShippingQuote")
      .update(
        confirmedPurchased
          ? { postagePurchaseState: "PURCHASED", postagePurchasedAt: now.toISOString() }
          : { postagePurchaseState: null },
      )
      .eq("orderId", orderId)
      .eq("postagePurchaseState", "RECONCILIATION_REQUIRED")
      .select("orderId")
      .maybeSingle();
    return Boolean(data);
  }
}

/** In-memory fake, same posture as InMemoryChitChatsQuoteStore / InMemoryFulfillmentNotificationOutbox. */
export class InMemoryChitChatsPostagePurchaseClaimStore implements ChitChatsPostagePurchaseClaimStore {
  private readonly rows = new Map<string, { state: "PURCHASE_IN_PROGRESS" | "PURCHASED" | "RECONCILIATION_REQUIRED" | null; claimedAt: Date | null; claimToken: string | null }>();

  private row(orderId: string) {
    let row = this.rows.get(orderId);
    if (!row) {
      row = { state: null, claimedAt: null, claimToken: null };
      this.rows.set(orderId, row);
    }
    return row;
  }

  async claim(orderId: string, now: Date, leaseMs: number = DEFAULT_PURCHASE_CLAIM_LEASE_MS): Promise<PostagePurchaseClaimOutcome> {
    const row = this.row(orderId);
    if (row.state === "PURCHASED") return { kind: "already_purchased" };
    if (row.state === "RECONCILIATION_REQUIRED") return { kind: "reconciliation_required" };
    const leaseLive = row.state === "PURCHASE_IN_PROGRESS" && row.claimedAt && now.getTime() - row.claimedAt.getTime() < leaseMs;
    if (leaseLive) return { kind: "claimed_by_other", leaseExpiresAt: new Date(row.claimedAt!.getTime() + leaseMs) };
    const claimToken = randomUUID();
    row.state = "PURCHASE_IN_PROGRESS";
    row.claimedAt = now;
    row.claimToken = claimToken;
    return { kind: "claimed", claimToken };
  }

  async markPurchased(orderId: string, claimToken: string, _now: Date): Promise<boolean> {
    const row = this.row(orderId);
    if (row.state !== "PURCHASE_IN_PROGRESS" || row.claimToken !== claimToken) return false;
    row.state = "PURCHASED";
    row.claimedAt = null;
    row.claimToken = null;
    return true;
  }

  async markReconciliationRequired(orderId: string, claimToken: string, _now: Date): Promise<boolean> {
    const row = this.row(orderId);
    if (row.state !== "PURCHASE_IN_PROGRESS" || row.claimToken !== claimToken) return false;
    row.state = "RECONCILIATION_REQUIRED";
    row.claimedAt = null;
    row.claimToken = null;
    return true;
  }

  async release(orderId: string, claimToken: string): Promise<boolean> {
    const row = this.row(orderId);
    if (row.state !== "PURCHASE_IN_PROGRESS" || row.claimToken !== claimToken) return false;
    row.state = null;
    row.claimedAt = null;
    row.claimToken = null;
    return true;
  }

  async resolveReconciliation(orderId: string, confirmedPurchased: boolean, _now: Date): Promise<boolean> {
    const row = this.row(orderId);
    if (row.state !== "RECONCILIATION_REQUIRED") return false;
    row.state = confirmedPurchased ? "PURCHASED" : null;
    return true;
  }

  // Test/diagnostic only.
  peek(orderId: string) {
    return this.rows.get(orderId);
  }
}
