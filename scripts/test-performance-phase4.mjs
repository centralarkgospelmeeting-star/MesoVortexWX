#!/usr/bin/env node
/**
 * Phase 4 Performance contracts.
 *
 * These are static guards for optimization-only work. They assert that the
 * expensive polling/rendering paths stay bounded and that no new feature
 * surface was introduced by this phase.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (path) => fs.readFileSync(path, 'utf8');

const page = read('app/page.tsx');
const radar = read('components/RadarMap.tsx');
const alertsHook = read('lib/alerts/use-fast-alerts.ts');
const spotterPanel = read('components/SpotterNetworkPanel.tsx');
const lightning = read('lib/useLightning.ts');
const visibility = read('lib/perf/visibility.ts');
const sharedFetch = read('lib/perf/shared-fetch.ts');

// A single visibility contract is used by every background poller.
assert.match(visibility, /export function isPageVisible/, 'shared visibility helper');
for (const [name, source] of [
  ['page', page],
  ['alerts hook', alertsHook],
  ['radar map', radar],
  ['spotter panel', spotterPanel],
  ['lightning', lightning],
]) {
  assert.match(source, /isPageVisible/, `${name} must skip background work`);
}

// Alert feed: no background polling, no request stacking, refresh on return.
assert.match(alertsHook, /if \(!isPageVisible\(\) \|\| inFlight\) return;/, 'alerts pause hidden and avoid stacking');
assert.match(alertsHook, /addEventListener\('visibilitychange', onVisibilityChange\)/, 'alerts refresh when tab returns');

// Surface observations are bbox-scoped; do not refetch all networks on every
// moveend. Only a zoom-scaled coverage change, config change, or poll is due.
assert.match(page, /lastSurfaceFetchRef/, 'surface viewport fetch gate');
assert.match(page, /const movedEnough = !previous/, 'surface movement threshold');
assert.match(page, /Math\.pow\(2, 7 - mapCenter\.zoom\)/, 'zoom-scaled observation bucket');
assert.match(page, /pollDue = !previous \|\| Date\.now\(\) - previous\.at >= 180_000/, 'surface poll due');

// Settings persistence is debounced; full settings (including data URLs) are
// no longer serialized synchronously on every color input.
assert.match(page, /window\.setTimeout\(\(\) => saveAlertSettings\(alertSettings\), 300\)/, 'debounced settings persistence');
assert.match(page, /alertSettingsRef/, 'latest settings flush');

// Global feeds shared across panes: one request and one parse, not one per map.
assert.match(sharedFetch, /export function fetchSharedJson/, 'shared JSON fetch');
assert.match(radar, /fetchSharedJson\('\/api\/tropical\/cyclones'/, 'shared hurricane feed');
assert.match(radar, /fetchSharedJson\('\/api\/lightning\/glm\?minutes=5'/, 'shared GLM feed');
assert.match(radar, /fetchSharedJson\('\/api\/spotter\?mode=all'/, 'shared spotter feed');

// Declustering is cached per station array + zoom; panning no longer reclusters
// every station on every animation frame in every pane.
assert.match(radar, /declusterCacheRef/, 'decluster cache');
assert.match(radar, /cached\.plots === plots && cached\.zoom === zoom/, 'decluster cache key');

// Coordinate readout is throttled so mouse sweeps do not re-render the page.
assert.match(radar, /cursorThrottleRef/, 'cursor update throttle');
assert.match(radar, /now - cursorThrottleRef\.current >= 100/, 'cursor throttle interval');

// Playback and emergency audio do not run in a background tab.
assert.match(page, /if \(!isPageVisible\(\)\) \{ timer = setTimeout\(step, frameMs\); return; \}/, 'playback pauses hidden');
assert.match(page, /if \(isPageVisible\(\)\) playEmergencyReminder\(alertSettings\)/, 'reminders only when visible');

// Redundant camera updates (quad panes firing moveend together) are ignored.
assert.match(page, /Math\.abs\(prev\.lat - next\.lat\) < 1e-6/, 'camera update dedupe');

// Lightning prune avoids re-rendering when nothing expired.
assert.match(lightning, /next\.length === prev\.length \? prev : next/, 'lightning prune bail-out');

console.log('PASS: Phase 4 performance responsiveness contracts');
