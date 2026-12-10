# Phase 21C — Dead Feature Report

Part 10. Features presented to users that do nothing, show no output, rely on
unavailable data, or never render.

## 1. Dead features (user-visible)

| # | Feature | Evidence | Verdict | Action |
|---|---|---|---|---|
| 1 | **View status panel** | `app/page.tsx:3347` — 4 lines derived from UI state already in the header; no fetch, no unique data | **DEAD** (no output that isn't elsewhere) | **REMOVED** |
| 2 | **MesoAI / Toolbox / HSI drawer buttons** | mounts gated on `workspacePanels[overlayMode].*`, false for radar/satellite/broadcast → the button flipped its label and nothing rendered | **DEAD in 3 of 4 modes** | **FIXED** — gates removed; verified live |
| 3 | **MesoAI self-close** | `useEffect` force-closed MesoAI when any panel or the alert rail opened, discarding the analysis | **DEAD behaviour** | **FIXED** — verified live |
| 4 | **Data Sources panel** | `openPanel === 'DataSources'` block existed, but no code path ever sets that panel id; its content lives on `/about` (asserted by `scripts/test-about-credits.mjs`) | **ORPHANED** | **REMOVED** |
| 5 | **METAR/ASOS "Show stations on map"** | wrote `surfaceLayers.metar` while showing the ASOS/aviation layer | **DEAD control for its own view** | **FIXED** |
| 6 | **Aviation station count** | ASOS and AWOS both wrote `counts.aviation`; the second overwrote the first | **WRONG OUTPUT** | **FIXED** |
| 7 | **Sounding canvases with no data** | cleared to a dark rectangle with no caption (`:113`, `:179`) while the index chips said DATA UNAVAILABLE | **BLANK OUTPUT** | **FIXED** — explicit NO SOUNDING PROFILE / NO WIND PROFILE captions |
| 8 | **Forecast sounding** | requires `WEATHERPOWER_API_KEY`; returns an honest 503 | **UNAVAILABLE data, honest** | kept; plan in the Forecaster Workspace report |
| 9 | **Duplicate radar-display toggles in Settings → Severe** | 7 switches mirroring Radar Workspace state | **DUPLICATE, not dead** | **REMOVED** — replaced by deep links |

## 2. Orphaned code (never rendered — not user-visible, but still misleading)

`components/Sidebar.tsx`, `FloatingProductPanel.tsx`, `SynchronizedQuadView.tsx`,
`MainMenuDrawer.tsx`, `WarningDetailsPopup.tsx`, `SettingsWorkspace.tsx`,
`ThreatMatrixPanel.tsx`, `SpotterNetworkPanel.tsx`, `WeatherAssistant.tsx`,
`PlacefileManagerModal.tsx`, `PalColorTableModal.tsx`, `CustomPaletteModal.tsx`,
`HyperlocalDashboardModal.tsx`, `SpotterReportModal.tsx`,
`workstation/LayerManagerPanel.tsx`, `workstation/RightDock.tsx` — 16 components
with zero importers. Two of them are cited by capability entries as evidence for
shipped capabilities (`lib/capabilities/feature-capabilities.ts:26`,
`platform-capabilities.ts:67` for `SynchronizedQuadView`), which is a
documentation defect.

**Recommendation (deferred):** delete them in a dedicated cleanup phase, after
the two capability citations are repointed at the live `renderPane` path. Deleting
them now would break the legacy-string guards in
`scripts/test-radar-render-config.mjs:62` for no functional gain.

## 3. Deliberately not classified as dead

- GLM lightning layers: DATA UNAVAILABLE in this deployment because the
  interpreter is not configured — honest, and the Lightning Workspace says so.
- Legacy IEM tilts struck through in the card: honest upstream limitation with a
  reason and (Phase 21A) an upgrade path.
- Forecast soundings: honest key requirement.
- `mlcape/mucape/scp/pwat` indices: hard-coded `null` rather than invented.