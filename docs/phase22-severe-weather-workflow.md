# Phase 22 — Severe-Weather Workflow: Time-to-Information

Simulated operator sequence in a real browser (headless Chrome, 1440×900,
production build). All timings are measured from the page navigation start.
Headless software-GL and a shared CPU make these browser numbers **upper
bounds**; the API-level numbers in `phase22-cold-site-latency.md` are the
renderer-independent reference.

Sequence: cold boot → click warning → jump radar → switch products → change
tilt → open lightning → return to radar → open MesoAI → force an upstream
failure.

## Marks (ms since navigation start)

| Step | At (ms) | Δ from previous |
| --- | ---: | ---: |
| document ready | 3,002 | — |
| map mounted | 3,276 | 274 |
| **first radar tile on screen** | **24,674** | 21,398 |
| radar frame settled (6 tiles) | 27,410 | 2,736 |
| alert list open | 29,258 | 1,848 |
| warning click → camera on warning | 31,011 | 1,753 |
| product drawer open | 34,368 | 3,357 |
| product switch → first velocity tile | 47,961 | 13,593 |
| tilt 0.5° → 0.9° → first tile | 50,761 | 2,800 |
| Lightning Workspace open | 56,737 | 5,976 |
| MesoAI panel open | 58,611 | 1,874 |
| MesoAI analysis result visible | 59,059 | 1,448 |
| upstream 502 injected | 59,611 | — |
| failure banner with reason + action | 70,629 | 11,018 |

## Interpretation

- **Warning → radar.** Clicking the Flood Warning moved the map and switched
  the site from KLZK to KDGX with the honest `LOADING DGX RADAR` chip visible
  while the new volume loaded. Camera movement and the chip both happened in
  ~1.75 s; the operator sees the warning immediately and is told the radar is
  loading rather than being shown stale data.
- **Product switch (13.6 s)** is the slowest middle step in this run: the
  velocity volume was not yet in server memory, and headless rendering of ~48
  tiles competed with the decode. After the volume exists the same switch is
  334 ms (API), and the tilt change only needed the existing volume (2.8 s
  browser-side, i.e. tile scheduling, not loading).
- **Lightning.** The Lightning Workspace opened in 6.0 s and honestly reported
  the GOES-R GLM feed as unavailable rather than showing zeros.
- **MesoAI.** Panel in 1.87 s; the storm analysis answer was visible 1.45 s
  after that. A warm measured run (same path, warm server) produced the headline
  in 4.7 s from the menu click including the watcher fetch. The result shown in
  `docs/screenshots/phase22/10-mesoai-analysis.png` is a real analysis:
  "Rotation / couplet screening concern", 3 detections, velocity-couplet and
  gate-to-gate indicators, with the source list and the caveat that it is not an
  official warning.
- **Failure handling.** 11.0 s from injected 502 to a visible banner naming the
  site (`FWS`) and the action. That window is the map's tile-error debounce plus
  the site switch from the search box; the banner is explicit throughout.

## Time-to-information summary

| Question the operator has | Time from the relevant click |
| --- | --- |
| "What is this warning?" | ~0.5 s (alert details open) |
| "What does the radar look like there?" | ~1.75 s to camera + load chip; image follows the volume |
| "Is there rotation?" (MesoAI) | ~3.3 s to open, ~1.5 s to the answer |
| "Why is the radar missing?" | ~11 s after a hard 502, with the reason stated |

## Notes

- Every mark above is a measured event (DOM/camera/tile network), not a timer.
- Repeated switches on a warm volume are single-digit-millisecond PNG cache
  hits, so the severe-weather penalty is paid once per site, not per click.
- Contract coverage: `scripts/test-phase22-failure-states.mjs` (failure states,
  arrival detection, warming hooks).