import { NextResponse } from "next/server";
import { sendEmail } from "@/lib/automation/email/resend";

/** Authorization: this route lives under /api/admin/, which proxy.ts's matcher
 *  ("/api/admin/:path*") already gates on a valid staff session cookie -- no auth check needed
 *  here, the request never reaches this handler without one. NOT added to proxy.ts's CRON_PATHS
 *  -- this is a deliberate, interactive, staff-initiated action, never an automated sweep.
 *
 *  Purpose: let the owner independently confirm Resend delivery is really working -- sender
 *  domain verified, RESEND_FROM_EMAIL correct, the message actually lands in a real inbox --
 *  without creating a MapleOrder/PaymentAttempt row, without needing CHECKOUT_DISABLED=false, and
 *  without involving Square at all. Calls the exact same sendEmail() every real customer/owner
 *  notification in this codebase goes through (resend.ts) -- this route proves nothing that a
 *  synthetic order couldn't also prove, but does so without fabricating order/payment data.
 *
 *  Recipient safety: sendEmail() itself enforces emailRecipientGuard.ts -- outside Production, the
 *  `to` address must already be on RESEND_TEST_RECIPIENT_ALLOWLIST or the send is silently
 *  blocked (logged, returns false); in Production there is no allowlist restriction (every real
 *  customer address is expected there), so whoever holds an admin session controls exactly who
 *  receives this -- use the owner's own inbox, never a real or invented customer address. */
export async function POST(request: Request) {
  let body: { to?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be JSON with a \"to\" field." }, { status: 400 });
  }

  const to = typeof body.to === "string" ? body.to.trim() : "";
  if (!to) {
    return NextResponse.json({ error: "\"to\" must be a non-empty email address." }, { status: 400 });
  }

  const sentAt = new Date().toISOString();
  const delivered = await sendEmail({
    to,
    subject: "Maple Imprint -- Resend production readiness test (please disregard)",
    text: `This is a one-off delivery test sent from Maple Imprint's admin dashboard at ${sentAt}. It was not triggered by a real order. If you received this, Resend delivery to this address is working.`,
    html: `<p>This is a one-off delivery test sent from Maple Imprint's admin dashboard at ${sentAt}.</p><p>It was not triggered by a real order. If you received this, Resend delivery to this address is working.</p>`,
  });

  if (!delivered) {
    return NextResponse.json(
      { delivered: false, error: "sendEmail() returned false -- check RESEND_API_KEY/RESEND_FROM_EMAIL are set and, outside Production, that this recipient is on RESEND_TEST_RECIPIENT_ALLOWLIST." },
      { status: 502 },
    );
  }

  return NextResponse.json({ delivered: true, to, sentAt });
}
