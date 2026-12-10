# Phase 21 — Lightning Workspace Report

Part 4. GLM lightning had no dedicated surface: flashes could only be seen as a
map layer toggled from three unrelated places, and the numbers the server
already computed were displayed nowhere.

## 1. Problem statement (measured)

| Fact | Before |
|---|---|
| Lightning toggles | 3 (Settings → Layers, the lightning panel, the radar control card) — all global |
| Flash count displayed | only as a map chip (`LIGHTNING · N FLASHES · M DENSE CELLS · 5 MIN`) |
| `metrics.occupiedCells01Deg` | computed by `deriveGlmMetrics`, never displayed |
| `extentLatKm` / `extentLonKm` | computed, never displayed |
| `meanEnergyJ` / `maxEnergyJ` | computed, never displayed |
| Flash locations (lat/lon/time/energy) | fetched into the map, never listed |
| `flashCount` | exposed in the API response, never shown outside a chip |

## 2. What was built

`components/LightningWorkspace.tsx`, opened from the menu entry
`data-menu-lightning-workspace`, in workflow order:

| Section | Contents | Source |
|---|---|---|
| Status | GLM availability chip + source + fetch time; when unavailable, the reason and an explicit statement that an empty layer and a missing feed are different findings | `payload.available`, `payload.reason` |
| **Flash Locations** | window picker (5/10/15 min), most recent flash points with LAT / LON / TIME (UTC) / ENERGY (J) | features in the response |
| **Flash Density** | canvas of the 0.1° occupied cells shaded by flash count, with a legend; the same binning the map density layer uses | features, binned identically to `RadarMap` |
| **Extent Density** | app-derived flashes per 1000 km², bounding box in km | `metrics.extentLatKm`, `metrics.extentLonKm`, `flashCount` |
| **Metrics** | all eight `GlmDerivedMetrics` fields + window | `payload.metrics` |

Window, refresh, and a "Show on map" checkbox (the single layer owner) live in
the header. Auto-refresh is 120 s, matching the map poll.

**Lightning is visible immediately.** Opening the workspace turns on the GLM map
layer if it is off, so the flashes this panel describes are on screen; closing
the panel does not silently turn them back off.

## 3. Honesty rules

- Extent Density is labelled **not official GOES Flash Extent Density** in the
  panel body, and every figure says where it comes from
  (`flashCount ÷ (extentLat × extentLon)`).
- When GLM is unavailable the panel shows the reason and `DATA UNAVAILABLE` —
  never zeros, because zero flashes and an unavailable feed are different
  findings.
- The density grid bins with the same `Math.floor(lat / 0.1)` expression as
  `RadarMap`'s density cells, so the panel and the map agree by construction.
- No value is carried over between windows; each refresh replaces the payload.

## 4. Live verification (headless, 1600×1000)

GLM is not configured in this deployment, which is exactly the case the panel
must handle:

```json
{
  "status": "unavailable",
  "sections": ["flash-locations", "flash-density", "extent-density", "metrics"],
  "flashRows": 1,                       // the DATA UNAVAILABLE row
  "densityCells": "0",                  // canvas states NO FLASHES IN WINDOW
  "metrics": ["Window (min)", "Flash count", "Flashes per minute",
              "Occupied 0.1° cells", "Extent latitude (km)",
              "Extent longitude (km)", "Mean energy (J)", "Max energy (J)"],
  "disclaimer": true
}
```

A separate end-to-end proof of the numbers themselves already exists and is
unchanged: Phase 18E provisioned a `netCDF4`-capable interpreter
(`/tmp/opencode/glm-venv`) and verified `deriveGlmMetrics` against synthetic
flashes (`scripts/test-phase18e-advanced-radar-tools.mjs`: 4 flashes in 2 cells →
`occupiedCells01Deg === 2`).

## 5. Type size

The repo bans sub-10px text on professional surfaces
(`scripts/test-ui-professional.mjs`). The first draft of this panel used
`text-[9px]` in five places; a measured check in the Phase 21 suite failed,
and the panel was corrected to `text-[10px]` throughout rather than the
assertion being relaxed.

## 6. Verification

`scripts/test-phase21-workstation.mjs` asserts the four sections, all eight
metric fields, the immediate-visibility behaviour, the honest disclaimer, and
the identical 0.1° binning. Screenshots:
`docs/phase21-screenshots/phase21-05..08`.

## 7. Known limits

- The window selector re-fetches `/api/lightning/glm?minutes=N`; the map layer
  still uses its own 5-minute request (shared cache, one flight per feed).
- The flash-locations table lists the most recent 8 points; the map draws all of
  them, and the panel says so.
- `minutes` is clamped to 1–15 server-side; the selector only offers verified
  options inside that range.