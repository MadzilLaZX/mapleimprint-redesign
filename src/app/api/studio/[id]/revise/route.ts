import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createStudioClient } from "@/lib/studio/supabaseClient";
import { STUDIO_SESSION_COOKIE } from "@/lib/studio/session";
import { reviseDesignProject } from "@/lib/studio/revise";
import type { SizeQty } from "@/lib/studio/types";

/** "Revise" — Round 5 Phase 1/5: lets a customer change the quantity/size breakdown of an
 *  already-approved (frozen) Studio design without deleting it and starting over. Creates a NEW
 *  DesignProject (see reviseDesignProject's own comment for why: never mutates the old one).
 *  CartView.tsx calls this, then routes to /studio/[newId] to let the customer re-review and
 *  re-approve before it replaces the old cart line. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const cookieStore = await cookies();
  const sessionToken = cookieStore.get(STUDIO_SESSION_COOKIE)?.value;
  if (!sessionToken) return NextResponse.json({ error: "Missing Studio session." }, { status: 400 });

  let body: { totalQuantity?: number; sizeBreakdown?: SizeQty[] };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  if (typeof body.totalQuantity !== "number" || !Array.isArray(body.sizeBreakdown)) {
    return NextResponse.json({ error: "Missing quantity or size breakdown." }, { status: 400 });
  }

  const supabase = createStudioClient(sessionToken);
  const result = await reviseDesignProject(supabase, sessionToken, id, {
    totalQuantity: body.totalQuantity,
    sizeBreakdown: body.sizeBreakdown,
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });

  return NextResponse.json({ id: result.id });
}
