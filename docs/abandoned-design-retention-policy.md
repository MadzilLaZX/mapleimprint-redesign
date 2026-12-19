# Abandoned Studio design retention: proposed policy, not yet activated

Written in response to an explicit directive to "design a safe retention and cleanup mechanism"
for abandoned Studio designs, while explicitly **not** deleting any customer artwork or activating
destructive cleanup without the owner's approval. This document is the design. Nothing in this
round's code can delete a `DesignProject`, a `DesignObject`, an `Asset` row, or a storage object —
only report on candidates (`src/lib/admin/abandonedDesigns.ts`, `GET /api/admin/designs/abandoned`).

## The problem

A customer can open Studio, upload artwork, and build a design without ever checking out. That
`DesignProject` row (plus its `DesignSide`/`DesignObject` rows and any uploaded `Asset`/Storage
objects) then persists forever — there is no cleanup job anywhere in this codebase. This is a
storage-cost and database-hygiene issue, not a correctness bug: nothing breaks, nothing is
customer-visible, and no live code path depends on these rows ever being removed.

## What counts as "abandoned" (the report's current criteria)

A `DesignProject` is a cleanup **candidate** when ALL of the following hold:

1. `status` is `"draft"` or `"reviewed"` — never reached `"ordered"`.
2. `updatedAt` is older than a configurable threshold (the report defaults to 90 days, overridable
   via `?thresholdDays=N`).
3. No `MapleOrderLine` row anywhere references it via `designProjectId` — checked independently of
   the `status` column, as defense in depth against that column ever being stale for any reason.

Condition 3 matters more than it might look: it means even if a bug somewhere left `status` stuck
at `"draft"` for a design that actually WAS ordered, the report would still correctly exclude it.
A design must fail BOTH checks to ever appear as a candidate.

## What this round built (safe, read-only, already live)

- `findAbandonedDesignCandidates()` (`src/lib/admin/abandonedDesigns.ts`) — a pure read query,
  unit-tested, no delete capability anywhere in the file.
- `GET /api/admin/designs/abandoned?thresholdDays=90` — staff-only (same session-cookie gate as
  every other `/api/admin/*` route), returns `{ thresholdDays, candidateCount, candidates: [...] }`.
  Call this any time to see the current scope of the problem — it's always safe, never mutates
  anything, and costs nothing to run repeatedly.

## What is deliberately NOT built yet, and the one question for the owner

No deletion mechanism exists. Before one is built, the owner needs to decide:

1. **Retention period**: 90 days (the report's default) is a reasonable starting guess, not a
   confirmed business decision — how long should an abandoned design's artwork be kept before it's
   eligible for removal?
2. **What "removal" means**: delete the `DesignProject` row and its `DesignSide`/`DesignObject`
   rows outright, or just the uploaded `Asset`/Storage files (freeing the actual storage bytes)
   while keeping the lightweight DB rows for historical/analytics purposes? These have very
   different storage-cost and recoverability tradeoffs.
3. **Who triggers it**: a scheduled Vercel Cron (fully automatic, no human in the loop per run) or
   a manual admin-triggered action (a human reviews the candidate list via the report above before
   confirming)? Given this operation is irreversible against real customer-uploaded artwork, a
   manual, reviewed trigger is the safer starting point — automating it later, once the criteria
   have been running and reviewed for a while, is a reasonable next step but not a default to start
   with.

## Recommended next step, once the owner answers the above

Add a SEPARATE `POST /api/admin/designs/abandoned/purge` route (not built this round) that:
- requires the same `thresholdDays` the report used, re-running the identical query at call time
  (never trusting a stale candidate list the admin might have looked at minutes earlier — a design
  could have been ordered in the meantime),
- requires an explicit confirmation in the request body (e.g. `{ confirm: "yes-delete-N-designs" }`
  echoing the exact count just reported, so a stray/scripted call can't silently wipe artwork),
- deletes `Asset`/Storage objects first, then the `DesignProject` row (cascading to
  `DesignSide`/`DesignObject` via the existing `on delete cascade`), logging exactly what was
  removed,
- is never wired to a Cron schedule without a separate, explicit instruction to do so.
