# Phase 21 — Settings Reorganization Report

Part 2. Settings moved from subsystem-shaped sections
(`Layers / Observations / Overlays & panels / Units / Palettes / Alerts / Map /
Tools & export`) to workflow-shaped sections. Every control that existed before
still exists; the audit below says where each one went.

## 1. KEEP / MOVE / MERGE / REMOVE audit

### Settings sections

| Old section | Verdict | New home | Why |
|---|---|---|---|
| Layers | **MOVE** (split) | Severe Weather (lightning, range rings, storm tracks, spotters, tower pills, auto radar) + Flooding (counties) | The old section was a grab-bag: five of its six controls belong to a severe or flood decision, not to a subsystem called "Layers". |
| Observations | **MOVE** | Flooding (gauge/precip context) + Winter (temperature/dewpoint for frozen precip) | Surface obs answer different questions in different workflows; showing them next to the product that uses them beats a global section. |
| Overlays & panels | **MOVE** | Workspaces & Tools | These configure which panels a *workspace* shows — a workspace concern, not a weather concern. |
| Units | **MERGE** | Display & Map (velocity unit is a display choice) + Winter (references it) | A velocity unit is presentation. It was a whole section for three buttons. |
| Palettes | **MOVE** | Display & Map, with a Level II/legacy explainer | Palettes belong next to the renderer that applies them, not in a subsystem section. |
| Alerts | **KEEP** | Alerts | Already workflow-shaped. |
| Map | **MOVE** | Display & Map | Projection and camera pitch are display concerns. |
| Tools & export | **MOVE** | Workspaces & Tools | Panel-level utilities. |

### Individual controls

| Control | Verdict | Reason |
|---|---|---|
| Lightning toggle | **MOVE** | Severe Weather + Flooding (rain cores) and Tropical. One state, three honest entry points, one owner. |
| Secondary Towers / Radar Pills | **KEEP** | Severe Weather. |
| Auto radar selection | **KEEP** | Severe Weather. |
| Range rings | **KEEP** | Severe + Flooding (range to a basin). |
| County boundaries | **MOVE** | Flooding (county-based flash flood warnings). |
| Storm tracks | **KEEP** (now visible in Settings) | Previously only reachable inside the radar control card. |
| Spotters | **KEEP** | Severe. |
| Hurricane tracks & cones | **MOVE** | Tropical (previously only in the Tropics panel). |
| Reflectivity palette | **KEEP** | Display & Map, with the Level II / legacy-raster distinction spelled out. |
| `.pal` import | **KEEP** | Display & Map (also available in the Radar Workspace). |
| Map projection, camera pitch | **KEEP** | Display & Map. |
| Warning banners, Alert Settings button | **KEEP** | Alerts. |
| Pane layout pointer | **KEEP** | Still points at the top toolbar: one owner, no duplicate. |
| Radar opacity / smoothing / clutter filter | **MOVE** | Now visible in Severe Weather and Flooding (were card-only). |
| Velocity unit | **KEEP** | Winter + Display & Map. |
| Radar workspace / lightning workspace entry buttons | **NEW** | Settings links into the workspaces instead of re-listing radar products. |

### Removals

| Item | Verdict | Evidence |
|---|---|---|
| `showRadarSites` state | **REMOVE** | Written by 3 controls, read by 0 consumers. `RadarMap` renders tower pills from `showRadarPills` alone. Removed; the paired writes collapse onto the flag that is actually read. |
| Duplicate radar product pickers in Settings | **REMOVE** | Settings links to the Radar Workspace (`data-radar-workspace`) instead of re-listing products, so a product and its colour table can never disagree. |

## 2. Old section ids still resolve

An operator who had remembered "Layers" or "Tools & export" would land on a dead
anchor after the reorganisation. `SETTINGS_SECTION_ALIASES` maps every old id
onto its workflow home on load, and the "Current:" / "Last section remembered"
readouts use the resolved id. Measured:

```
layers → severe      observations → flooding   overlays → workspaces
units → display      palettes → display        map → display
tools → workspaces   radar → severe
```

## 3. An unknown remembered id is repaired, not honoured

Live check with a legacy id stored before the app mounted:

```
localStorage: "layers"     →  Current: Severe Weather
                               Last section remembered: Severe Weather
```

The same path also repairs a stored id this build has never heard of: the panel
falls back to Severe Weather and rewrites the key, so the settings panel can
never be left scrolled to an anchor that does not exist.

## 4. Workflow sections now say what the workflow cannot do

The Winter section states plainly that no dedicated winter dataset is verified
in this build and that snow-mix detection is a radar product, not a setting. The
Tropical section states that tropical outlooks are outlook products, not map
toggles. Empty workflow sections with a plausible-looking control would be worse
than an honest gap.

## 4. Verification

- Live check (headless, 1600×1000): the seven workflow pills render
  (`Severe Weather · Flooding · Winter · Tropical · Display & Map · Alerts ·
  Workspaces & Tools`), `Current: Severe Weather` on open, all seven
  `data-settings-section` anchors present and reachable by pill.
- `scripts/test-phase21-workstation.mjs` asserts every new anchor, that the old
  subsystem labels are gone, that the alias map covers all eight old ids, and
  that the Display section contains no product picker.
- Screenshots: `docs/phase21-screenshots/phase21-11..16`.