# Phase 24B FastScan Reality Check

## Real user workflow (expectation)
During active severe weather an operator watches one radar, expects the volume to update in place, and needs to know (a) whether a newer scan is arriving, (b) whether they are seeing the old scan or the new one, and (c) that the display is not "stuck" or silently reset. A "first scan fetch" message minutes into an event reads as a failure.

## What the implementation actually does (evidence)
- `components/RadarMap.tsx` polls `/api/nexrad/frames?site=...` every 60s normally and every 15s when FastScan is on (`FASTSCAN_POLL_MS = 15000`, comment: "faster polling of IEM, not a verified ultra-low-latency feed"). It also revalidates on window focus / visible.
- The displayed frame URL changes only when the poll returns frames and the selected frame (latest) is applied. `radarIngestLoading` becomes true when a new tile URL differs from the previous for a non-satellite mode.
- FastScan reveal (`scanIngesting` + sweep) is driven by real tile arrival: on tile source load for the active selected site it sets `revealArrivedRef`/clears loading and runs the reveal animation; it is not a fake timer-only reveal (Phase 21B/24A contract preserved). Product switches never arm the reveal (Phase 24A guard in code/tests).
- Live status pill comes from `/api/nexrad/fastscan` and is labeled honestly (`LIVE (Polling 15s)` / `Live polling (15s)`, "not a verified ultra-low-latency feed").
- Gap found: the loading chip always rendered `LOADING {site} RADAR` and "First scan fetch for this site takes a few seconds" even for mid-session refreshes.

## Correction made (minimal, P1)
- `components/RadarMap.tsx`: track sites that have actually drawn a tile this session (`drawnSitesRef`). When a new tile URL is requested, set `radarIngestFirst` based on whether that site has drawn before. Mark the site drawn on real tile arrival for the active site. Chip now reads `LOADING {site} RADAR` / "First scan fetch..." only for a first session fetch, and `UPDATING {site} RADAR` / "Newer scan loading — the previous volume is still on screen" for refreshes.

## Reality verdict
- Honest: faster polling of IEM + real-tile-gated reveal. Not a sub-minute vendor low-latency push feed; the UI says "polling 15s".
- Operator clarity improved: refresh vs first-load is now distinguished; previous volume remains visible during update (existing behavior, now stated).
- No fake-data behavior introduced; no fabricated "live" claims.
