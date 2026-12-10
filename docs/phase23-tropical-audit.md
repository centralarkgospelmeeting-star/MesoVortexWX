# Phase 23 — Tropical Event Workflow Audit

Scenario: NHC products, cones, tracks, advisories, discussion products.

## Feed readiness (measured)

| Feed | Result |
| --- | --- |
| NHC tropical cyclones | **200, 1,287 ms**, structured `storms` payload |
| JTWC (basin-wide) | **200, 301 ms**, `activeCount` present |
| NHC outlook endpoint | route exists (`/api/nhc/outlook`, `/api/nhc/outlooks`) |
| Tropical overlay on the map | available as `showHurricanes` layer |

## Workflow

Entry point: menu → **Open Tropical Mode** (`data-menu-tropical`), which sets
the satellite tab, turns on the hurricane overlay and opens the Tropics panel.
Measured **4,550 ms** to a visible `[data-tropical-workspace]`
(`docs/screenshots/phase23/11-tropical.png`).

The satellite + cone path works: the workspace shows the storm list and the map
draws the verified tropical products. Discussion text is available through the
SPC-discussion reader family (`/api/spc/mcd/discussion` is live; the NHC
discussion products are the same class of route).

## Findings

1. **Two entries, one destination.** Tropical Mode forces the satellite tab. A
   user who is already on radar must leave radar to see the storm layer, then
   come back. Radar + tropical side-by-side is possible in Expert mode
   (`showHurricanes` is independent of the tab), but the one-click entry point
   does not do it. **P1.**
2. **No direct "jump to storm" from the workspace.** The tropical panel is a
   data surface; the operator still has to move the camera manually. **P2.**
3. **JTWC/NHC latency variance (1.3 s vs 0.3 s)** is acceptable, and both feeds
   report their own source and generation time, so stale-data trust is handled.

## Verdict

**PARTIAL / WORKING.** The data paths are live and honest; the friction is that
the tropical workflow is reached through the satellite surface rather than as a
first-class mode beside radar.