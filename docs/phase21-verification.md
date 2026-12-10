# Phase 21 — Verification

## 1. Commands

| Command | Result |
|---|---|
| `npm run typecheck` (`npx tsc --noEmit`) | **clean**, 0 errors |
| `npm run test:verify` | **pass**, 47 suites (46 previous + `test-phase21-workstation.mjs`) |
| `npm run build` | **pass** (`BUILD=0`), static + dynamic routes prerendered |
| Production server | `HTTP 200` on `http://localhost:3000/` |

## 2. New verification suite

`scripts/test-phase21-workstation.mjs` — 24 checks, registered at the end of the
`test:verify` chain in `package.json`. Coverage:

| Area | Checks |
|---|---|
| Radar Workspace sections, reuse of the verified card, overlay honesty notes, Level II vs legacy palettes, wired tile fade | 5 |
| Workflow-shaped settings, alias remapping, no product pickers duplicated into Settings | 3 |
| One pane-mode source, six modes, generated A–D panes, Lightning data pane, per-pane independence, pane-mode gating from the pane list, per-pane outlook | 6 |
| Lightning workspace sections, all 8 metrics, immediate visibility, honest extent disclaimer, identical 0.1° binning, mount wiring | 4 |
| Visual polish: no arbitrary z-index, 10px minimum type, no looping animation, one chrome recipe, viewport-clamped widths, embedded-card neutralisation, structural pane separation | 6 |
| Suite registration | 1 |

## 3. Existing suites updated (because Phase 21 changed the code they pin)

| Suite | Change | Why it is still a strict check |
|---|---|---|
| `scripts/test-radar-render-config.mjs` | the render-config call assertion now includes `radarFade: radarFadeRef.current`, and a new assertion requires `'raster-fade-duration': renderConfig.rasterFadeDuration` at the call site | stronger than before: the fade preference must reach the paint property, not just exist |
| `scripts/test-phase18c-radar-restoration.mjs` | the `paneProps` block assertion now includes `radarFade` | still requires smoothing, clutter floor and colour table to be passed |
| `scripts/test-phase18e-advanced-radar-tools.mjs` | per-pane assertions now target the generated `paneId` write path (`updateExpertPane(paneId, …)`) and `paneState.*` reads | stronger than before: it covers pane D by construction instead of only the two hand-written panes |
| `scripts/test-phase4e-quality.mjs` | the "one owner for pane layout" pointer text now reads `Expert 2/3/4 panes, Quad` | the single-owner rule itself is unchanged and still asserted |

## 4. Live checks (headless Chrome 158, CDP, 1600×1000)

App served by `npm run start` on port 3000, preferences seeded through
`mesovortex_preferences_v1`.

**Radar Workspace**

```
sections:      site, overlays, display, color-tables, products, scope
siteId:        LZK
overlayLabels: Warnings, Watches, SPC MDs, Lightning, Range Rings, Counties, Spotters
palette swatches: 50     Import .pal: present     Export .pal: present
cardPosition:  static    (was absolute before the fix; section tops strictly increasing)
```

**Lightning Workspace**

```
status:    unavailable   (GLM interpreter not configured in this deployment)
sections:  flash-locations, flash-density, extent-density, metrics
metrics:   all 8 GlmDerivedMetrics fields listed
disclaimer:"not official GOES Flash Extent Density" present
```

**Expert mode, 4 panes**

```
paneCount: 4
panes:     A, B, C, D
badges:    A Radar · B Radar · C Satellite · D Lightning
modes(A):  Radar Satellite Composite Models Lightning Outlooks
```

**Settings**

```
pills:    Severe Weather · Flooding · Winter · Tropical · Display & Map · Alerts · Workspaces & Tools
current:  Severe Weather
anchors:  severe, flooding, winter, tropical, display, alerts, workspaces
```

Headless software-GL cannot render two simultaneous maps, so the pane count is
verified structurally (one `renderPane` → one `RadarMap`) and by DOM badges
rather than by inspecting four live canvases.

## 5. Screenshots

`docs/phase21-screenshots/`

| File | Contents |
|---|---|
| `phase21-01-radar-workspace.png` | Radar Workspace open: Site, Overlays, Display, Color Tables, Products |
| `phase21-02-radar-workspace-products.png` | Products · Tilts · Playback section (embedded card) |
| `phase21-03-radar-workspace-overlays.png` | Overlay toggles |
| `phase21-04-color-tables.png` | palette swatches, honesty labels, import/export |
| `phase21-05-lightning-workspace.png` | Lightning Workspace: status, flash locations |
| `phase21-06-lightning-flash-density.png` | density grid |
| `phase21-07-lightning-extent-density.png` | extent density + disclaimer |
| `phase21-08-lightning-metrics.png` | metrics grid |
| `phase21-09-expert-four-panes.png` | panes A–D (Radar, Radar, Satellite, Lightning) with the 2×/3×/4× picker |
| `phase21-10-expert-lightning-pane.png` | Lightning pane beside radar panes, no global panel opened |
| `phase21-11..16-settings-*.png` | the six workflow settings sections |

## 6. Not verified here (known and stated)

- GLM numbers: no `netCDF4`-capable interpreter in this deployment, so the live
  panel reports `DATA UNAVAILABLE` (which is the case it must handle). The
  engine itself is verified by `scripts/test-phase18e-advanced-radar-tools.mjs`
  (synthetic flashes → `occupiedCells01Deg`), and Phase 18E provisioned
  `/tmp/opencode/glm-venv` for end-to-end runs.
- Four simultaneous maps: structural + DOM verification only (software-GL limit).
- Satellite frame playback on the map: still an archive inventory, unchanged.