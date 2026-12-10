# Phase 21C — Workspace Ownership Report

Part 1. One capability, one owner, one obvious place. Classification:
**PRIMARY OWNER** / **SECONDARY ACCESS** (legitimate shortcut) / **DUPLICATE**
(same control in two places) / **ORPHANED** (exists, unreachable).

## 1. Matrix

| Capability | Primary owner | Secondary access | Duplicate | Orphaned |
|---|---|---|---|---|
| Radar product, tilt, palette, opacity, smoothing, clutter filter, tile fade, FastScan | **Radar Workspace** (Sections: Products, Tilts, Playback, Display, Color Tables) | Radar control card (bottom bar) — same component, one state | Settings → Severe (removed this phase) | — |
| Radar overlays (warnings, watches, MDs, lightning, range rings, counties, spotters) | **Radar Workspace → Overlays** | Alert Settings for per-event-type policy | Settings → Severe/Flooding/Tropical (removed or merged this phase) | — |
| Radar site + auto radar + tower visibility | **Radar Workspace → Site** | Search, tower pills, auto radar, alert jump | — | — |
| GLM lightning data and metrics | **Lightning Workspace** | Radar Workspace overlays toggle (the map layer) | Settings severe/flooding/tropical toggles (this phase: removed) | `openPanel === 'Lightning'` stub (removed this phase); `Sidebar.tsx`, `FloatingProductPanel.tsx` |
| Alert policy (per-type show/notify/voice/colour/profile) | **Alert Settings** | Settings → Alerts entry | — | — |
| Alert list and detail | **Alert rail** | Warning banner, map polygons | — | — |
| HSI rail / HSI dashboard | **HSI Dashboard** (entry "HSI") | HSI rail entry (kept: two different depths) | **two independent loaders of the same 5 inputs** (`HsiPanel.tsx:91-171` vs `lib/hsi/hsi-input-source.ts`) | — |
| Forecast/model selection + comparison | **Models panel (Model data)** | Settings → Winter shortcut (removed this phase) | ForecastWorkspace placeholder boxes duplicate the live selects below them | — |
| Soundings (Skew-T / hodograph / indices) | **Atmospheric Analysis panel** (map sounding tool) | — | — | — |
| Surface observations (6 networks) | **Surface observations panel** | Radar Workspace / map station-model layer | Settings → Flooding network checkboxes; Settings → Winter OBSERVATIONS (removed this phase) | — |
| METAR / ASOS station list | **METAR / ASOS panel** (merged entry this phase) | Surface panel (aviation layer) | Panel + Surface layer toggle (fixed this phase: the checkbox wrote the wrong layer) | — |
| Tropical cyclones | **Tropical cyclones panel** | "Open Tropical Mode" shortcut (sets tab + panel + hurricanes) | — | — |
| Map tools (measure, draw, export PNG/GIF) | **Toolbox** (floating, opened from the drawer) | Settings → Workspaces & Tools embed | — | — |
| MesoAI analysis | **MesoAI panel** (drawer button) | — | — | — |
| XSEC cross-section | **XSEC tool** (drawer) | — | — | — |
| Broadcast/presenter graphics | **Broadcast Controls + BroadcastAlertGraphic** | — | — | — |
| View status | — | — | header status line + pane badges + Radar Workspace | **the panel itself (removed this phase)** |
| Data sources | **Credits & About** (`/about`) | — | — | `openPanel === 'DataSources'` block (removed this phase) |

## 2. Duplicate control counts, before → after

| Control | Before | After |
|---|---|---|
| Lightning on/off | 5 (Settings ×3, Radar Workspace, legacy panel) + 1 content owner | **2** (Lightning Workspace "Show on map", Radar Workspace Overlays) |
| Auto radar | 3 (Settings, Radar Workspace, auto-radar engine) | **1** (Radar Workspace Site) + engine |
| Range rings | 4 (card, Settings ×2, Radar Workspace) | **1** (Radar Workspace) |
| Surface/METAR map toggle | 3 (Surface panel, METAR panel, Settings) | **2** (Surface panel, METAR/ASOS panel — each writes its own layer now) |
| View status panel | 1 stub + 3 readouts of the same data | **0** (removed) |
| METAR vs ASOS menu entries | 2 doors, 1 room | **1** |

## 3. Implementation this phase

1. Removed the View status stub and its menu entry.
2. Removed the unreachable Data Sources panel (its content lives on `/about`, as
   `scripts/test-about-credits.mjs` already required).
3. Merged METAR + ASOS into one menu entry; the panel already shared one render
   block and one segmented toggle.
4. Removed GLM lightning from the menu (Lightning Workspace owns it).
5. Removed the duplicated radar-display toggles from Settings → Severe, replaced
   with deep links into the owning sections.
6. Un-gated MesoAI, the Toolbox and the HSI rail from the workspace profile so
   their drawer buttons cannot silently do nothing.
7. Removed the force-close that killed MesoAI whenever another panel opened.