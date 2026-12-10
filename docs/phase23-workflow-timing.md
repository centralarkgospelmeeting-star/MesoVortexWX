# Phase 23 — Workflow Timing Report

All values are **time-to-information** measured against DOM state, camera state
and real tile/network events in a headless Chrome session on the production
build. Headless software-GL and a shared CPU make these upper bounds; the
API-level reference is measured separately below.

## Workflow timing (ms)

| Step | Time | Where measured |
| --- | ---: | --- |
| Map mounted | 2,347 | boot |
| Radar frame settled (6 tiles) | 8,641 | tile network events |
| **Warning click → radar on the warning** | **1,276** | camera + `RADAR SITE` change |
| Radar switch (search → KFFC) | 754 | `RADAR SITE` label |
| Product switch → velocity | 34 (warm) / 893 (CC, cold PNG) | `PRODUCT` label + tiles |
| Lightning Workspace open | 1,097 | workspace header |
| MesoAI panel open | 2,661 | `[data-mesoai-panel]` |
| **MesoAI analysis result visible** | **12,587** (after panel) | `[data-mesoai-headline]` |
| HSI dashboard open | 5,691 | `[data-hsi-dashboard]` |
| HSI panel open (clean run) | ~1,000 | `[data-hsi-panel]` |
| Outlooks tab ready | 3,478 | outlook product on screen |
| Tropical Mode ready | 4,550 | `[data-tropical-workspace]` |
| Storm reports panel | 2,360 | panel visible |
| Forecaster Toolbox | 5,499 | toolbox visible |
| Forecaster Workspace (expert panes + analysis panel) | 1,960 | `[data-atmospheric-analysis]` |
| Surface Observations workspace | 3,460 | `1106/1106 plotted` |
| Broadcast Mode on | 752 (clean state) | `[data-broadcast="true"]` |
| Cross-section draw mode entry | no marker within 6.8 s | no hint rendered (see friction report) |

## Feed latency reference (API probe, same build)

| Feed | Status | Time |
| --- | ---: | ---: |
| Level II manifest | 200 | 175 ms |
| Tilt availability | 200 | 9 ms |
| Lightning GLM | 200 (available=false) | 6 ms |
| LSR reports | 200 (0 features) | 11 ms |
| SPC outlook Day 1 | 200 | 27 ms |
| WPC ERO | 200 | 31 ms |
| METAR surface obs | 200 | 36 ms |
| Watches | 200 (0 features) | 226 ms |
| Spotter network | 200 (297) | 200 ms |
| MRMS AWS index | 200 | 277 ms |
| JTWC | 200 | 301 ms |
| PWS | 200 (5) | 300 ms |
| Storm analysis (KFFC) | 200 | 15,195 ms |
| Warnings | 200 (3) | 1,330 ms |
| SPC MCD | 200 | 267 ms |
| Tropical cyclones | 200 | 1,287 ms |
| Level II tile (cold volume) | 200 | 19,082 ms |
| MRMS QPE tile | 200 | 2,343 ms |
| Availability probe (KFWS) | 200 | 2,337 ms |
| Sounding | 503 | 107 ms |
| **MesoAI watcher** | 200 | **30,382 ms** |

## Reading

- The radar interaction loop (warning → radar → site → product) is
  sub-1.5 s; radar is not the constraint.
- The two heavy latencies are **MesoAI analysis (~12.6 s)** and **MesoAI
  watcher (~30.4 s)**. Both are request-path work against verification feeds.
- **The Level II tile at 19 s** is a cold-volume decode (78% worker decode per
  Phase 22) observed once per site per 5-minute TTL; warm tiles are 4 ms.
- Panels that only read local state (HSI panel, forecaster workspace, toolbox)
  open in 1–5.5 s.