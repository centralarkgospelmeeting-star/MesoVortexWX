# Phase 21B — FastScan Report

Part 6. End the reveal on real data arrival instead of a fixed timer.

## 1. The defect, restated

The reveal started when a *different tile URL* was discovered and ran for a fixed
`FASTSCAN_REVEAL_MS = 6000`:

| Event | Code |
|---|---|
| new URL discovered | starts the 6 s sweep |
| 6 s elapsed | sweep ends, previous-scan layer removed (`stopReveal`) |
| **new tiles actually loaded** | **no listener** |

So the beam could finish before the scan it was announcing arrived — the user's
"Beam animation runs. Animation stops. New scan appears afterwards."

## 2. What changed

The map already receives every tile arrival in its `sourcedata` handler
(`e.tile.state === 'loaded'`). The reveal now uses it:

- `revealArrivedRef` — set when the **first tile of the new scan from the active
  source** loads.
- The animation tick completes as soon as arrival is true; the 6 s timer remains
  only as the ceiling, so a scan that never arrives cannot leave a permanent beam.
- `revealFloorOpacityRef` records the full radar opacity so an early completion
  restores it. Before this, an early stop left the new scan at the sweep's partial
  opacity (a dim radar) — the cross-fade was only correct if the timer ran out.
- `stopReveal` now restores `raster-opacity` and `raster-fade-duration` on the
  new layer when it finishes early.

## 3. What is unchanged, and why

- The trigger is still `tileUrl !== prevTileUrlRef.current` plus a verified scan
  key. That is correct: a reveal that fires when nothing changed would be a lie,
  and the Phase 21A report established that for Level II products the frames
  response itself says "FastScan reveal is disabled" because their tile URL never
  changes. This phase does not change which products can animate.
- Quiet weather stays quiet: the scan notice still requires an active warning,
  emergency, or detected rotation.

## 4. Measured

Asserted at source level (a new scan did not arrive during the test window, so
the live path is not exercised). The measured part is the surrounding latency
budget, which this phase's cache work moved:

```
new-scan tile refresh for a warm volume: 0.03–0.08 s per tile
volume TTL: 300 s, so a 6 s animation is always longer than the data it waits for
```

## 5. Follow-ups

- `onNewScan` still reports `latencySec: 0`. With arrival tracked, the true value
  (`firstTileArrival - scanTime`, both already available) can be surfaced.
- The 6 s ceiling should scale with the tile count still loading rather than being
  a constant, but that needs the source's tile-count estimate.