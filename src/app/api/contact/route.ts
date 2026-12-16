import { NextResponse } from "next/server";
import { notifyInquiry } from "@/lib/automation/notify";
import { generateReference } from "@/lib/automation/reference";
import { appendInquiryRow } from "@/lib/automation/sheets";
import { scoreInquiry } from "@/lib/automation/scoring";
import type { NormalizedInquiry } from "@/lib/automation/types";
import { createAdminClient } from "@/lib/server/supabaseAdmin";
import { checkRateLimit, getClientIp, RATE_LIMITS } from "@/lib/server/rateLimit";
import { claimFormSubmission, completeFormSubmission } from "@/lib/automation/formIdempotency";

export async function POST(request: Request) {
  const admin = createAdminClient();

  const rateLimit = await checkRateLimit(admin, `contact:${getClientIp(request)}`, RATE_LIMITS.LEAD_FORM.maxCount, RATE_LIMITS.LEAD_FORM.windowSeconds);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Too many submissions. Please try again later." },
      { status: 429, headers: { "Retry-After": String(rateLimit.retryAfterSeconds) } },
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const email = typeof body.email === "string" ? body.email.trim() : "";
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const message = typeof body.message === "string" ? body.message.trim() : "";
  const idempotencyKey = typeof body.idempotencyKey === "string" ? body.idempotencyKey.trim() : "";

  if (!email || !name || !message) {
    return NextResponse.json({ error: "Name, email and message are required." }, { status: 422 });
  }
  if (!idempotencyKey) {
    return NextResponse.json({ error: "Missing idempotency key." }, { status: 400 });
  }

  // A double-click, a client-side network retry, or a browser resubmission reuses the SAME
  // idempotencyKey (generated once per form mount, see ContactTabs.tsx) -- recognize that and
  // return the already-created reference instead of sending a second lead email/Telegram ping/
  // Sheets row for what is really one submission.
  const claim = await claimFormSubmission(admin, idempotencyKey, "contact");
  if (claim.kind === "duplicate_completed") {
    return NextResponse.json({ ok: true, reference: claim.reference });
  }
  if (claim.kind === "duplicate_in_flight") {
    return NextResponse.json({ error: "This message is already being submitted. Please wait a moment." }, { status: 409 });
  }

  const inquiry: NormalizedInquiry = { source: "contact", name, email, message };

  const { score, tags } = scoreInquiry(inquiry);
  const reference = await generateReference();
  const scored = { ...inquiry, reference, score, tags };

  await appendInquiryRow(scored);
  await notifyInquiry(scored);
  await completeFormSubmission(admin, idempotencyKey, reference);

  return NextResponse.json({ ok: true, reference });
}
