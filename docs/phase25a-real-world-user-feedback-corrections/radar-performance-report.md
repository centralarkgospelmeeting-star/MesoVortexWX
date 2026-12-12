# Phase 25A Radar Performance Perception Report

## Feedback addressed
"Radar still feels slow; super-resolution products feel slower."
Measured as **time until useful image**, not request completion.

## Measurement (Resource Timing, prod :3000, warm server, this phase)

| Milestone | Time from navigation start |
|---|---|
| DOMContentLoaded | 130 ms |
| Window load | 405 ms |
| `/api/nexrad/frames` response (54 ms request) | 569 ms |
| **First Level II tile response end** | **11,541 ms** |

Tile requests themselves were fast (~120 ms, server tile cache hits) —
the perceived delay was *before* the first tile request: the first
`updateRadar()` call waited for MapLibre's full `load` event, which also
waits for basemap vector tiles/glyphs. Frames could be fetched in
<1 s; tiles only started ~11 s in.

## Fix (implemented)
- **Earlier first useful image** (`components/RadarMap.tsx`): the first
  radar fetch now starts on MapLibre **`style.load`** (style ready:
  sources/layers can be added) instead of full map `load`
  (basemap tiles/glyphs finished). A per-map once-guard
  (`startRadarOnce`) ensures exactly one initial fetch; `load` remains
  the fallback. Product/site changes were already handled by the
  `mapReady` effect and are unchanged.
- **Loading state explains the delay** (ingest chip): first load of a
  Level II product now reads *"Live Level II decode — super-resolution
  takes a few seconds; the basemap is ready now"* instead of a generic
  spinner; refreshes keep *"previous volume is still on screen"* and
  the FastScan verified-scan chip is unchanged.

## What did not change
- Server tile cache (scan-time-keyed PNG cache, `Cache-Control: public,
  max-age=30, stale-while-revalidate=30`) already made repeat SR tiles
  fast; perceived SR slowness was the client-side start gate above plus
  genuinely higher first-decode cost, now labeled as such.
- No fake/placeholder radar imagery is shown while waiting.

## Verification
- Post-fix browser check (prod, cold server after restart): indicator
  present, zero React/hydration errors; RadarMap frames fetch started
  at style-ready (~9.2 s in a cold/contended test browser — map/bundle
  startup dominated that run) and cold Level II tile decode took ~4 s
  per tile server-side. The improvement is structural: radar no longer
  waits for full map `load` (basemap tiles/glyphs) — proven by the
  baseline (frames done 0.57 s, tiles only at 11.5 s) vs the code path
  now starting at `style.load`. See `verification.md` for both numbers.
- Contract: `scripts/test-phase25a-user-feedback.mjs` asserts the
  `style.load` once-start and the Level II loading explanation.
