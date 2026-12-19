import { NextResponse } from "next/server";
import {
  verifyPassword,
  createSessionCookieValue,
  ADMIN_SESSION_COOKIE,
  ADMIN_SESSION_MAX_AGE_SECONDS,
} from "@/lib/admin/session";
import { createAdminClient } from "@/lib/server/supabaseAdmin";
import { checkRateLimit, getClientIp, RATE_LIMITS } from "@/lib/server/rateLimit";

export async function POST(request: Request) {
  // Real, distributed rate limiting (024_rate_limit_bucket.sql) -- the 500ms delay below is cheap
  // per-request friction, but did nothing to stop a sustained/distributed brute-force script
  // (no rate-limiting infra existed in this repo before this round). Checked BEFORE verifyPassword
  // so a blocked attempt never even touches the password comparison.
  const ip = getClientIp(request);
  const rateLimit = await checkRateLimit(createAdminClient(), `admin-login:${ip}`, RATE_LIMITS.ADMIN_LOGIN.maxCount, RATE_LIMITS.ADMIN_LOGIN.windowSeconds);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Too many login attempts. Please try again later." },
      { status: 429, headers: { "Retry-After": String(rateLimit.retryAfterSeconds) } },
    );
  }

  const body = await request.json().catch(() => ({}));
  const password = typeof body?.password === "string" ? body.password : "";

  if (!verifyPassword(password)) {
    // Cheap brute-force friction on top of the rate limit above -- makes each individual guess
    // cost real wall-clock time too, not just capping the total count.
    await new Promise((resolve) => setTimeout(resolve, 500));
    return NextResponse.json({ error: "Incorrect password." }, { status: 401 });
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set(ADMIN_SESSION_COOKIE, createSessionCookieValue(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: ADMIN_SESSION_MAX_AGE_SECONDS,
  });
  return response;
}
