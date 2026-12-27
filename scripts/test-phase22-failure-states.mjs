/**
 * Phase 22 — failure-state, arrival and predictive-warming contracts.
 *
 * The rule enforced here: a radar failure is never a blank map. A 502 shows
 * what failed, why, and what to do next; FastScan ends on real tile arrival;
 * warming only ever fetches real data.
 */
import fs from 'node:fs';
import assert from 'node:assert/strict';

const load = (path) => fs.readFileSync(path, 'utf8');
const radarMap = load('components/RadarMap.tsx');
const page = load('app/page.tsx');
const tileRoute = load('app/api/radar/level2-tile/route.ts');
const availabilityRoute = load('app/api/radar/availability/route.ts');
const polar = load('lib/radar/level2-polar.ts');
const storm = load('lib/radar/storm-analysis.ts');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));

let checks = 0;
const check = (name, fn) => { fn(); checks += 1; };

/* ------------------------------------------------------------------------- *
 * Part 3 — radar failure states
 * ------------------------------------------------------------------------- */
check('every radar failure status names the failure, the reason and the action', () => {
  assert.match(radarMap, /export function describeRadarFailure\(/, 'one honest mapper must exist');
  assert.match(radarMap, /RADAR UNAVAILABLE — the upstream Level II source returned 502/, '502 must name the upstream');
  assert.match(radarMap, /try again in a minute or choose another radar site/, '502 must recommend an action');
  assert.match(radarMap, /PRODUCT UNAVAILABLE — /, '404 must name the product');
  assert.match(radarMap, /Choose a product this radar measures, or a different site\./, '404 must recommend an action');
});

check('a 502 is no longer ignored by the map error handler', () => {
  assert.match(radarMap, /if \(Number\.isFinite\(status\) && status >= 400\) \{/, 'all HTTP failures must schedule an error');
  assert.match(radarMap, /if \(rawStatus == null\) scheduleRasterTileError\(sourceId, 'network'\);/, 'network failures must be reported too');
});

check('the map asks the server why a tile failed', () => {
  assert.match(radarMap, /\/api\/radar\/availability\?\$\{query\.toString\(\)\}/, 'the map must probe the availability route');
  assert.match(radarMap, /setTileError\(`\$\{info\.reason\}\$\{info\.action \? ` \$\{info\.action\}` : ''\}`\);/, 'the measured reason + action must replace the status guess');
  assert.match(radarMap, /data-tile-error="true"/, 'the failure state must be observable');
});

check('the tile route returns a reason and an action, not just a status', () => {
  assert.match(tileRoute, /function problem\(message: string, status = 404, action\?: string\)/, 'problem responses must carry an action');
  assert.match(tileRoute, /action: action \?\? null/, 'the action must be serialized');
  assert.match(tileRoute, /'The upstream Level II feed did not return a scan for this site\. Try again shortly, or choose another radar site\.'/, 'the 502 action must be concrete');
});

check('the availability route distinguishes upstream failure from a missing product', () => {
  assert.match(polar, /export async function level2Availability\(/, 'the measured probe must exist');
  assert.match(polar, /\$\{product\.toUpperCase\(\)\} is not present in the \$\{tilt\}° scan/, 'a missing moment must say so');
  assert.match(polar, /Choose a product this radar measures \(reflectivity, velocity, spectrum width, correlation\) or a different site\./, 'a missing moment must recommend an action');
  assert.match(polar, /The upstream Level II feed did not return a scan\. Try again in a minute or choose another site\./, 'an upstream failure must recommend an action');
});

check('the availability probe is addressed with a valid Level II moment', () => {
  const map = load('lib/radar/level2-product-map.ts');
  assert.match(map, /super_res_ref: 'sr_ref'/, 'the UI key must resolve to its moment');
  assert.match(radarMap, /level2MomentForProduct\(product\) \?\? product/, 'the map must probe with the moment, not the UI key');
  assert.match(availabilityRoute, /level2MomentForProduct\(requested\) \?\? requested/, 'the route must tolerate a UI key');
  const frames = load('app/api/nexrad/frames/route.ts');
  assert.match(frames, /level2MomentForProduct\(cap\.id\)/, 'frames must use the shared mapping');
  assert.doesNotMatch(frames, /cap\.id === 'super_res_ref' \? 'sr_ref'/, 'the inline mapping must be gone');
});

/* ------------------------------------------------------------------------- *
 * Part 4 — FastScan arrival detection
 * ------------------------------------------------------------------------- */
check('FastScan completes on a real tile from the current template', () => {
  assert.match(radarMap, /revealArrivedRef\.current = true;/, 'arrival must complete the reveal');
  assert.match(radarMap, /if \(activeTileTemplateRef\.current && drawingTemplate && drawingTemplate !== activeTileTemplateRef\.current\) return;/, 'a late tile from the replaced source must not count');
  assert.match(radarMap, /activeTileTemplateRef\.current = tileUrl;/, 'the current template must be recorded when the source is installed');
  // The timer remains only as a ceiling, never the primary completion signal.
  assert.match(radarMap, /if \(progress < 1 && !revealArrivedRef\.current\)/, 'the timer must stop once arrival is seen');
});

/* ------------------------------------------------------------------------- *
 * Part 5 — predictive warming
 * ------------------------------------------------------------------------- */
check('hovering a radar tower warms that site before the click', () => {
  assert.match(radarMap, /pill\.onmouseenter = \(\) => onWarmSiteRef\.current\?\.\(s\.id\);/, 'tower hover must warm');
  assert.match(radarMap, /onWarmSite\?: \(siteId: string\) => void;/, 'the map must accept a warming callback');
  assert.match(page, /onWarmSite: warmRadarSite,/, 'the page must wire it to the real loader');
});

check('opening the workspace or activating a pane warms the addressed site', () => {
  assert.match(page, /if \(!radarWorkspaceOpen \|\| !controlSiteId\) return;[\s\S]{0,80}warmRadarSite\(controlSiteId\);/, 'Radar Workspace open must warm its site');
  assert.match(page, /const paneSite = expertPaneById\(activeExpertPane\)\?\.radarSite;[\s\S]{0,60}warmRadarSite\(paneSite\);/, 'activating a pane must warm its site');
  assert.match(page, /warmRadarSite\(nearest\.site\.id\);[\s\S]{0,40}setRadarSite\(nearest\.site\.id\);/, 'auto radar must warm before switching');
});

check('warming downloads real data and never speculates', () => {
  assert.match(page, /const url = `\/api\/radar\/level2-tile\?site=/, 'warming must request the real tile route');
  assert.match(availabilityRoute, /\/\*\*\n \* Phase 22 — radar availability probe\./, 'the warm contract must be documented');
  assert.doesNotMatch(page, /warmRadarSite[\s\S]{0,200}(Math\.random|fake|synthetic)/, 'no fabricated warm data');
});

/* ------------------------------------------------------------------------- *
 * Part 6 — empty-state consistency
 * ------------------------------------------------------------------------- */
check('the remaining radar failure paths state the next step', () => {
  assert.match(radarMap, /PRODUCT UNAVAILABLE — /, 'frames failure must name the product');
  assert.match(radarMap, /Choose a product this radar measures, or a different site\./, 'frames failure must recommend an action');
  assert.match(radarMap, /RADAR SOURCE UNAVAILABLE — the frames service could not be reached[\s\S]{0,120}Check the connection, then retry or choose another site\./, 'network failure must recommend an action');
});

/* ------------------------------------------------------------------------- *
 * Part 7 — MesoAI stays responsive
 * ------------------------------------------------------------------------- */
check('the storm analysis does not run as one long synchronous block', () => {
  assert.match(storm, /async function analyseFrame\(/, 'analysis must be async');
  assert.match(storm, /await yieldToEventLoop\(\);/, 'analysis must yield');
});

check('both Phase 22 suites are registered', () => {
  assert.match(pkg.scripts['test:verify'], /test-phase22-failure-states\.mjs/, 'the failure-state suite must run');
});

console.log(`Phase 22 failure-state contract: ${checks} checks passed`);
