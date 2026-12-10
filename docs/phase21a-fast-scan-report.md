# Phase 21A — Fast Scan Report

Part 3. Question: is FastScan a scan *notification* or a scan *ingestion
visualization*? Why does the animation stop before the new scan appears?

## 1. Answer: it is both, depending on the product — and the ingest half is
time-based, not arrival-based

### A. Scan notification (all products) — works today

`components/RadarMap.tsx` already reports scan state honestly:

- `FASTSCAN READY · VERIFIED <scan time>` when the frames route reports a
  verified scan time and source.
- `FASTSCAN LIVE ONLY · NO VERIFIED SCAN TIME` when it does not.
- A `SCAN INGEST FRONTIER` banner and a scan notice are raised only when the new
  scan coincides with active weather (warnings, emergency effects, or a detected
  rotation), so quiet weather stays quiet.

Verified live for the default product (`super_res_ref`), whose frames response
states its own limitation:

```json
"reason": "LIVE ONLY - No verified scan-time index is available for
Super-Resolution Reflectivity (REFH (Level II reflectivity)); FastScan reveal is
disabled and no historical frames are fabricated."
"playbackSupport": "LIVE_ONLY", "loopAvailable": false
```

So for the app's default product, FastScan is **only a notification** — the
reason string above says "FastScan reveal is disabled". No animation is claimed.

### B. Scan ingestion visualization (archive/timestamped products only) — the
user's complaint

The reveal starts at `components/RadarMap.tsx` when
`tileUrl !== prevTileUrlRef.current && hasNewVerifiedScan && prevTileUrlRef.current && fastScanEnabled`
and runs for a **fixed** `FASTSCAN_REVEAL_MS = 6000` (a 6-second sweep), driven by
`requestAnimationFrame` on a progress value of
`(now - startedAt) / FASTSCAN_REVEAL_MS`.

Nothing in that path waits for the new tiles:

| Event | Code |
|---|---|
| new tile URL discovered (frames response) | starts the 6 s reveal |
| 6 s elapsed | reveal ends, previous-scan layer removed (`stopReveal`) |
| **new raster tiles actually loaded** | **no listener ends the reveal** |

The map already has the signal that would end it — the `sourcedata` handler
fires on every `tile.state === 'loaded'` — but the reveal does not subscribe to
it. Hence the reported behaviour: the beam animates for 6 s, stops, and the new
scan appears afterwards whenever the tiles arrive later than the timer.

## 2. Recommendation (not implemented this phase)

1. **End the reveal on arrival, with the timer as a cap.** Subscribe the reveal
   to `sourcedata` `loaded` events from the active raster source: when the first
   tile of the new scan lands, complete the opacity cross-fade and remove the
   previous-scan layer. Keep 6 s as the maximum so a never-arriving scan cannot
   leave a permanent beam.
2. **Report ingest latency instead of hiding it.** `onNewScan` currently sends
   `latencySec: 0` — a placeholder. The real number is
   `firstTileArrival - scanTime`, which the frames response already carries.
3. **Make the Level II case honest.** For `super_res_ref`/`super_res_vel`/`phi`
   the tile URL is constant (the volume cache refreshes underneath it), so no
   per-scan URL change exists and no reveal can ever fire. Either say
   "FastScan reveal: not available for this product" in the card (the API already
   says exactly this in its `reason` string) or drive the reveal from the
   frames-route scan time instead of the URL.

## 3. Evidence index

- `lib/radar/level2-polar.ts:33` — `VOLUME_TTL_MS = 45_000`, `VOLUME_CACHE` per
  site.
- `components/RadarMap.tsx:234` — `FASTSCAN_REVEAL_MS = 6000`.
- `components/RadarMap.tsx:2096` — reveal trigger (URL change only).
- `components/RadarMap.tsx:666-681` — `stopReveal` (timer-driven).
- `components/RadarMap.tsx:888-895` — `sourcedata` tile-loaded handler (the
  unused arrival signal).
- `/api/nexrad/frames?site=KLZK&product=super_res_ref` — "FastScan reveal is
  disabled … no historical frames are fabricated".