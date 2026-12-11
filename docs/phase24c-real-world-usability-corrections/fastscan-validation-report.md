# Phase 24C FastScan Validation Report

## Question
Does FastScan behave the way users expect during active weather? (Ignore previous classifications; use real workflow.)

## Real workflow expectation
- See when a new scan is arriving vs when data is current.
- Do not lose the previous scan while updating.
- Do not see "first load" messaging mid-event.
- Understand latency honestly (is this true sub-minute push or polling?).

## Evidence (code)
- `components/RadarMap.tsx` polls `/api/nexrad/frames` every 60s normally, 15s when FastScan enabled (`FASTSCAN_POLL_MS = 15000`). Comment states: “faster polling of IEM, not a verified ultra-low-latency feed.” Also refreshes on focus/visibility.
- Loading state: `radarIngestLoading` arms only when tile URL actually changes (not on cached re-render). `drawnSitesRef` distinguishes first session fetch vs refresh; chip shows `LOADING {site} RADAR` / first-fetch note OR `UPDATING {site} RADAR` / “Newer scan loading — the previous volume is still on screen”.
- Reveal (`scanIngesting`/sweep) is gated by real tile arrival for active source (`revealArrivedRef`, clears on active tile load). Not a fake timer-only reveal; previous tile remains visible until new tile loads (MapLibre source update).
- FastScan availability/status comes from `/api/nexrad/fastscan` and is displayed as polling status (honest labels in UI tests/history).

## Validation
- **New scan arriving indicator:** YES (UPDATING/LOADING chip + FastScan reveal state).
- **Previous scan retained during update:** YES (tile replaced on load; message explicitly states previous volume still on screen).
- **Mid-event "first fetch" confusion:** FIXED (Phase 24B/24C distinguishes first vs update using drawn-site memory).
- **Honest latency:** PARTIAL. It is 15s polling of IEM frames, not true low-latency push/partial-volume streaming. Users expecting MRMS/Level2 real-time streaming semantics may find 15s+IEM publish latency slower than dedicated broadcast tools.

## Gaps (exact)
1. **Not true low-latency push:** polling (15s) of IEM, not event-driven sub-minute streaming; end-to-end latency depends on IEM publish + poll interval.
2. **No scan timestamp delta/age indicator in the chip:** chip says loading/updating but does not show “scan age / next expected update” beyond existing status surfaces.
3. **No partial-volume/tilt progressive reveal:** full tile/volume updates, not per-tilt streaming.
4. **No explicit staleness alarm when source stops updating:** would show last frame; polling continues but user may need clearer "stale since X".

## Verdict
**PARTIALLY MEETS expectations.** Better than before (honest refresh state, no fake first-load during event). Still not equivalent to real low-latency broadcast FastScan feeds.
