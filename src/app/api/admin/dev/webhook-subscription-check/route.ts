import { NextResponse } from "next/server";
import { createSquareClient } from "@/lib/server/squareClient";
import { canDispatchRealFulfillmentSideEffect } from "@/lib/server/externalDispatchGuard";

/** Round 3C Phase 4: read-only inspection of this Square application's own webhook
 *  subscription(s), using the already-configured, already-authorized SQUARE_ACCESS_TOKEN --
 *  never a new credential, never printed. Only ever lists/reads; never creates, updates, deletes,
 *  or tests a subscription, and never returns a subscription's signatureKey (that field IS a
 *  secret -- deliberately stripped below even though the Square API would return it). Same
 *  two-layer protection as the other dev-only admin routes: gated by proxy.ts's staff-session
 *  requirement, and refuses outright in a genuine Production deployment. */
export async function GET() {
  if (canDispatchRealFulfillmentSideEffect()) {
    return NextResponse.json({ error: "Not available in Production." }, { status: 404 });
  }

  const configuredNotificationUrl = process.env.SQUARE_WEBHOOK_NOTIFICATION_URL ?? null;
  const expectedEventTypes = ["payment.created", "payment.updated", "refund.created", "refund.updated"];

  try {
    const square = createSquareClient();
    const page = await square.webhooks.subscriptions.list({ includeDisabled: true });
    const subscriptions = [];
    for await (const sub of page) {
      subscriptions.push({
        id: sub.id ?? null,
        name: sub.name ?? null,
        enabled: sub.enabled ?? null,
        eventTypes: sub.eventTypes ?? null,
        notificationUrl: sub.notificationUrl ?? null,
        apiVersion: sub.apiVersion ?? null,
        createdAt: sub.createdAt ?? null,
        updatedAt: sub.updatedAt ?? null,
        notificationUrlMatchesConfigured: configuredNotificationUrl !== null && sub.notificationUrl === configuredNotificationUrl,
        missingEventTypes: expectedEventTypes.filter((t) => !(sub.eventTypes ?? []).includes(t)),
        // signatureKey is deliberately never included -- it is a real secret.
      });
    }
    return NextResponse.json({
      squareEnvironment: process.env.NEXT_PUBLIC_SQUARE_ENVIRONMENT ?? null,
      hasConfiguredNotificationUrl: configuredNotificationUrl !== null,
      subscriptionCount: subscriptions.length,
      subscriptions,
    });
  } catch (err) {
    return NextResponse.json({ error: `Square webhook subscription lookup failed: ${err instanceof Error ? err.message : String(err)}` }, { status: 502 });
  }
}
