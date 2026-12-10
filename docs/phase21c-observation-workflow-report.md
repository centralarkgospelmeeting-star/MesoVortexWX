# Phase 21C — Observation Workflow Report

Part 6. METAR, Surface, ASOS, Mesonet, PWS.

## 1. Overlap audit

| Network | Panel that owns it | Feed | Duplicated in |
|---|---|---|---|
| METAR | Surface panel (`metar` layer) + METAR/ASOS panel | `/api/metar/geojson` | Settings → Winter (removed this phase) |
| ASOS | **one layer: `aviation`** — fed by *two* routes (`/api/asos/geojson` + `/api/surface/awos`) | `lib/surface/types.ts:145-153`: "subset view, not an independent ASOS feed" | — |
| AWOS | also folded into `aviation` | `/api/surface/awos` | — |
| Mesonet | Surface panel | `/api/surface/mesonet` (ISUSM) | Settings → Flooding (removed this phase) |
| PWS | Surface panel | `/api/surface/pws` | — |
| Buoy / Marine | Surface panel | NDBC | — |

Total surfaces for observations: **3 menu entries and 3 panels before; 2 and 2
now** (METAR/ASOS merged, Surface kept).

## 2. Two real bugs found and fixed

| Bug | Symptom | Fix |
|---|---|---|
| **METAR/ASOS checkbox wrote the wrong layer.** `app/page.tsx:3385` wrote `surfaceLayers.metar` even when the ASOS source was selected, so the checkbox did not control the layer on screen. | Toggling "Show stations on map" in the ASOS view changed METAR stations | The checkbox now writes `surfaceSource === 'asos' ? 'aviation' : 'metar'` (and keeps `showMetars` in sync for the METAR case) |
| **Aviation station count was overwritten.** The ASOS and AWOS queries both wrote `counts['aviation']`, so the Surface panel's number was whichever route answered last. | The Aviation network count was wrong whenever AWOS succeeded | `counts[query.layer] += layerFeatures.length` (both routes accumulate; both mark ready) |

## 3. Ownership after this phase

```
Observations → Surface observations   (6 networks, one master toggle, one list)
             → METAR / ASOS stations (one panel, segmented METAR/ASOS toggle)
Radar map                        ← the same layers, plotted
```

Rule applied: **one panel per workflow, one layer per network.** The METAR/ASOS
panel is a *list view* over two layers of the same feed family; it is not a
second source of truth.

## 4. Remaining

- `lib/capabilities/observation-capabilities.ts` marks wunderground / tempest /
  davis / coop **UNAVAILABLE** (they need keys); `SURFACE_NETWORKS` lists them,
  so the Surface panel's network inventory must keep showing them as
  unavailable rather than hiding them — it does.
- The Surface panel's per-network `<details>` and the Settings network
  checkboxes were duplicates; the Settings copies are removed this phase.
- Mesonet/PWS/buoy/marine remain one panel with per-network toggles — merging
  them further would hide the per-network status the forecaster needs.