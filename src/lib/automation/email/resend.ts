import { Resend } from "resend";
import { isRecipientApprovedForEnvironment } from "./emailRecipientGuard";

let client: Resend | null = null;

function getResend(): Resend | null {
  const key = process.env.RESEND_API_KEY;
  if (!key) return null;
  if (!client) client = new Resend(key);
  return client;
}

export interface EmailSendRequest {
  from: string;
  to: string;
  subject: string;
  html: string;
  text: string;
}

/** The one seam between sendEmail's own retry/error-isolation logic and the real Resend SDK call
 *  -- a plain function parameter (defaulting to the real client), not SDK/prototype mocking, so
 *  tests can inject a fake sender directly rather than reaching into `resend` package internals
 *  (tried first; the real `Resend` class doesn't expose `emails` as an overridable prototype
 *  method, so that approach silently made real, if harmless, 401-rejected network calls to
 *  Resend's live API instead of actually testing anything -- a real safety concern in a unit test
 *  suite that should be fully offline, caught and fixed before landing). Every production call
 *  site keeps calling `sendEmail({...})` with one argument; this parameter only exists for tests. */
export type ResendSender = (req: EmailSendRequest) => Promise<{ error?: { message?: string } | null }>;

/** Exported (not just a local const) so a caller that already has its OWN outer retry/backoff
 *  loop -- fulfillmentNotificationRetrySweep.ts, specifically -- can pass the real sender through
 *  to sendEmail while overriding retryDelaysMs to `[]`, instead of either duplicating retries at
 *  two different timescales or reimplementing the real-send logic itself. */
export const defaultSender: ResendSender = (req) => {
  const resend = getResend();
  if (!resend) throw new Error("[automation] sendEmail's defaultSender called with no Resend client configured -- this should never happen (callers check getResend()/RESEND_FROM_EMAIL first).");
  return resend.emails.send(req);
};

// Found during this round's email-architecture audit: every caller of sendEmail (the PAID
// customer/owner notifications in fulfillOrder.ts especially) had NO retry at all on a transient
// failure -- one failed attempt and the notification was gone forever, with no cron/sweep
// revisiting it (unlike the separate, unwired fulfillmentNotificationOutbox for SHIPPING emails).
// A short in-process retry here covers the dominant real-world failure mode (a brief Resend
// rate-limit or network blip) without needing new durable infra -- it only adds latency on the
// FAILURE path (the common case, a successful first attempt, is unaffected), and the delays are
// kept short since fulfillOrder.ts awaits this synchronously before the customer's checkout
// response returns.
const RETRY_DELAYS_MS = [500, 1500];

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function sendOnce(
  sender: ResendSender,
  from: string,
  opts: { to: string; subject: string; html: string; text: string },
): Promise<boolean> {
  try {
    const { error } = await sender({ from, to: opts.to, subject: opts.subject, html: opts.html, text: opts.text });
    if (error) {
      console.error("[automation] Resend send failed:", error);
      return false;
    }
    return true;
  } catch (err) {
    console.error("[automation] Resend send threw (network failure/timeout):", err);
    return false;
  }
}

/** Returns true only on a confirmed-sent email, false otherwise -- NEVER throws. Every call site
 *  in this codebase used to `await sendEmail(...)` with no try/catch of its own (notify.ts's
 *  Promise.allSettled isolation was the one exception) -- but the Resend SDK's own `.send()` call
 *  can REJECT (network failure, timeout, DNS failure), not just resolve with an in-band `error`
 *  field, and that rejection was never caught here. A real consequence: in fulfillOrder.ts, a
 *  transient Resend outage during the customer confirmation email would throw AFTER the payment
 *  had already been recorded successfully, propagating up and turning a genuinely successful
 *  payment/fulfillment transition into what looks like a failed request -- the worst kind of
 *  false negative, since the money was taken (or the status really did change) but the caller is
 *  told it wasn't. A notification failure must never be confused with, or allowed to mask, the
 *  success of the real business action it's reporting on.
 *
 *  Retries up to RETRY_DELAYS_MS.length additional times on failure (in-band error OR a thrown
 *  rejection) before giving up and returning false -- see this file's header comment above. */
export async function sendEmail(
  opts: { to: string; subject: string; html: string; text: string },
  sender: ResendSender = defaultSender,
  // Test-only seam (same reasoning as the `sender` param above) -- keeps the retry delays real in
  // production while letting tests exercise the retry/give-up branches without actually waiting.
  retryDelaysMs: number[] = RETRY_DELAYS_MS,
): Promise<boolean> {
  const resend = getResend();
  const from = process.env.RESEND_FROM_EMAIL;
  if (!resend || !from) {
    console.warn("[automation] Resend not configured; skipping email:", opts.subject);
    return false;
  }

  if (!isRecipientApprovedForEnvironment(process.env.VERCEL_ENV, opts.to, process.env.RESEND_TEST_RECIPIENT_ALLOWLIST)) {
    console.warn(
      `[automation] Blocked email to ${opts.to}: not on RESEND_TEST_RECIPIENT_ALLOWLIST outside Production (VERCEL_ENV=${process.env.VERCEL_ENV}).`,
    );
    return false;
  }

  if (await sendOnce(sender, from, opts)) return true;

  for (const retryDelayMs of retryDelaysMs) {
    await delay(retryDelayMs);
    console.warn(`[automation] Retrying Resend send after failure (subject: "${opts.subject}")`);
    if (await sendOnce(sender, from, opts)) return true;
  }

  return false;
}
