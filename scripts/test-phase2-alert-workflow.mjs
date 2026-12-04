#!/usr/bin/env node
/** Phase 2 alert workflow: active alerts first, monitoring configuration in Alert Settings. */
import assert from 'node:assert/strict';
import fs from 'node:fs';

const page = fs.readFileSync('app/page.tsx', 'utf8');
const alertsPanel = fs.readFileSync('components/WeatherWiseAlertsPanel.tsx', 'utf8');
const alertSettings = fs.readFileSync('components/AlertSettingsPanel.tsx', 'utf8');
const monitor = fs.readFileSync('components/alerts/AlertLocationMonitor.tsx', 'utf8');
const detail = fs.readFileSync('components/AlertDetailsPanel.tsx', 'utf8');

// 1. ALERTS opens the primary alert panel on the right; menu never opens a second alert drawer.
assert.match(page, /id === 'Alerts'\) \{\s*setAlertsOpen\(true\);\s*setOpenPanel\(null\);/, 'ALERTS opens the primary alert panel');
assert.match(page, /aria-current=\{openPanel === id \|\| \(id === 'Alerts' \&\& alertsOpen\) \? 'page' : undefined\}/, 'menu marks ALERTS open state');
assert.match(alertsPanel, /data-alerts-side="right"/, 'primary alert panel is anchored to the right side');
assert.match(alertsPanel, /fixed right-3 \$\{PANEL_Z\.rail\}/, 'primary alert panel is viewport-anchored to the right rail layer');
assert.match(alertsPanel, /top: `\$\{anchorTop\}rem`/, 'alert rail top follows the ALERTS control under wrapped headers');
assert.match(page, /ref=\{alertsAnchorRef\}/, 'ALERTS control anchor is measured');
assert.doesNotMatch(page, /<AlertLocationMonitor/, 'monitoring configuration is not rendered inside the alert display');

// 2. Active weather is the first content; grouped warnings / watches / advisories.
assert.match(alertsPanel, /Active Alerts/, 'panel header is active alerts');
assert.match(alertsPanel, /function groupedAlerts/, 'alerts are grouped');
for (const group of ['Warnings', 'Watches', 'Advisories']) {
  assert.ok(alertsPanel.includes(`label: '${group}'`), `group required: ${group}`);
}
assert.match(alertsPanel, /data-alert-feed="true"/, 'alert list remains the focus of the panel');
assert.match(alertsPanel, /data-alert-row="true"[\s\S]*?data-alert-event={alert\.event}[\s\S]*?data-alert-severity={alert\.severity}[\s\S]*?data-alert-time={alert\.sent \|\| 'DATA UNAVAILABLE'}[\s\S]*?data-alert-source={sourceLabel\(alert\)}/, 'compact rows expose event, severity, time, and source');

// Monitoring configuration has a single owner: Settings -> Alert Settings -> Monitoring.
assert.match(alertSettings, /data-alert-monitoring="true"/, 'Alert Settings exposes a Monitoring section');
assert.match(alertSettings, /AlertLocationMonitor/, 'Alert Settings owns monitoring controls');
assert.match(alertSettings, /text-sky-400">Monitoring</, 'Monitoring label exists');
for (const label of ['Current Location Monitoring', 'Custom Polygon Monitoring', 'Geolocation Permissions']) {
  assert.ok(monitor.includes(label), `monitoring setting required: ${label}`);
}
assert.match(alertSettings, /alerts=\{alerts\} customPolygons=\{customPolygons\}/, 'Alert Settings receives monitoring alert/polygon context');
assert.doesNotMatch(alertsPanel, /audioEnabled|Use current location|Geolocation Permissions/, 'primary alert display contains no monitoring/audio configuration');

// Detail workflow and honest unavailable behavior remain intact.
for (const field of ['Event type', 'WFO', 'VTEC', 'Impacts', 'Instructions', 'Full NWS warning text', 'Places affected']) {
  assert.ok(detail.includes(field), `detail view must include ${field}`);
}
assert.match(detail, /DATA UNAVAILABLE/, 'honest unavailable text remains in detail content');

console.log('PASS: Phase 2 alert workflow cleanup');