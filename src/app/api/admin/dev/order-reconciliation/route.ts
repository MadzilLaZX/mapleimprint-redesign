import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/server/supabaseAdmin";
import { createSquareClient } from "@/lib/server/squareClient";
import { canDispatchRealFulfillmentSideEffect } from "@/lib/server/externalDispatchGuard";

/** Round 3C Phase 1: reconciles one order's amount across every layer -- our own persisted
 *  MapleOrder/MapleOrderLine totals AND Square's own Payment/Order records (the actual amount
 *  Square was told to charge, fetched from Square itself, not re-derived from our own code). Only
 *  ever reads; never creates/modifies anything in Square or our DB. Same two-layer protection as
 *  the other dev-only admin routes: gated by proxy.ts's staff-session requirement, and refuses
 *  outright in a genuine Production deployment. */
export async function GET(request: Request) {
  if (canDispatchRealFulfillmentSideEffect()) {
    return NextResponse.json({ error: "Not available in Production." }, { status: 404 });
  }

  const reference = new URL(request.url).searchParams.get("reference");
  if (!reference) return NextResponse.json({ error: "Missing ?reference=" }, { status: 400 });

  const supabaseAdmin = createAdminClient();
  const { data: order, error: orderError } = await supabaseAdmin
    .from("MapleOrder")
    .select("id, reference, status, subtotalCents, taxCents, shippingCents, totalCents, currency, squareOrderId, squarePaymentId")
    .eq("reference", reference)
    .maybeSingle();
  if (orderError) return NextResponse.json({ error: orderError.message }, { status: 502 });
  if (!order) return NextResponse.json({ error: "Order not found." }, { status: 404 });

  const { data: lines, error: linesError } = await supabaseAdmin
    .from("MapleOrderLine")
    .select("cartItemId, productName, quantity, unitPriceCents, lineTotalCents, customizationType")
    .eq("orderId", order.id);
  if (linesError) return NextResponse.json({ error: linesError.message }, { status: 502 });

  const linesSumCents = (lines ?? []).reduce((sum, l) => sum + (l.lineTotalCents as number), 0);

  let squarePayment: { amountCents: number | null; currency: string | null; status: string | null } | null = null;
  let squareOrder: { totalCents: number | null; currency: string | null; lineItems: { name: string | null; amountCents: number | null }[] } | null = null;

  try {
    const square = createSquareClient();
    if (order.squarePaymentId) {
      const paymentResponse = await square.payments.get({ paymentId: order.squarePaymentId as string });
      const amount = paymentResponse.payment?.amountMoney;
      squarePayment = {
        amountCents: amount?.amount !== undefined ? Number(amount.amount) : null,
        currency: amount?.currency ?? null,
        status: paymentResponse.payment?.status ?? null,
      };
    }
    if (order.squareOrderId) {
      const orderResponse = await square.orders.get({ orderId: order.squareOrderId as string });
      const total = orderResponse.order?.totalMoney;
      squareOrder = {
        totalCents: total?.amount !== undefined ? Number(total.amount) : null,
        currency: total?.currency ?? null,
        lineItems: (orderResponse.order?.lineItems ?? []).map((li) => ({
          name: li.name ?? null,
          amountCents: li.basePriceMoney?.amount !== undefined ? Number(li.basePriceMoney!.amount) : null,
        })),
      };
    }
  } catch (err) {
    return NextResponse.json({ error: `Square lookup failed: ${err instanceof Error ? err.message : String(err)}` }, { status: 502 });
  }

  return NextResponse.json({
    db: { ...order, lines, linesSumCents },
    square: { payment: squarePayment, order: squareOrder },
    reconciliation: {
      dbSubtotalMatchesLinesSum: order.subtotalCents === linesSumCents,
      dbTotalMatchesSquarePaymentAmount: squarePayment?.amountCents !== null && order.totalCents === squarePayment?.amountCents,
      dbTotalMatchesSquareOrderTotal: squareOrder?.totalCents !== null && order.totalCents === squareOrder?.totalCents,
    },
  });
}
