# Phase 23 — Operational Trust Report

Classification per surface: **TRUSTED** (usable during a live event),
**PARTIAL** (usable with a stated limitation), **NOT READY** (cannot be used to
make an operational decision). Evidence is from the live probes in this phase.

| Surface | Class | Evidence |
| --- | --- | --- |
| **Radar (Level II single-site)** | **TRUSTED** | Real reflectivity/velocity/CC/ZDR/KDP/phi/SW moments; tilt availability verified live (4 tilts, 9 ms); warning→radar 1,276 ms; product switch 34–893 ms; warm tile 4 ms; honest 502/`DATA UNAVAILABLE` states from Phase 22. Limitation: single radar, max 4 cached volumes, 460 km interaction range, 78% of cold cost is decode. |
| **Warnings** | **TRUSTED** | Alert rail live (395 alerts), polygons from `/api/warnings` (3 active), warning click jumps and addresses the nearest radar in 1,276 ms; expired/active states shown with expiry times. Limitation: polygon feed volume is modest in this run, so large-outbreak list behaviour was not stressed. |
| **Lightning** | **NOT READY** | `/api/lightning/glm` → `available=false` (`GLM parser/runtime not available`), the workspace states it will not show zeros. Nothing fabricated, but no data. |
| **Outlooks (SPC, MCD, ERO)** | **TRUSTED** | Day 1 convective 27 ms, ERO 31 ms, MCD 267 ms, all served with their own source metadata; the Outlooks surface renders in 3,478 ms. |
| **Models** | **PARTIAL** | Fields exposed with explicit status; temperature-type fields work, vertical-velocity/ensemble fields are `NEEDS_SOURCE`/`RESTRICTED` with reasons. No ensemble spread interactivity. |
| **HSI** | **PARTIAL** | HSI panel opens ~1 s, dashboard ~5.7 s; consumes radar, environment, ground truth; reports `DATA INCOMPLETE` with confidence 46% and 34 unavailable inputs in the national scale. Honest, but not a distinguished input during an event. |
| **MesoAI** | **PARTIAL** | Produces a real, method-stated analysis (couplet screening, gate-to-gate shear, rotation proxy) with sources and caveats; latency ~12.6 s (panel) and ~30.4 s (watcher) prevents live-event use as a decision aid. |
| **Forecasting (soundings/hodographs)** | **NOT READY** | `/api/sounding` → 503 (`WEATHERPOWER_API_KEY` not configured); panel shows `NO SOUNDING PROFILE` / `NO WIND PROFILE`; every index `DATA UNAVAILABLE`. Surface observations (1,106/1,106 plotted) partially substitute. |
| **Satellite** | **TRUSTED** | Verified GOES platforms/products; satellite entry switches tabs (friction), data itself is sound. |
| **Tropical** | **PARTIAL** | NHC (1,287 ms) and JTWC (301 ms) live with generated-at metadata; storm layer works; no direct jump-to-storm. |
| **Surface observations** | **TRUSTED** | METAR/ASOS 36 ms; workspace plots 1,106/1,106 stations with live values. |
| **Spotter network / reports** | **PARTIAL** | 297 network positions render; LSR feed reachable but 0 reports in this run (nothing fabricated). |

## Trust summary

The pattern is consistent and deliberate: where data exists it is labelled with
its source and its method; where data is missing the app says `DATA UNAVAILABLE`
with a reason and never substitutes zeros or samples. The three **NOT READY**
surfaces (lightning, soundings, and — for live-event decision-making — MesoAI's
latency) are all *data/feed* problems, not rendering problems, and all three are
reported honestly on screen.

The radar, warning, outlook, surface-obs and satellite surfaces can be trusted
during a live event today.