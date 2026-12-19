import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/server/supabaseAdmin";
import { findAbandonedDesignCandidates } from "@/lib/admin/abandonedDesigns";

/**
 * READ-ONLY report of abandoned Studio design candidates -- see
 * docs/abandoned-design-retention-policy.md for the full writeup. There is deliberately no DELETE
 * method, and no function this route could call that deletes anything: "design a safe retention
 * and cleanup mechanism, do not delete customer artwork or activate destructive cleanup without
 * explicit approval" (this round's directive) is answered by building exactly this -- visibility
 * into the scope of the problem -- without building the deletion capability itself yet.
 *
 * Protected the same way every other /api/admin/* route is: src/proxy.ts's matcher requires a
 * valid staff session cookie before this handler ever runs.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const thresholdDaysParam = url.searchParams.get("thresholdDays");
  const thresholdDays = thresholdDaysParam ? Number(thresholdDaysParam) : 90;
  if (!Number.isInteger(thresholdDays) || thresholdDays < 1) {
    return NextResponse.json({ error: "thresholdDays must be a positive integer." }, { status: 422 });
  }

  const supabaseAdmin = createAdminClient();
  try {
    const report = await findAbandonedDesignCandidates(supabaseAdmin, thresholdDays);
    return NextResponse.json(report);
  } catch (err) {
    console.error("[admin] abandoned-design report failed:", err);
    return NextResponse.json({ error: "Couldn't build the report -- see server logs." }, { status: 502 });
  }
}
