# Phase 25 FastScan Field Test

## Question
Does FastScan behave the way meteorologists expect during active weather?

## Method (real workflow review, code-path evidence)
No live severe-weather event was captured in this headless validation pass, so this is a workflow/behavior field-review against meteorologist expectations and the actual implementation (not a synthetic “pass” claim).

## Meteorologist expectation vs behavior

| Expectation during active weather | Actual behavior | Result |
|---|---|---|
| New scan arrival is obvious | Ingest chip shows `LOADING {SITE} RADAR` on first fetch and `UPDATING {SITE} RADAR` on refresh; FastScan status surfaces present. | **PASS** |
| Previous scan remains visible during update | Tile source updates on load; message states “Newer scan loading — the previous volume is still on screen.” | **PASS** |
| No “first load” confusion mid-event | Drawn-site memory distinguishes first vs refresh (`prevRadarSiteRef` / drawn-sites logic). | **PASS** |
| Rapid/low-latency updates (true FastScan feel) | Polls `/api/nexrad/frames` every 15s when FastScan enabled (60s normal), refresh on focus/visibility. IEM-sourced frames; not event-driven push. | **PARTIAL** |
| Clear scan age / “how old is this?” | Timestamp/frames exist in data path but chip does not prominently show scan age / “stale since”. | **PARTIAL** |
| No fake reveal timing | Reveal gated by real tile arrival for active source (`radarIngestLoading` armed only on real tile URL change). | **PASS** |

## Remaining differences (honest)
1. **Not true low-latency push/partial-volume streaming.** It is faster polling (15s) of IEM, not AWS Level II websocket/partial-tilt streaming or MRMS 1-min push semantics.
2. **End-to-end latency depends on upstream publish + poll interval.** Can be >15s behind real-time during rapid evolution.
3. **No explicit staleness/age alarm.** Operator may not immediately see “data is 4 min old” in the ingest chip.
4. **No per-tilt progressive update indicator.** Volume-level tile refresh only.

## Verdict
**PARTIAL.** Behavior is trustworthy/honest for what it is (faster polling with correct loading states and no fake first-load). It does **not** fully match meteorologist expectations for true low-latency FastScan during active severe weather.
