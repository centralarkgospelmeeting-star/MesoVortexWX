# Phase 21 — Control Surface Audit

Part 5. Every visible control, what it is for, and its verdict. "Visible" means
an operator can reach it without editing code; orphaned components that nothing
imports are listed separately in §4 because they are not visible but are still
misleading.

## 1. Top toolbar (mode bar)

| Control | Purpose | Verdict |
|---|---|---|
| Reflectivity scale strip | colour reference for the active product | **KEEP** |
| Hamburger (Menu & Layer Selector) | opens the drawer | **KEEP** |
| Basemap pill (`Custom basemap`) | switches the base map | **KEEP** |
| Product/workspace picker (`MesoVortexWX ▾`) | product + composite options | **KEEP** |
| Search | cities, ZIP, airports, radar sites, lat/lon, counties, states | **KEEP** |
| `Radar / Composite / Satellite / Outlooks / Models` | single-view workspace tabs | **KEEP** — they clear `expertMode`/`quadMode` on click, so they cannot leave a pane layout half-switched |
| `Expert` | enters the paned layout | **KEEP** |
| `2× / 3× / 4×` | pane count for the paned layout | **MERGE (replaces "Triple")** — the old boolean "Triple" could not express four panes; the count picker is the same control generalised |
| `Quad` | four synchronized panes | **KEEP** |
| `N alerts ▸` | alert rail | **KEEP** |
| Expert status line (`Expert Mode · Radar + Satellite · synced pan/zoom`) | current workflow indicator | **KEEP — rewritten** to list every visible pane (`A:Radar + B:Radar + C:Satellite + D:Lightning`) instead of only panes A and B |

## 2. Menu drawer

| Control | Purpose | Verdict |
|---|---|---|
| View status (Weather) | current conditions panel | **KEEP** |
| Model data (Models) | model panel | **KEEP** |
| Satellite data | satellite panel | **KEEP** |
| Tropical cyclones (Tropics) | tropical panel | **KEEP** |
| SPC discussions | MD panel | **KEEP** |
| Area Forecast Discussion | AFD panel | **KEEP** |
| Alerts / Spotter network / Storm reports | alert & report panels | **KEEP** |
| Surface / METAR / ASOS observations | observation panels | **KEEP** |
| GLM lightning | legacy lightning panel | **MOVE** → superseded by the Lightning Workspace. Kept for one release rather than removed, because it is the only place that shows the per-feed lightning *source* breakdown. |
| XSEC cross-section | cross-section tool | **KEEP** |
| Settings | opens the panel | **KEEP** |
| Basemap group (Dark / Light / …) | base map choice | **KEEP** |
| MesoAI Analysis | AI panel | **KEEP** |
| Hazard Severity Index (HSI) / HSI dashboard | HSI rail / dashboard | **KEEP** (Phase 20 surfaces, untouched) |
| Forecaster Toolbox | map tools | **KEEP** |
| Enter/Exit Broadcast Mode | broadcast chrome | **KEEP** |
| Open Tropical Mode | satellites + cyclones + Tropics panel | **KEEP** |
| Forecaster Workspace | paired expert layout | **KEEP** |
| **Radar Workspace** (new) | the unified radar surface | **NEW** |
| **Lightning Workspace** (new) | dedicated GLM surface | **NEW** |
| Credits & About | provenance | **KEEP** |

## 3. Radar controls

| Control | Where it was | Verdict |
|---|---|---|
| Product / tilt / palette / max-ref / FastScan / storm tracks / range rings / opacity / smoothing / clutter / inspection / play | radar control card | **KEEP, reused** inside the Radar Workspace so one behaviour has one implementation |
| Site readouts (radar id, name) | radar card (id only) | **MOVE** → Radar Workspace Site section, which shows both id and name |
| Tower pills (⌖) | card rail + Settings | **MERGE** → Radar Workspace, Settings link |
| Auto radar | Settings only | **MERGE** → Radar Workspace + Settings (one state, two honest entry points) |
| Lightning toggle | Settings + lightning panel + card | **MOVE** → Lightning Workspace + Settings |
| Lightning numbers | nowhere (chip only) | **NEW** → Lightning Workspace |
| `.pal` import | Settings only | **KEEP both** — Settings and the Radar Workspace write the same `importedPal` state |
| Tile fade | unwired preference | **KEEP + WIRED** — Radar Workspace Display + Settings → Display & Map |
| `siteName` prop | passed, never rendered | **REMOVE (pending)** — dead prop on the card; left in place this phase only because the card is pinned by six test suites. Filed, not silently deleted. |
| `showRadarSites` state | 3 write sites, 0 readers | **REMOVE** (done) |
| SPC Outlooks / ERO as radar overlays | — | **REMOVE (never added)** — the Radar Workspace explains in one sentence why they are products, not toggles |
| Radar product pickers in Settings | — | **REMOVE (never added)** — Settings links to the Radar Workspace |
| Step forward / step backward | **do not exist** for the radar timeline | **NOT BUILT** — the satellite history panel has them; the radar frames API is authoritative about loop availability, and adding steps against a timeline whose frame count is not stable would be a control that sometimes does nothing. Recorded, not faked. |
| Loop toggle | only a duplicate play glyph on the card | **NOT BUILT** — same reason; `loopPauseMs` remains preference-only rather than gaining a knob that cannot be honoured by every feed. |

## 4. Not visible, but misleading

These components exist, are imported by nothing, and in two cases are cited as
capability *evidence*, which makes them worse than dead:

| Component | Status |
|---|---|
| `components/PalColorTableModal.tsx` | orphaned; the live `.pal` path is `lib/pal.ts` |
| `components/CustomPaletteModal.tsx` | orphaned |
| `components/FloatingProductPanel.tsx` | orphaned |
| `components/LayerManagerPanel.tsx` | orphaned |
| `components/Sidebar.tsx` | orphaned |
| `components/MainNavbar.tsx` | orphaned |
| `components/MainMenuDrawer.tsx` | orphaned |
| `components/SynchronizedQuadView.tsx` | orphaned **and cited by `lib/capabilities/feature-capabilities.ts:26` / `platform-capabilities.ts:67`** |
| `components/SettingsWorkspace.tsx` | orphaned; its "Default Home Radar Station" writes `mesovortex_user_settings`, a different key from the live `mesovortex_preferences_v1` |

**Verdict: REMOVE from capability citations.** The two capability entries that
cite `SynchronizedQuadView` describe the live quad layout, which is the
`renderPane` path in `app/page.tsx`; pointing at an unmounted component as
evidence for a shipped capability is a documentation defect. The files
themselves are left in place this phase (deleting components that test scripts
read for legacy-string guards would turn a documentation fix into a test
breakage) and are listed here so the next phase can remove them with the
evidence corrected first.

## 5. Duplication remaining after this phase

| Control | Surfaces | Why it is kept |
|---|---|---|
| Range rings | Radar Workspace, Settings → Severe/Flooding, radar card | three workflows reach it; one state owner |
| Tower pills | Radar Workspace, Settings, card rail | same |
| Lightning | Lightning Workspace, Settings, legacy panel | the legacy panel is being retired |
| Color table | Radar Workspace, Settings → Display | product-adjacent vs workspace preference |

The rule applied: **one state, many entry points; never two states for one
decision.**