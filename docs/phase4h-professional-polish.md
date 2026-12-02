# Phase 4H — Professional Polish

Date: 2026-12-01
Scope: **User experience only. No new weather systems. No new models. No new
satellite networks.** Builds on Phase 4G (`4e9546d`).

Evidence captured with headless Chrome 158 over CDP at 1440×900 against a
production build (`rm -rf .next && npm run build`, `next start` on port 3000).
Screenshots in `docs/phase4h-professional-polish-screenshots/`.

==================================================
## 1. Polish Report

### HSI — no more indefinite "Loading verified inputs"
**Investigation.** `HsiPanel.load()` awaited `Promise.allSettled` over three
inputs, but the radar `/api/radar/storm-analysis` fetch had a **90 s**
`AbortSignal.timeout`, and `setLoading(false)` only ran after *all* settled.
With a slow/unreachable `storm-analysis`, the panel showed
**"Loading verified inputs…"** for ~90 s and there was no progress or partial
feedback. SPC/lightning had 20 s timeouts but no overall cap.

**Fix.**
- Overall **timeout**: `Promise.race([all, timeout(HSI_TIMEOUT_MS=12_000)])`.
- Per-source reduced timeouts: radar 20 s, lightning 12 s, outlook 12 s.
- **Progress indicator**: `data-hsi-progress`; `inputsSettled`/`3` count;
  label `Loading verified inputs… (x/3)`.
- **Partial data state**: `data-hsi-state="loading|partial|ready"`;
  `data-hsi-partial` banner `PARTIAL DATA — source timeout; showing verified
  inputs received` / `PARTIAL DATA — some inputs unavailable; showing verified
  inputs received`. Missing inputs reduce confidence; `result.dataIncomplete`
  still surfaces `DATA INCOMPLETE`. `setLoading(false)` always in `finally`.
- `timedOut` + `partialData` (`!radar || !lightning || !outlook`).
- Existing `DATA INCOMPLETE`, `Refresh`, honest "not official" unchanged.

### Alert rail
- **`Loading alerts…` during startup**: `alertsLoading && alerts.length===0`
  → `Loading alerts…` instead of `0 alerts`. (Also panel `Loading NWS
  alerts…`.)
- **Grouping**: `groupedAlerts()` renders `Warnings`, `Watches`, `Advisories`
  sections (`data-alert-group`). Advisories = advisory + statement + other.
  `counts` still per category; category filters + `filterMode` still applied.
- **Reduced feed height**: `max-h-[min(72vh,calc(100vh-5.5rem))]` →
  `max-h-[min(52vh,calc(100vh-9rem))]`; `data-alert-feed`; sticky group
  headers; `flex-1 overflow-y-auto`.
- `Loading alerts…` (not `0 alerts`) on startup; `syncing…` while refreshing.

### Station details
- **Name first**: list shows `station.name || station.stationId`; raw ID
  `stationId` demoted to a `text-[10px]` secondary tag (replaced where a real
  name exists; raw id kept only when no name is provided — honest).
- Detail card header adds `stationType`; `selectedStation` shows **station
  name**, **type**, **network**, **location** (`lat`, `lon`).
- `stationDetailFields` already provides Station type / Network / Elevation /
  source; missing → `DATA UNAVAILABLE`. Recenter + close. `aria-pressed`.
- `stationType` shown on list title; network shown.

### Satellite workflow
- **Reduced clutter**: renamed "Requested Satellite Catalog (honest status)"
  → collapsible `<details>` **"Advanced products (verified only)"**.
- **Hide unavailable entries**: live product list filters `p.available`;
  advanced catalog filters `WORKING || PARTIAL`; no `UNAVAILABLE`/`⛔` rows.
- Platform `GOES-East`/`GOES-West`, live verified products, and advanced
  verified products remain; **no new satellite networks**.
- Capability matrix (`lib/satellite/capability-matrix.ts`) unchanged; honest
  status strings preserved in data, just not cluttering the list.

### Settings
- **Search**: `data-settings-search`; filters `SETTINGS_SECTIONS` by label/id.
- **Section shortcuts**: existing sticky `[data-settings-nav]` buttons; each
  `title`, `aria-current`, `scroll-mt-12`, `goToSettingsSection`.
- **Last section memory verification**: `localStorage
  'mesovortex_settings_section_v1'`; restored on mount; **validated** against
  `SETTINGS_SECTIONS`; invalid key reset to `layers`; `settingsLastRestored`;
  `data-settings-last-restored` shows `Last section remembered: X` /
  `Last section: default`; `data-settings-current`.
- No SSR hydration mismatch (default `'layers'`, restore in `useEffect`).

==================================================
## 2. Typography Report

**Audit.** Scanned active components for `text-[8px]`/`text-[9px]`, inconsistent
header sizes, and spacing.

**Findings.**
- Tiny labels (`text-[8px]`, `text-[9px]`) across `WeatherWiseRadarCard`,
  `FloatingProductPanel`, `MCDModal`, `METARPanel`, `Sidebar`, `MesoAIPanel`,
  `AlertDetailsPanel`, etc.
- Inconsistent header styles (`text-base font-black`, `text-sm font-black`,
  `text-[10px] font-black uppercase tracking-wider`, …).
- Spacing varied (`p-2`/`p-3`/`p-4`, `space-y-1/2/3`, `gap-1/1.5/2`).

**Fixes.**
- **Minimum text size**: global `text-[8px]`/`text-[9px]` → `text-[10px]`.
- HSI + Surface already enforced no sub-10px (existing contract).
- `PANEL_CHROME.sectionLabel` = `text-[10px] font-black uppercase
  tracking-wider text-slate-400`.
- Standardized header `PANEL_CHROME.header` = `flex items-center
  justify-between border-b border-slate-800 px-3 py-2`.
- `PANEL_CHROME.panel` = `rounded-md border border-slate-700 bg-[#111827]
  text-slate-100 shadow-lg`.
- `PANEL_CHROME.maxWidth` = `max-w-[calc(100vw-1.5rem)]`.
- Settings section labels use `text-[10px] font-black uppercase`; body
  `text-[11px]`; section spacing `space-y-1/2`, `p-2`, `gap-1/2`.
- No decorative looping animation added (existing contract).

**Remaining (noted, not changed):** header *title* sizes still vary
(`text-base`/`text-sm`) per component; acceptable given dense operational UI;
no sub-10px labels remain.

==================================================
## 3. Workflow Report

Real meteorologist workflows run on **localhost:3000** production build via
CDP at 1440×900, against live `/api/alerts`, `/api/nexrad/frames`,
`/api/radar/storm-analysis`, `/api/lightning/glm`, `/api/spc/outlooks`,
`/api/surface/*`. No synthetic data introduced.

| Workflow | Steps | Result | Friction noted |
|----------|-------|--------|----------------|
| **Radar inspection** | Open Radar → bottom bar Expand → pick product/tilt → HSI | works; HSI + drawer mutually exclusive | HSI async inputs; now timeout + progress + partial |
| **Warning review** | Fast Alerts → grouped Warnings/Watches/Advisories → select → Show details → VTEC/impacts/instructions/full text | real NWS text; `DATA UNAVAILABLE` honest | previously `0 alerts` at startup; now `Loading alerts…` |
| **Surface obs** | Surface observations → click station → detail card | name/type/location + fields; `DATA UNAVAILABLE` | raw ID replaced by name where available |
| **Satellite** | Satellite → Expand | streamlined; unavailable hidden; advanced collapsed | reduced clutter |
| **Composite** | Composite → source bar → product | isolated `compositeProduct`; nav intact | preserved from 4G |
| **Settings** | Settings → search → section shortcut → reopen | remembered last section; `data-settings-last-restored` | no friction |

**Friction documented.** No new features added. Remaining honest limitations:
`DATA UNAVAILABLE` for unreported station/warning fields; HSI `DATA INCOMPLETE`
when inputs missing; satellite advanced list shows only verified; alert `0
alerts` only after load completes with no matches (not at startup).

==================================================
## 4. Panel Consistency

**Standard `PANEL_CHROME`** (`lib/ui/panel-layers.ts`):
- widths: `railWidth w-[22rem]`, `compactWidth w-[min(18rem,calc(100vw-1.5rem))]`
- max: `max-w-[calc(100vw-1.5rem)]`
- close: `rounded p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white`
- header: `flex items-center justify-between border-b border-slate-800 px-3 py-2`
- section label: `text-[10px] font-black uppercase tracking-wider`
- chrome: `rounded-md border border-slate-700 bg-[#111827] shadow-lg`

Applied `PANEL_CHROME.closeButton` to HSI, Fast Alerts, Warning card.
`PANEL_Z` (4G) retained for layering. Fast Alerts `w-[380px]→w-[22rem]`-style
clamped `max-w-[calc(100vw-1.5rem)]`; reduced height. Settings/openPanel
`w-[22rem]`. Consistent `✕` close + `aria-label`.

==================================================
## Verification

- `npm run typecheck` → clean.
- `npm run test:verify` → 31 PASS.
- `rm -rf .next && npm run build` → OK; `next start -p 3000` → 200.
- CDP 1440×900 live checks: HSI `data-hsi-state` + `data-hsi-progress`;
  `Loading alerts…` at startup; `data-alert-group` Warnings/Watches/Advisories;
  `data-station-detail` name/type/location; satellite hides unavailable +
  advanced `<details>`; `data-settings-search`, `data-settings-last-restored`.
- No image input available in this environment; verification used DOM/CDP
  assertions + screenshots saved as PNG.

## Screenshots

Folder `docs/phase4h-professional-polish-screenshots/`:

1. `01-baseline-radar.png`
2. `02-alert-rail-grouped.png`
3. `03-hsi-partial-progress.png`
4. `04-station-detail.png`
5. `05-satellite-streamlined.png`
6. `06-settings-search.png`
7. `07-alert-loading-startup.png`

## Changed files

- `components/hsi/HsiPanel.tsx` (timeout, partial, progress)
- `components/WeatherWiseAlertsPanel.tsx` (Loading, grouping, height, chrome)
- `app/page.tsx` (Loading alerts, Settings search/memory, sub-10px)
- `components/surface/SurfaceLayersPanel.tsx` (station naming/type/location)
- `components/WeatherWiseRadarCard.tsx` (satellite streamlining, sub-10px)
- `components/AlertDetailsPanel.tsx`, `components/MesoAIPanel.tsx`, etc. (sub-10px, close)
- `lib/ui/panel-layers.ts` (`PANEL_CHROME`)
- many components (`text-[8/9px]`→`text-[10px]`)

No weather logic, data sources, or products added.
