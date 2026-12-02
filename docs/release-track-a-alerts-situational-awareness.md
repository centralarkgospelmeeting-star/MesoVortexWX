# Release Track A — Alerts 2.0 & Situational Awareness

Date: 2026-12-01
Scope: **No new weather systems. No new models. No new satellite networks.**
Builds on Phase 4H. Flagship alerts.

Evidence: production build + `next start` on localhost:3000, headless Chrome
158 CDP 1440×900, live `/api/alerts`. Honest `DATA UNAVAILABLE`; no fabricated
data. Screenshots `docs/release-track-a-alerts-situational-awareness-screenshots/`.

==================================================
## 1. Location-based alert monitoring

`lib/alerts/locations.ts` + `components/alerts/AlertLocationMonitor.tsx`
(`data-alert-location-monitor`).

- **Saved locations**: `SavedLocation { id, name, lat, lon }`; persisted
  `localStorage 'mesovortex_saved_locations_v1'`; add/remove; per-location
  alert count; click to open nearest matching alert. `loadSavedLocations` /
  `saveSavedLocations` validate.
- **Current location**: `navigator.geolocation.getCurrentPosition`; honest
  `Current location permission denied or unavailable` / `not requested`;
  `alertsForPoint`. Requires browser permission.
- **Custom polygons**: `CustomPolygon { id, label?, points }`; monitors
  `toolDrawings` kind=`polygon`; `alertsForPolygon`; drawn area on map.
  `pointInGeometry`. No fabricated geometry.
- `alertsForPoint`, `alertsForSavedLocation`, `alertsForPolygon`.

==================================================
## 2. Alert triage workflow

`AlertDetailsPanel` `data-alert-triage`, steps:
**Alert summary → Alert details → Nearest radar → Reports → Impacts**.
`data-triage-step`.

- **Click polygon** (`data-section="alerts"` / `context`) → `onSelectAlert`.
- **Alert summary**: active warnings affecting point; `WarningCard`.
- **Alert details**: full NWS text, impacts, instructions, VTEC, times, area,
  places, population, etc. (Phase 4G pipeline preserved).
- **Nearest radar**: `data-section="radar"`; `nearestRadarSites`; select.
- **Reports**: `data-section="reports"`; LSR/spotter; `onSelectReport`.
- **Impacts**: `data-impacts="true"`; real `IMPACT…`; honest
  `DATA UNAVAILABLE`.

==================================================
## 3. Places affected

`lib/alerts/places.ts` `placesAffected()`. Displays **cities and communities**.
Source order: NWS `alert.places`, then `areaDesc` (semicolon/comma split),
dedup, no invention. `Places affected` row + `areaDesc`. Empty →
`DATA UNAVAILABLE`.

==================================================
## 4. Population impact

`lib/alerts/population.ts` `populationImpact()`. Source-scoped, honest.

- **Population** (`Population in polygon`)
- **Density** (`Population density`, `/km²`)
- **Critical facilities** (`Critical facilities`; schools/hospitals remain
  separate + `DATA UNAVAILABLE`)

No population or facility dataset is wired; counts are **not fabricated**. If
NWS `parameters`/properties explicitly carry `population`, `populationDensity`,
`criticalFacilities`, they are used with provenance; otherwise `DATA
UNAVAILABLE`.

==================================================
## 5. Alert audio redesign

`lib/alerts/audio.ts` + `lib/alerts/settings.ts` + `AlertSettingsPanel`.

- **Professional male dispatcher voice**: `dispatcherVoice` default true;
  `speakAlertText` prefers explicit male English voice (`male|david|daniel|
  alex|aaron|arthur|guy`) then any `male`, then any English; `pitch=0.8`,
  `rate=0.95`, `voiceURI` override; `settings.speech.enabled`; **never
  fabricates a voice**; silent profile produces no audio. Deep, calm,
  commanding. (Existing bundled dispatcher recordings for tornado warning /
  PDS / Tornado Emergency + synthesized siren.)
- **Custom categories**: `CustomAlertCategory { id,label,match,color,sound,
  voice,enabled,notify }`; `customCategories`; event-text `match`;
  `eventColorOverride` custom first; `playAlertAudio` custom sound; per-category
  prefs; add/remove in UI.
- **Per-alert colors**: `categoryPrefs[id].color` + `AlertTypeConfig.color` +
  `applyAlertSettingsToAlert`; per-category `<input type=color>`; fallback map
  colors; `customCategories.color`; `outlineThickness`.
- **Audio test center**: `Audio test center` + `Test alert audio`;
  `TEST_ALERTS`; `playTestAlert`; `onPreviewNotification`; tone + voice test;
  Tornado Emergency test; silent remains silent. Existing `Restore Default
  Alert Sounds`.
- `customSounds` (global + per-warning), per-category `sound`, `voice`.
- Single dispatcher; `alertTypeForEvent`; `isEmergencyEvent`.

==================================================
## 6. Tornado Emergency workflow

- **Detection**: `/tornado emergency/i`; `isEmergencyEvent`; `tornado-emergency`
  type; `activeTornadoEmergency`; `tornadoEmergencyAlert`.
- **Special visualization**: `RadarMap` emergency boundary treatment
  (animated `line-dasharray`, `emergencyEffects`, never flashing perimeter);
  `data-emergency-mode`; `data-tornado-emergency` banner "TORNADO EMERGENCY …
  Seek shelter immediately. Emergency mode active."
- **Special audio**: `playSiren`, enhanced siren, `tornado-emergency.mp3`,
  `playEmergencyReminder`, follow-on siren; `emergencyReminders` interval;
  not continuous; respects `silent` + `isPageVisible`.
- **Emergency mode**: `emergencyEffects`, `emergencyReminders`,
  `reminderIntervalMs`; `data-emergency-mode="tornado-emergency"`; settings
  toggle; honest real-feed only (no test injection into live feed).

==================================================
## Verification

- `npm run typecheck` → clean.
- `npm run test:verify` → 31 PASS.
- `rm -rf .next && npm run build` → OK; `next start` → 200.
- CDP 1440×900 live: `data-alert-location-monitor`, `data-alert-triage`,
  `data-section=alerts/radar/reports`, `data-impacts`, `Places affected`,
  `Population in polygon`, `Population density`, `Critical facilities`,
  `Audio test center`, `data-emergency-mode`. No synthetic data.
- No image input; verified via DOM/CDP + PNG screenshots.

## Screenshots

`docs/release-track-a-alerts-situational-awareness-screenshots/`:
1. `01-alert-location-monitor.png`
2. `02-alert-triage-detail.png`

## Changed files

- `lib/alerts/locations.ts`, `lib/alerts/places.ts`, `lib/alerts/population.ts` (new)
- `components/alerts/AlertLocationMonitor.tsx` (new)
- `lib/alerts/settings.ts`, `lib/alerts/audio.ts`, `components/AlertSettingsPanel.tsx`
- `components/AlertDetailsPanel.tsx`, `app/page.tsx`
- no new weather systems/models/satellites

Commit: `Release Track A: alerts and situational awareness`
