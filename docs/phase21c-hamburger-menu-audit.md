# Phase 21C — Hamburger Menu Audit

Part 2. Every entry classified KEEP / MERGE / MOVE / REMOVE, then implemented.

## 1. Before

5 groups, 17 items, plus **11 controls and 1 link rendered outside the grouped
nav** (basemap picker, MesoAI, HSI rail, HSI dashboard, Radar Workspace, Lightning
Workspace, Toolbox, Broadcast, Tropical shortcut, Forecaster Workspace, About) —
i.e. the drawer was mostly ungrouped extras.

| Entry | Verdict | Reason |
|---|---|---|
| View status (`Weather`) | **REMOVE** | 8-line stub, no fetch, no unique data; every value already in the header, pane badges or Radar Workspace |
| Model data (`Models`) | **KEEP** | owns model/field/run selection |
| Satellite data | **KEEP** | owns bird/product selection |
| Tropical cyclones (`Tropics`) | **KEEP** | owns NHC/JTWC products |
| SPC discussions | **KEEP** | MD panel |
| Area Forecast Discussion | **KEEP** | AFD panel |
| Alerts | **KEEP** | alert rail |
| Spotter network | **KEEP** | spotters |
| Storm reports | **KEEP** | LSRs |
| Surface observations | **KEEP** | owns the 6 network toggles |
| METAR observations | **MERGE** → "METAR / ASOS stations" | shares one render block, one feed family, one segmented toggle |
| ASOS stations | **MERGE** (same entry) | ASOS is a subset view, not an independent feed (`lib/surface/types.ts:145-153`) |
| GLM lightning | **MOVE** (removed from menu) | the Lightning Workspace owns GLM and is a first-class drawer button |
| XSEC cross-section | **KEEP**, moved into "Tools & settings" | it is a tool |
| Settings | **KEEP** | preferences |
| "Advanced / Tools / Analysis" group | **REMOVE as a name** | one tool in a group named "Advanced" is noise |
| "Data & settings" group | **MOVE** → "Tools & settings" | Settings + XSEC are both operator setup |
| "Workspaces" group name | **MOVE** → "Weather" | the entries are weather surfaces; the drawer already has a Tools section |
| (new) Radar | **KEEP (added)** | the single most-used surface had no menu entry point — only the top tab |
| (new) Outlooks & SPC | **KEEP (added)** | outlooks were reachable only from the top tabs |

## 2. After — live measurement (headless, 1600×1000)

```
groups: Weather · Observations · Alerts & reports · Tools & settings
items:  Radar, Lightning, Satellite data, Model data, Tropical cyclones,
        Outlooks & SPC, SPC discussions, Area Forecast Discussion,
        Surface observations, METAR / ASOS stations,
        Alerts, Spotter network, Storm reports,
        XSEC cross-section, Settings
```

17 items → 15, and the group count 5 → 4. The drawer buttons below the groups
(MesoAI, HSI, HSI dashboard, Radar Workspace, Lightning Workspace, Toolbox,
Broadcast, Tropical shortcut, Forecaster Workspace, About, basemap) are unchanged
in count but no longer silently dead (see the ownership report §3.6).

## 3. Success criterion check

"Where do I go for radar?" → **Weather → Radar** (and the top tab).
"Where do I go for observations?" → **Observations** (two entries: one workflow,
one station list).
"Where do I go for forecasting?" → **Weather → Model data / Outlooks & SPC**,
soundings from the map's sounding tool.

All three are answerable from one glance at the drawer; the success criterion in
the phase brief is met.