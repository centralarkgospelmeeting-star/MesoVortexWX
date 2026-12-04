# Phase 2 Alert Workflow Cleanup Report

## Scope

Fix the alert workflow so active weather is the primary alert display, and move monitoring configuration out of that display into Alert Settings. No new alert data sources, no synthetic alerts, and no changes to `DATA UNAVAILABLE` honesty were introduced.

## Changes

### Primary alert display

- `components/WeatherWiseAlertsPanel.tsx` is now a compact active-alert rail.
  - Opens as a right-side rail using the shared `PANEL_Z.rail` layer.
  - Anchored with `fixed right-3` so it cannot be pulled to the wrong side when the header wraps on small viewports.
  - Top edge follows the measured ALERTS control under wrapped headers (`anchorTop`).
  - Header begins with `Active Alerts` and count.
  - Alerts are grouped as `Warnings`, `Watches`, `Advisories`.
  - Compact rows show Event, Severity, Time, and Source.
  - Audio configuration, filter configuration, saved locations, geolocation controls, and monitoring configuration were removed from the primary alert display.
  - Honest unavailable fields remain `DATA UNAVAILABLE`.

### Alert entry points

- Hamburger `ALERTS` now opens the primary alert panel (`alertsOpen`) and clears `openPanel`, instead of opening a separate alert-control drawer.
- The duplicate `openPanel === 'Alerts'` control block was removed from `app/page.tsx`.
- Menu `ALERTS` reflects the active state with `aria-current` and the `open` marker.

### Monitoring ownership

- Monitoring moved to `Settings → Alert Settings → Monitoring`.
  - `components/AlertSettingsPanel.tsx` now renders `components/alerts/AlertLocationMonitor.tsx` under `Monitoring`.
  - `AlertSettingsPanel` receives `alerts` and `customPolygons` context.
  - Alert Settings exposes `Current Location Monitoring`, `Saved Locations`, `Custom Polygon Monitoring`, and `Geolocation Permissions` in one place.
  - `components/alerts/AlertLocationMonitor.tsx` is now explicitly labeled configuration only.

### Warning detail workflow

- Alert detail workflow is unchanged.
- Clicking an alert still opens `AlertDetailsPanel` with Event, WFO, VTEC, Impacts, Instructions, Full NWS Text, and Places Affected.
- Unsupported detail values continue to render `DATA UNAVAILABLE`.

## Screenshots

Before:

- `docs/phase2-alert-screenshots/phase2-before-alert-panel.jpeg`

After:

- `docs/phase2-alert-screenshots/phase2-after-alert-panel.jpeg`
- `docs/phase2-alert-screenshots/phase2-after-alert-monitoring.jpeg`

## Localhost Verification

Environment: localhost:3001 during development, narrow desktop viewport `506 × 579`.

1. **Alerts open on the right**
   - Primary alert panel rect: `x = 142`, `right = 494`, `width = 352`.
   - `data-alerts-side="right"` present.
   - Hamburger `ALERTS` and header `ALERTS` both open the same right-side panel.
   - No `[data-alert-location-monitor]` element is inside `[data-alerts-panel]`.

2. **Monitoring settings moved to Alert Settings**
   - Alert Settings modal opens with `data-alert-monitoring="true"`.
   - Present: `Monitoring`, `Current Location Monitoring`, `Saved locations`, `Custom Polygon Monitoring`, `Geolocation Permissions`.
   - Opening Alert Settings closes the primary alert panel, so monitoring and viewing are not mixed.

3. **Alert list remains primary focus**
   - Panel header is `Active Alerts`.
   - Groups observed: warnings, watches, advisories.
   - First row exposes `Tornado Warning`, severity `EXTREME`, issued time, and NWS source.

4. **Existing warning details still function**
   - Clicked first warning row.
   - Detail content contains `Event type`, `WFO`, `VTEC`, `Issue time`, `Expiration time`, `Remaining time`, `Places affected`, `Impacts`, `Instructions`, and `Full NWS warning text`.
   - Honest behavior preserved: missing population/facility/storm-motion values render `DATA UNAVAILABLE`.

5. **No regression in Tornado Emergency workflow**
   - `data-emergency-mode` was observed as `none` because no Tornado Emergency alert was active during verification.
   - Automated alert contracts still pass, including emergency effects, emergency reminders, Tornado Emergency test audio, and warning detail content.

## Automated Verification

- `npm run typecheck`: PASS
- `npm run test:verify`: PASS
- `npm run build`: PASS

New regression contract:

- `scripts/test-phase2-alert-workflow.mjs`
- Added to `package.json` `test:verify`.