# Low-memory development constraints (standing, permanent)

Added 2026-12-28 after repeated full-system freezes/crashes on the primary development
machine (16 GB RAM, Windows 11, ~31.7 GB commit limit) caused by `next dev` + Playwright +
background agent work running concurrently. This document is the authority for how to work
on this machine going forward — it supersedes any earlier guidance (including code comments)
that assumed more headroom than this machine actually has.

## Resource rules

- One development task at a time. One agent. No parallel subagents, no simultaneous
  background jobs for this repo.
- Playwright: `workers: 1` (see `playwright.config.ts` — this supersedes the earlier,
  empirically-tuned `workers: 2`, which was tuned for test reliability, not for this
  machine's actual memory ceiling).
- One browser instance, one `next dev` server at a time. Never run a production build while
  a dev server or a test suite is running. Never run typecheck + lint + tests simultaneously.
- Never run the full ~800+ test suite after a small fix — run only the targeted spec/grep.
- Never generate the full static site (2,000+ pages) locally after a routine change.
- Never raise `NODE_OPTIONS --max-old-space-size` or similar as a workaround — the ceiling is
  the physical machine, not V8's default heap.
- Close browser/test processes as soon as a run finishes; don't leave a server "running for
  later." If a run is killed/times out, verify no orphaned `next dev`/Playwright processes are
  left behind (see Phase 0 check below) before starting the next one.

## Before any resource-intensive operation (build, full test run, multi-spec Playwright run)

Check actual Windows memory first, with a lightweight native command, e.g.:

```powershell
$os = Get-CimInstance Win32_OperatingSystem
$free = [math]::Round($os.FreePhysicalMemory/1MB,2)
$total = [math]::Round($os.TotalVisibleMemorySize/1MB,2)
"FreeGB=$free TotalGB=$total UsedPct=$([math]::Round((($total-$free)/$total)*100,1))"
```

Thresholds (physical RAM used %):

| Used % | Action |
|---|---|
| < 70% | Proceed with one controlled task. |
| 70–80% | Lightweight editing and targeted checks only — no new builds/browser tests. |
| > 80% | Do not start builds, browser tests, or any heavy operation. |
| > 85% | Stop your own heavy operations now, save a checkpoint, let memory recover. |

Also sanity-check committed memory isn't near the commit limit. If memory can't be checked,
do not assume there's headroom — treat it as if it were already above 80%.

Do not wait until Windows itself becomes unresponsive before reacting.

## Identifying abandoned processes

Only kill a process you can positively tie to this project — e.g. a `node.exe` whose command
line points at this repo's `.next\dev\build\...` path. Check with:

```powershell
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Select-Object ProcessId,CommandLine
```

Never kill a bare `chrome.exe`/`msedgewebview2.exe` without first confirming (via
`CommandLine -match 'ms-playwright'`) that it's a Playwright-launched browser and not the
user's own browser/VS Code webview.

## Moving heavy work off this laptop

Prefer GitHub Actions / Vercel Preview infrastructure for anything resource-heavy (full
builds, full static generation, full regression, full typecheck/lint, multi-breakpoint visual
sweeps) once that infrastructure is confirmed available and isolated from Production and
fulfillment systems. Never claim a deferred check passed — if it wasn't actually run
(locally or remotely), say so explicitly and log it as deferred.

## Progress checkpoint

See `docs/round4b-progress-checkpoint.md` for the lightweight, session-independent checkpoint
(completed/current/remaining tasks, latest commit, known issues, next safe action). Update it
at the end of every batch of work so a fresh session can resume without replaying this whole
history.
