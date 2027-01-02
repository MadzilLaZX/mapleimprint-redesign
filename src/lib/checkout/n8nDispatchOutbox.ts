import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

// Durable outbox for the real n8n production-handoff webhook -- the fix for the gap
// fulfillOrder.ts's old inline, one-shot, synchronous dispatch could never close on its own: it
// fired the instant payment was confirmed, before triggerDesignExport's async 300dpi/preview
// export had any realistic chance to finish, and never retried on failure. See migration 038's
// header for the full gap description. Exact same compare-and-swap claim/markSent/release pattern
// fulfillmentNotificationOutbox.ts already established for shipment notifications (migration 018)
// -- "use the existing asynchronous fulfillment/outbox infrastructure where appropriate" is
// followed literally here: same pattern, new columns (MapleOrder.n8nDispatch*, migration 038),
// because the thing being dispatched (one webhook call per PAID order) is a different shape of
// record than migration 018's per-fulfillment-event rows.

export const DEFAULT_N8N_DISPATCH_LEASE_MS = 60_000; // how long a claim is trusted before another caller may safely reclaim it
export const MAX_N8N_DISPATCH_ATTEMPTS = 20; // at this sweep's interval, several hours of retries before giving up

export type N8nDispatchClaimOutcome =
  | { kind: "claimed"; claimToken: string }
  /** n8nDispatchedAt is already set -- a real dispatch for this order was already confirmed sent
   *  (fetch succeeded). Never attempt to send again. */
  | { kind: "already_sent" }
  /** Another caller currently holds a LIVE (not yet expired) claim. */
  | { kind: "claimed_by_other"; leaseExpiresAt: Date };

export interface N8nDispatchOutbox {
  claim(orderId: string, now: Date, leaseMs?: number): Promise<N8nDispatchClaimOutcome>;
  markSent(orderId: string, claimToken: string, now: Date): Promise<boolean>;
  release(orderId: string, claimToken: string): Promise<boolean>;
}

/** Real implementation, backed by MapleOrder's outbox columns (migration 038). */
export class SupabaseN8nDispatchOutbox implements N8nDispatchOutbox {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private readonly supabaseAdmin: SupabaseClient<any, any, any>;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  constructor(supabaseAdmin: SupabaseClient<any, any, any>) {
    this.supabaseAdmin = supabaseAdmin;
  }

  async claim(orderId: string, now: Date, leaseMs: number = DEFAULT_N8N_DISPATCH_LEASE_MS): Promise<N8nDispatchClaimOutcome> {
    const claimToken = randomUUID();

    const freshClaim = await this.supabaseAdmin
      .from("MapleOrder")
      .update({ n8nDispatchClaimedAt: now.toISOString(), n8nDispatchClaimToken: claimToken })
      .eq("id", orderId)
      .is("n8nDispatchedAt", null)
      .is("n8nDispatchClaimedAt", null)
      .select("id")
      .maybeSingle();
    if (freshClaim.data) return { kind: "claimed", claimToken };

    // Two separate conditional UPDATEs rather than one `.or()` filter -- same convention as
    // fulfillmentNotificationOutbox.ts's claim(), for the same reason: the exact PostgREST `.or()`
    // grouping for this compound condition hasn't been verified against a live project.
    const staleClaim = await this.supabaseAdmin
      .from("MapleOrder")
      .update({ n8nDispatchClaimedAt: now.toISOString(), n8nDispatchClaimToken: claimToken })
      .eq("id", orderId)
      .is("n8nDispatchedAt", null)
      .lt("n8nDispatchClaimedAt", new Date(now.getTime() - leaseMs).toISOString())
      .select("id")
      .maybeSingle();
    if (staleClaim.data) return { kind: "claimed", claimToken };

    const { data: row } = await this.supabaseAdmin
      .from("MapleOrder")
      .select("n8nDispatchedAt, n8nDispatchClaimedAt")
      .eq("id", orderId)
      .maybeSingle();
    if (!row || row.n8nDispatchedAt) return { kind: "already_sent" };
    const claimedAt = row.n8nDispatchClaimedAt ? new Date(row.n8nDispatchClaimedAt) : now;
    return { kind: "claimed_by_other", leaseExpiresAt: new Date(claimedAt.getTime() + leaseMs) };
  }

  async markSent(orderId: string, claimToken: string, now: Date): Promise<boolean> {
    const { data } = await this.supabaseAdmin
      .from("MapleOrder")
      .update({ n8nDispatchedAt: now.toISOString() })
      .eq("id", orderId)
      .eq("n8nDispatchClaimToken", claimToken)
      .is("n8nDispatchedAt", null)
      .select("id")
      .maybeSingle();
    return Boolean(data);
  }

  async release(orderId: string, claimToken: string): Promise<boolean> {
    const { data } = await this.supabaseAdmin
      .from("MapleOrder")
      .update({ n8nDispatchClaimedAt: null, n8nDispatchClaimToken: null })
      .eq("id", orderId)
      .eq("n8nDispatchClaimToken", claimToken)
      .is("n8nDispatchedAt", null)
      .select("id")
      .maybeSingle();
    return Boolean(data);
  }
}

/** In-memory fake implementing the exact same CAS contract -- same posture as
 *  InMemoryFulfillmentNotificationOutbox: every mutating method enforces the IDENTICAL
 *  token/state preconditions the real conditional UPDATEs do. */
export class InMemoryN8nDispatchOutbox implements N8nDispatchOutbox {
  private readonly rows = new Map<string, { dispatchedAt: Date | null; claimedAt: Date | null; claimToken: string | null }>();

  private row(orderId: string) {
    let row = this.rows.get(orderId);
    if (!row) {
      row = { dispatchedAt: null, claimedAt: null, claimToken: null };
      this.rows.set(orderId, row);
    }
    return row;
  }

  async claim(orderId: string, now: Date, leaseMs: number = DEFAULT_N8N_DISPATCH_LEASE_MS): Promise<N8nDispatchClaimOutcome> {
    const row = this.row(orderId);
    if (row.dispatchedAt) return { kind: "already_sent" };
    const leaseLive = row.claimedAt && now.getTime() - row.claimedAt.getTime() < leaseMs;
    if (row.claimToken && leaseLive) {
      return { kind: "claimed_by_other", leaseExpiresAt: new Date(row.claimedAt!.getTime() + leaseMs) };
    }
    const claimToken = randomUUID();
    row.claimedAt = now;
    row.claimToken = claimToken;
    return { kind: "claimed", claimToken };
  }

  async markSent(orderId: string, claimToken: string, now: Date): Promise<boolean> {
    const row = this.row(orderId);
    if (row.dispatchedAt || row.claimToken !== claimToken) return false;
    row.dispatchedAt = now;
    return true;
  }

  async release(orderId: string, claimToken: string): Promise<boolean> {
    const row = this.row(orderId);
    if (row.dispatchedAt || row.claimToken !== claimToken) return false;
    row.claimedAt = null;
    row.claimToken = null;
    return true;
  }

  // Test/diagnostic only.
  peek(orderId: string) {
    return this.rows.get(orderId);
  }
}

export type N8nDispatchResult = "sent" | "already_sent" | "claimed_by_other" | "send_failed";

/** One claim-send-record attempt for a single order's n8n dispatch -- exact structural mirror of
 *  dispatchFulfillmentNotification. `send` must return true only on a CONFIRMED successful
 *  delivery (a 2xx from the real fetch call) -- still wrapped in try/catch defensively, since a
 *  caller-supplied callback throwing must never escape as an unhandled rejection here. */
export async function dispatchN8nOrderConfirmation(
  outbox: N8nDispatchOutbox,
  orderId: string,
  now: Date,
  send: () => Promise<boolean>,
): Promise<N8nDispatchResult> {
  const claim = await outbox.claim(orderId, now);
  if (claim.kind === "already_sent") return "already_sent";
  if (claim.kind === "claimed_by_other") return "claimed_by_other";

  let sent: boolean;
  try {
    sent = await send();
  } catch (err) {
    console.error("[checkout] n8n dispatch send threw unexpectedly:", err);
    sent = false;
  }

  if (sent) {
    const marked = await outbox.markSent(orderId, claim.claimToken, now);
    return marked ? "sent" : "claimed_by_other";
  }

  await outbox.release(orderId, claim.claimToken);
  return "send_failed";
}
