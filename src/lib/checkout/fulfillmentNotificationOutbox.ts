import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

// Durable notification outbox for shipment/delivery emails -- the real fix for the gap
// fulfillmentNotificationGuard.ts's same-process lock and migration 017's `transitioned` flag
// cannot close on their own: a transition can be recorded correctly (exactly once, even under
// concurrency) while the notification FOR it is lost forever if the one attempt to send it
// crashes, times out, or the Resend call itself fails -- `transitioned` is a one-shot, in-memory
// signal with no durable "a notification is still owed" record, and nothing else in this codebase
// retries a failed send. This module makes notification dispatch itself a durable, claimable,
// retryable operation against migration 018's columns on MapleOrderFulfillmentEvent -- not a new
// table, since that table already has exactly the right shape (one row per genuine transition,
// inserted inside the RPC's own row lock -- see 017_fulfillment_transition_flag.sql's header).
//
// NOT wired into the live fulfillment route this round -- the columns this depends on
// (018_fulfillment_notification_outbox.sql) are not applied to any real database; doing so would
// reference columns that don't exist yet and break a currently-working route the instant it
// deployed. Fully implemented and unit-tested against InMemoryFulfillmentNotificationOutbox
// (below) so wiring this in, once 017+018 are applied and verified in staging, is a call-site
// change, not something designed from scratch under launch pressure.
//
// Same compare-and-swap pattern as SupabaseChitChatsQuoteStore (chitChatsQuoteStore.ts): every
// mutating operation is a single conditional UPDATE matched on exact prior state, not a read then
// a separate write -- so two concurrent callers racing the same event can never both believe they
// hold the claim.

export const DEFAULT_NOTIFICATION_LEASE_MS = 60_000; // how long a claim is trusted before another caller may safely reclaim it

export type NotificationClaimOutcome =
  /** This call's claim won -- caller now owns the event and is responsible for calling
   *  markSent() (on a confirmed-successful send) or release() (on failure, so a later retry
   *  doesn't have to wait out the full lease). */
  | { kind: "claimed"; claimToken: string }
  /** notifiedAt is already set -- a notification for this event was already confirmed delivered.
   *  Never attempt to send again. */
  | { kind: "already_sent" }
  /** Another caller currently holds a LIVE (not yet expired) claim -- do not send; the caller
   *  should treat this event as someone else's responsibility for now. */
  | { kind: "claimed_by_other"; leaseExpiresAt: Date };

export interface FulfillmentNotificationOutbox {
  /** Attempts to claim event `eventId` for dispatch. Never performs or waits on sending itself. */
  claim(eventId: string, now: Date, leaseMs?: number): Promise<NotificationClaimOutcome>;
  /** Marks a claimed event as durably, successfully notified -- only if still owned by
   *  `claimToken`. Returns false (never throws) if the CAS didn't apply (e.g. the lease expired
   *  and someone else already reclaimed it -- in which case this caller's send, even if it
   *  actually succeeded, must not be trusted to have been the authoritative one; see this
   *  module's test for the exact scenario this guards against). */
  markSent(eventId: string, claimToken: string, now: Date): Promise<boolean>;
  /** Releases a claim WITHOUT marking it sent -- called after a failed send, so a later retry
   *  doesn't have to wait out the full lease. Only applies if still owned by `claimToken`. */
  release(eventId: string, claimToken: string): Promise<boolean>;
}

/** Real implementation, backed by MapleOrderFulfillmentEvent's outbox columns (migration 018) --
 *  NOT reachable from any live code path today (that migration hasn't been applied anywhere). */
export class SupabaseFulfillmentNotificationOutbox implements FulfillmentNotificationOutbox {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private readonly supabaseAdmin: SupabaseClient<any, any, any>;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  constructor(supabaseAdmin: SupabaseClient<any, any, any>) {
    this.supabaseAdmin = supabaseAdmin;
  }

  async claim(eventId: string, now: Date, leaseMs: number = DEFAULT_NOTIFICATION_LEASE_MS): Promise<NotificationClaimOutcome> {
    const claimToken = randomUUID();

    const freshClaim = await this.supabaseAdmin
      .from("MapleOrderFulfillmentEvent")
      .update({ notificationClaimedAt: now.toISOString(), notificationClaimToken: claimToken })
      .eq("id", eventId)
      .is("notifiedAt", null)
      .is("notificationClaimedAt", null)
      .select("id")
      .maybeSingle();
    if (freshClaim.data) return { kind: "claimed", claimToken };

    // Two separate conditional UPDATEs rather than one `.or()` filter -- same reasoning
    // chitChatsQuoteStore.ts's takeOver() already documents: the exact PostgREST `.or()` grouping
    // syntax for this compound condition hasn't been verified against a live project, so this
    // sticks to plain `.eq()`/`.lt()`/`.is()` chains that are unambiguously supported.
    const staleClaim = await this.supabaseAdmin
      .from("MapleOrderFulfillmentEvent")
      .update({ notificationClaimedAt: now.toISOString(), notificationClaimToken: claimToken })
      .eq("id", eventId)
      .is("notifiedAt", null)
      .lt("notificationClaimedAt", new Date(now.getTime() - leaseMs).toISOString())
      .select("id")
      .maybeSingle();
    if (staleClaim.data) return { kind: "claimed", claimToken };

    const { data: row } = await this.supabaseAdmin
      .from("MapleOrderFulfillmentEvent")
      .select("notifiedAt, notificationClaimedAt")
      .eq("id", eventId)
      .maybeSingle();
    if (!row || row.notifiedAt) return { kind: "already_sent" };
    const claimedAt = row.notificationClaimedAt ? new Date(row.notificationClaimedAt) : now;
    return { kind: "claimed_by_other", leaseExpiresAt: new Date(claimedAt.getTime() + leaseMs) };
  }

  async markSent(eventId: string, claimToken: string, now: Date): Promise<boolean> {
    const { data } = await this.supabaseAdmin
      .from("MapleOrderFulfillmentEvent")
      .update({ notifiedAt: now.toISOString() })
      .eq("id", eventId)
      .eq("notificationClaimToken", claimToken)
      .is("notifiedAt", null)
      .select("id")
      .maybeSingle();
    return Boolean(data);
  }

  async release(eventId: string, claimToken: string): Promise<boolean> {
    const { data } = await this.supabaseAdmin
      .from("MapleOrderFulfillmentEvent")
      .update({ notificationClaimedAt: null, notificationClaimToken: null })
      .eq("id", eventId)
      .eq("notificationClaimToken", claimToken)
      .is("notifiedAt", null)
      .select("id")
      .maybeSingle();
    return Boolean(data);
  }
}

/** In-memory fake implementing the exact same interface -- NOT a mock of Supabase's wire
 *  protocol, same posture as InMemoryChitChatsQuoteStore (chitChatsQuoteStore.ts): every mutating
 *  method here enforces the IDENTICAL token/state preconditions the real conditional UPDATEs do,
 *  so a test exercising this fake is exercising the real concurrency contract. Used both by this
 *  module's own tests and by the cross-"instance" simulation tests
 *  (fulfillmentMultiInstance.test.ts) that model several independent workers sharing ONE durable
 *  store, since this fake's state lives outside any single caller's process. */
export class InMemoryFulfillmentNotificationOutbox implements FulfillmentNotificationOutbox {
  private readonly rows = new Map<string, { notifiedAt: Date | null; notificationClaimedAt: Date | null; notificationClaimToken: string | null }>();

  private row(eventId: string) {
    let row = this.rows.get(eventId);
    if (!row) {
      row = { notifiedAt: null, notificationClaimedAt: null, notificationClaimToken: null };
      this.rows.set(eventId, row);
    }
    return row;
  }

  async claim(eventId: string, now: Date, leaseMs: number = DEFAULT_NOTIFICATION_LEASE_MS): Promise<NotificationClaimOutcome> {
    const row = this.row(eventId);
    if (row.notifiedAt) return { kind: "already_sent" };
    const leaseLive = row.notificationClaimedAt && now.getTime() - row.notificationClaimedAt.getTime() < leaseMs;
    if (row.notificationClaimToken && leaseLive) {
      return { kind: "claimed_by_other", leaseExpiresAt: new Date(row.notificationClaimedAt!.getTime() + leaseMs) };
    }
    const claimToken = randomUUID();
    row.notificationClaimedAt = now;
    row.notificationClaimToken = claimToken;
    return { kind: "claimed", claimToken };
  }

  async markSent(eventId: string, claimToken: string, now: Date): Promise<boolean> {
    const row = this.row(eventId);
    if (row.notifiedAt || row.notificationClaimToken !== claimToken) return false;
    row.notifiedAt = now;
    return true;
  }

  async release(eventId: string, claimToken: string): Promise<boolean> {
    const row = this.row(eventId);
    if (row.notifiedAt || row.notificationClaimToken !== claimToken) return false;
    row.notificationClaimedAt = null;
    row.notificationClaimToken = null;
    return true;
  }

  // Test/diagnostic only.
  peek(eventId: string) {
    return this.rows.get(eventId);
  }
}

export type NotificationDispatchResult =
  /** This call sent the notification and durably recorded it -- the FIRST and only time this
   *  will ever happen for this event. */
  | "sent"
  /** Already confirmed sent by an earlier attempt -- correctly did not send again. */
  | "already_sent"
  /** Another caller currently holds a live claim -- correctly did not send; that caller (or a
   *  later retry once its lease expires) is responsible. */
  | "claimed_by_other"
  /** This call won the claim but the send itself failed (returned false, or threw and was
   *  caught) -- the claim was released so a later retry isn't stuck waiting out the full lease. */
  | "send_failed";

/**
 * Orchestrates one claim-send-record attempt for a single fulfillment event. `send` must return
 * true only on a CONFIRMED successful delivery (e.g. resend.ts's sendEmail, which itself never
 * throws and returns a boolean) -- but this still wraps the call in try/catch defensively, since
 * trusting a caller-supplied callback to never throw would reintroduce exactly the failure mode
 * this module exists to close.
 */
export async function dispatchFulfillmentNotification(
  outbox: FulfillmentNotificationOutbox,
  eventId: string,
  now: Date,
  send: () => Promise<boolean>,
): Promise<NotificationDispatchResult> {
  const claim = await outbox.claim(eventId, now);
  if (claim.kind === "already_sent") return "already_sent";
  if (claim.kind === "claimed_by_other") return "claimed_by_other";

  let sent: boolean;
  try {
    sent = await send();
  } catch (err) {
    console.error("[checkout] fulfillment notification send threw unexpectedly:", err);
    sent = false;
  }

  if (sent) {
    const marked = await outbox.markSent(eventId, claim.claimToken, now);
    // marked=false here would mean the claim token no longer matched at mark-time -- only
    // possible if this claim's lease somehow expired and was reclaimed mid-send (a very long send
    // exceeding the lease). Treat conservatively: the send may have succeeded, but this call is
    // no longer the authoritative owner of record, so don't claim credit for "sent" -- whoever
    // holds the claim now is responsible for its own outcome.
    return marked ? "sent" : "claimed_by_other";
  }

  await outbox.release(eventId, claim.claimToken);
  return "send_failed";
}
