import type { SupabaseClient } from "@supabase/supabase-js";

// Answers this round's directive on abandoned Studio designs: "design a safe retention and
// cleanup mechanism. Do not delete customer artwork or activate destructive cleanup without
// explicit approval." This file is READ-ONLY by design -- there is no delete/purge function here
// at all, deliberately. See docs/abandoned-design-retention-policy.md for the full writeup
// (criteria, recommended retention period, the exact question still needing an owner answer, and
// why deletion itself isn't implemented yet).

export interface AbandonedDesignCandidate {
  id: string;
  status: "draft" | "reviewed";
  productName: string;
  createdAt: string;
  updatedAt: string;
  ageDays: number;
}

export interface AbandonedDesignReport {
  thresholdDays: number;
  candidateCount: number;
  candidates: AbandonedDesignCandidate[];
}

/**
 * Finds DesignProject rows that are candidates for eventual cleanup: never reached "ordered"
 * status, not touched in over `thresholdDays`, and -- checked independently of the status column,
 * as defense in depth against that column somehow being stale -- not referenced by any real
 * MapleOrderLine. Returns a report only; deletes nothing, and this module has no function that
 * could.
 */
export async function findAbandonedDesignCandidates(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabaseAdmin: SupabaseClient<any, any, any>,
  thresholdDays: number,
  now: Date = new Date(),
): Promise<AbandonedDesignReport> {
  const cutoff = new Date(now.getTime() - thresholdDays * 24 * 60 * 60 * 1000).toISOString();

  const { data: projects, error } = await supabaseAdmin
    .from("DesignProject")
    .select("id, status, productName, createdAt, updatedAt")
    .in("status", ["draft", "reviewed"])
    .lt("updatedAt", cutoff);
  if (error) throw error;
  if (!projects || projects.length === 0) return { thresholdDays, candidateCount: 0, candidates: [] };

  // Defense in depth against a stale status column: exclude any project a real order line
  // actually references, regardless of what DesignProject.status currently says.
  const projectIds = projects.map((p: { id: string }) => p.id);
  const { data: referencedLines, error: lineError } = await supabaseAdmin
    .from("MapleOrderLine")
    .select("designProjectId")
    .in("designProjectId", projectIds);
  if (lineError) throw lineError;
  const referencedIds = new Set((referencedLines ?? []).map((l: { designProjectId: string }) => l.designProjectId));

  const candidates: AbandonedDesignCandidate[] = projects
    .filter((p: { id: string }) => !referencedIds.has(p.id))
    .map((p: { id: string; status: "draft" | "reviewed"; productName: string; createdAt: string; updatedAt: string }) => ({
      id: p.id,
      status: p.status,
      productName: p.productName,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
      ageDays: Math.floor((now.getTime() - new Date(p.updatedAt).getTime()) / (24 * 60 * 60 * 1000)),
    }));

  return { thresholdDays, candidateCount: candidates.length, candidates };
}
