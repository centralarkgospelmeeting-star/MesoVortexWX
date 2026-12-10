# Phase 23 — Storm Chaser Workflow Audit

Scenario: radar + lightning + warnings + observations + road navigation, used
from a vehicle mid-chase.

## Measured, from a standing start

| Need | Time | Path used |
| --- | --- | --- |
| Warnings list | ~1.8 s | alert rail button |
| Jump radar to the warning | **1,276 ms** | warning row click |
| Switch radar site | **754 ms** | search |
| Change product (VEL) | **34 ms** | compact controls → drawer |
| Change tilt | seconds (tile level) | drawer |
| See spotters | 297 positions rendered | spotter network layer |
| Lightning | **1,097 ms** to open, then `DATA UNAVAILABLE` | Lightning Workspace |
| Return to radar from other modes | 1 click (surface tabs) | — |

## Findings for chaser use

1. **Roads/navigation context is good.** The basemap is the OpenFreeMap vector
   planet, so roads render alongside radar at every zoom — a chaser keeps
   geography while reading the storm. `docs/screenshots/phase23/24-radar-return.png`.
2. **Tower pills make site switching hand-on-wheel fast**, and Phase 22 hover
   warming means the click already has the volume loaded (site switch measured
   754 ms, product switch 34 ms).
3. **The single biggest operational loss is lightning.** A chaser needs
   strike-rate trends to decide when to reposition; the GLM feed is unavailable
   and the workspace says so. **P0 for this user.**
4. **Compact controls hide radar-reading context.** The radar card is a compact
   strip (site / product / tilt) and the product catalog is behind an expand
   button. That is good for clutter, but on a phone/tablet in a vehicle the
   product list is small. **P2**.
5. **No vehicle-safe full-screen mode.** Broadcast mode exists and is useful
   for a large display, but there is no minima-set "driving" layout
   (warnings + one radar + one product, nothing else). **P1**.
6. **MesoAI takes ~12.6 s** — too slow to act on, though it is fine as a
   post-hoc debrief.

## Verdict

**PARTIAL.** The radar/site/product cycle is chaser-fast, roads are present, and
honest unavailable states prevent bad decisions. Lightning absence and the
analysis latency keep it from being a chase tool.