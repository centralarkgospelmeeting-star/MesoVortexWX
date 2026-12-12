# Phase 25 FastScan Validation

## Question
Real user expectation vs current implementation during active weather.

## What the system does (code-verified this phase)
- When FastScan is on, `components/RadarMap.tsx` polls the real frames
  endpoint every **10 s** (`setInterval(..., 10_000)`, only while the page
  is visible) and on focus/visibility return. The code comment is honest:
  "faster polling of IEM, not a verified ultra-low-latency feed."
- Ingest chip distinguishes first load from refresh (`LOADING {SITE}` vs
  `UPDATING {SITE}` — "previous volume is still on screen"); the previous
  tile stays visible until the new tile actually arrives (reveal is gated
  on real tile load, not a timer).
- A status chip shows `FASTSCAN READY · VERIFIED {scanTime UTC}` when the
  upstream scan time is known, else `FASTSCAN LIVE ONLY · NO VERIFIED
  SCAN TIME` — no fabricated freshness.

## What users expect (operational meteorologists)
Sub-minute, near-real-time new-volume updates during severe weather;
obvious "new scan playing" cue; confidence about how old the displayed
scan is; no flicker/regression to an older-looking first-load state.

## Assessment

| Expectation | Reality | Gap |
|---|---|---|
| New scan obviously arriving | Verified-scan-time chip + ingest reveal | Meets |
| Previous scan retained during update | Yes — tile replaced on load, message says so | Meets |
| No fake "first load" mid-event | First-vs-refresh distinguished by drawn-site memory | Meets |
| True low-latency (<60 s) push | **10 s polling of IEM frames**; end-to-end latency = IEM publish + ≤10 s poll | **Gap: polling, not push/partial-volume streaming** |
| Scan-age confidence | Scan time shown when verified; else explicit "no verified scan time" | Partial: no numeric age/staleness alarm |
| Progressive per-tilt updates | Whole-volume tile refresh only | Gap |

## Remaining differences (documented, not hidden)
1. Not event-driven push — a scan published just after a poll waits up to
   ~10 s plus upstream latency; during rapid tornadic evolution that can
   feel behind dedicated broadcast feeds.
2. No "data stale since HH:MM" alarm if the upstream stalls; the chip
   keeps showing the last verified scan time (honest but easy to miss).
3. No partial-volume/tilt-by-tilt reveal.

## Verdict
**PARTIAL — technically working and honest, not yet matching true
FastScan expectations.** Behavior is predictable and never fakes a
reveal; the gap is latency semantics (polling vs push), which is an
upstream-architecture limit, not a UI bug. No code change made in this
validation phase.
