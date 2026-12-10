# Phase 23 — Operational Readiness Audit: Severe Thunderstorm Event

Scenario: multiple severe thunderstorm warnings, an SPC Enhanced/Moderate risk,
radar activity, lightning, spotter reports. Workflow: warning navigation → radar
switching → product switching → lightning → outlooks. Measured 2026-12-10 on the
production build at `http://localhost:3000`.

## What actually existed during the run

| Signal | State | Evidence |
| --- | --- | --- |
| Active alerts in the alert rail | 395 alerts | `docs/screenshots/phase23/02-active-alerts.png` |
| **Warnings** (the polygon feed) | 3 active (Flood Advisory/Flood Warning) | `/api/warnings` → 3 features in 1,330 ms |
| Watches | 0 active | `/api/watches` → 0 features |
| Spotter reports (LSR) | 0 reports | `/api/lsr` → 0 features |
| Spotter network positions | 297 sites | `/api/spotter-network` → 297 features |
| SPC Outlook Day 1 | 1 product served | `/api/spc/outlooks?day=1` → 200, 27 ms |
| SPC MCD | 1 discussion | `/api/spc/mcd` → 200, 267 ms |
| Lightning (GLM) | **UNAVAILABLE** | `/api/lightning/glm` → `available=false` |

The scenario's premise (multiple severe thunderstorm warnings + radar activity)
was only partially present in the live feed, so the severe workflow was measured
with the data that existed: warning navigation and radar/product work were
exercised against real feeds; lightning and reports could only be observed in
their unavailable state.

## Workflow results

| Step | Result | Time-to-information |
| --- | --- | --- |
| Warning list open | works | ~1.8 s to the WARNINGS list |
| Warning click → radar jumps to the warning area and switches the addressed site | works | **1,276 ms** (`03-warning-jump.png`) |
| Radar switch to another site (search → KFFC) | works | **754 ms** (`04-radar-switch.png`) |
| Product switch (reflectivity → velocity) | works | **34 ms** label + tiles on a warm volume; 893 ms to CC (`05`,`06`) |
| Lightning workflow | opens, honest `DATA UNAVAILABLE` | **1,097 ms** (`07-lightning-workspace.png`) |
| Outlook workflow (Outlooks tab, SPC product) | works | **3,478 ms** (`10-outlooks.png`) |
| Storm reports | opens, 0 reports present | **2,360 ms** (`13-storm-reports.png`) |
| MesoAI storm analysis | works | panel **2,661 ms**, then result **12,587 ms** (`08-mesoai-analysis.png`) |

The radar surface is no longer the bottleneck: after Phase 22 the warnings→radar
jump is ~1.3 s and a site switch on a warm volume ~0.75 s.

## Failure points observed

1. **Lightning has no data.** The GOES-R GLM feed is unavailable
   (`GLM parser/runtime not available`), so the lightning half of a severe
   workflow cannot be evaluated operationally. The app is honest about it and
   never draws zeros. Severity: **P0 for convective events** (see trust report).
2. **MesoAI adds ~12.6 s** before the analysis text appears, even with a warm
   volume (`/api/mesoai/watcher` alone measured 30.4 s in the API probe; the
   panel's analysis fetch measured 12.6 s). For a fast-moving storm that is a
   real gap between "I see the signature" and "I have the written answer".
3. **No severe thunderstorm warning polygons existed to click through** in this
   run, because only 3 warning polygons were active nationally. The path itself
   was exercised via an available Flood Warning; a genuine multi-warning
   outbreak would add list-length friction, not new paths.

## Verdict for this scenario

**PARTIAL.** Radar navigation, product switching and outlook access are fast and
honest. Lightning is unavailable and MesoAI is slow, so a severe thunderstorm
event can be *seen* here but not fully *assessed* here.