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

  const rateLimit = await checkRateLimit(admin, `appointment:${getClientIp(request)}`, RATE_LIMITS.LEAD_FORM.maxCount, RATE_LIMITS.LEAD_FORM.windowSeconds);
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
  const date = typeof body.date === "string" ? body.date : "";
  const time = typeof body.time === "string" ? body.time : "";
  const idempotencyKey = typeof body.idempotencyKey === "string" ? body.idempotencyKey.trim() : "";

  if (!email || !name || !date || !time) {
    return NextResponse.json(
      { error: "Name, email, date and time are required to request an appointment." },
      { status: 422 },
    );
  }
  if (!idempotencyKey) {
    return NextResponse.json({ error: "Missing idempotency key." }, { status: 400 });
  }

  if (new Date(date).getDay() === 0) {
    return NextResponse.json({ error: "We're closed Sundays. Choose another day." }, { status: 422 });
  }

  const claim = await claimFormSubmission(admin, idempotencyKey, "appointment");
  if (claim.kind === "duplicate_completed") {
    return NextResponse.json({ reference: claim.reference });
  }
  if (claim.kind === "duplicate_in_flight") {
    return NextResponse.json({ error: "This request is already being submitted. Please wait a moment." }, { status: 409 });
  }

  const inquiry: NormalizedInquiry = {
    source: "appointment",
    name,
    email,
    phone: typeof body.phone === "string" ? body.phone.trim() || undefined : undefined,
    message: `Appointment requested for ${date} at ${time}.`,
    neededBy: date,
  };

  const { score, tags } = scoreInquiry(inquiry);
  const reference = await generateReference();
  const scored = { ...inquiry, reference, score, tags };

  await appendInquiryRow(scored);
  await notifyInquiry(scored);
  await completeFormSubmission(admin, idempotencyKey, reference);

  return NextResponse.json({ reference });
}
