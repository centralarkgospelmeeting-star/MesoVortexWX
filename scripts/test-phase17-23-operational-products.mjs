#!/usr/bin/env node
/** Phase 17-23 operational product restoration contracts.
 *
 * Verified official sources only: AFD text, WWA ingestion, custom polygons,
 * overlays, SPC MD text, CPC outlooks, NHC/JTWC tropical products.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (path) => fs.readFileSync(path, 'utf8');

const afdRoute = read('app/api/afd/route.ts');
const categories = read('lib/alerts/categories.ts');
const alertsRoute = read('app/api/alerts/route.ts');
const page = read('app/page.tsx');
const radarMap = read('components/RadarMap.tsx');
const toolboxPanel = read('components/map-tools/ToolboxPanel.tsx');
const outlookLib = read('lib/outlooks.ts');
const mcdRoute = read('app/api/spc/mcd/discussion/route.ts');
const mcdModal = read('components/MCDModal.tsx');
const cpcRoute = read('app/api/cpc/outlooks/route.ts');
const cyclonesRoute = read('app/api/tropical/cyclones/route.ts');
const jtwcRoute = read('app/api/tropical/jtwc/route.ts');
const jtwcProductRoute = read('app/api/tropical/jtwc/product/route.ts');
const nhcOutlookRoute = read('app/api/nhc/outlook/route.ts');
const tropicalWorkspace = read('components/tropical/TropicalWorkspace.tsx');

/** Phase 17: AFD */
assert.match(afdRoute, /LOCATIONS_URL = `\$\{NWS_API\}\/products\/types\/AFD\/locations`/, 'AFD uses the NWS product locations endpoint');
assert.match(afdRoute, /forecastOffice/, 'AFD resolves office from the NWS points endpoint');
assert.match(afdRoute, /productText/, 'AFD returns the official product text');
assert.match(afdRoute, /issuanceTime/, 'AFD exposes issuance timestamp');
assert.match(afdRoute, /productName/, 'AFD exposes the NWS product name');
assert.match(page, /openPanel === 'AFD'/, 'AFD panel is rendered');
assert.match(page, /id: 'AFD'/, 'AFD appears in the menu');
assert.match(page, /AFDWorkspace/, 'AFD component is wired');
assert.match(page, /lat=\{currentSite\?\.lat\}/, 'AFD resolves the office from the active map point');
const afdComponent = read('components/AFDWorkspace.tsx');
assert.match(afdComponent, /<pre[\s\S]*data-afd-text="true"/, 'AFD preserves product text and formatting');
assert.match(afdComponent, /WFO:/, 'AFD displays the WFO');
assert.match(afdComponent, /Issued:/, 'AFD displays the update timestamp');
assert.match(afdComponent, /DATA UNAVAILABLE/, 'AFD discloses unavailability honestly');

/** Phase 18: WWA */
const alertSectionBlock = categories.slice(categories.indexOf('export const ALERT_SECTIONS'), categories.indexOf('export const ALERT_TYPES'));
const alertTypeCount = (alertSectionBlock.match(/\{ id: '/g) || []).length;
assert.ok(alertTypeCount >= 60, `expected 60+ supported WWA product families, found ${alertTypeCount}`);
for (const event of [
  'Tornado Warning', 'Severe Thunderstorm Warning', 'Flash Flood Warning', 'Flood Warning',
  'Blizzard Warning', 'Ice Storm Warning', 'High Wind Warning', 'Hurricane Warning',
  'Tropical Storm Warning', 'Red Flag Warning', 'Storm Surge Warning', 'Heat Advisory',
  'Dense Fog Advisory', 'Small Craft Advisory', 'Winter Weather Advisory', 'Tornado Watch',
  'Severe Thunderstorm Watch', 'Flash Flood Watch', 'Snow Squall Warning', 'Wind Chill Advisory',
  'Coastal Flood Warning', 'Lakeshore Flood Advisory', 'Air Quality Alert', 'Tsunami Warning',
]) {
  const words = event.split(/\s+/).map((word) => word.toLowerCase());
  const literal = categories.includes(event);
  const decomposed = words.every((word) => categories.toLowerCase().includes(word));
  assert.ok(literal || decomposed, `WWA product family is covered: ${event}`);
}
assert.match(alertsRoute, /api\.weather\.gov\/alerts\/active/, 'WWA ingestion uses the live NWS alerts API');
assert.match(page, /useFastAlerts/, 'alerts flow uses the fast alert hook');
assert.match(page, /alertsToFeatureCollection/, 'WWA renders as map geometry');

/** Phase 19: custom polygons */
assert.match(page, /DRAWINGS_STORAGE_KEY = 'mesovortex_tool_drawings_v1'/, 'drawings persist under a stable key');
assert.match(page, /localStorage\.getItem\(DRAWINGS_STORAGE_KEY\)/, 'drawings load from storage');
assert.match(page, /localStorage\.setItem\(DRAWINGS_STORAGE_KEY, JSON\.stringify\(toolDrawings\)\)/, 'drawings save to storage');
assert.match(toolboxPanel, /data-drawing-editor="true"/, 'drawing editor exists');
assert.match(toolboxPanel, /onUpdateDrawing/, 'drawings can be styled/relabelled');
assert.match(toolboxPanel, /onDeleteDrawing/, 'drawings can be deleted individually');
assert.match(radarMap, /toolDrawings: controlledToolDrawings/, 'map accepts controlled drawings');
assert.match(page, /onUpdateDrawing=\{/, 'page wires drawing updates');
assert.match(page, /onDeleteDrawing=\{/, 'page wires drawing deletion');

/** Phase 20: overlays */
for (const toggle of ['showWarnings', 'showWatches', 'showMCD', 'showHurricanes']) {
  assert.ok(page.includes(toggle), `overlay toggle state exists: ${toggle}`);
  assert.ok(radarMap.includes(toggle), `map consumes overlay toggle: ${toggle}`);
}
assert.match(outlookLib, /id: 'spc_convective'/, 'SPC convective overlay registered');
assert.match(outlookLib, /id: 'wpc_ero'/, 'ERO overlay registered');
assert.match(outlookLib, /id: 'usdm_drought'/, 'drought overlay registered');
assert.match(radarMap, /outlookOpacity/, 'overlay fill opacity is controllable');
assert.match(page, /data-outlook-opacity="true"/, 'overlay opacity UI exists');
assert.match(radarMap, /OUTLOOK_FILL_ID[\s\S]*?OUTLOOK_LINE_ID[\s\S]*?OUTLOOK_LABEL_ID/, 'outlook fills, lines and labels are separate layers');
assert.match(radarMap, /map\.getLayer\(MCD_FILL_ID\) \? MCD_FILL_ID :/, 'outlook rendering order is below MCD polygons');

/** Phase 21: SPC MD */
assert.match(mcdRoute, /const preMatch = html\.match\(\/<pre/, 'MD route reads the official SPC <pre> product text');
assert.match(mcdRoute, /Probability of Watch Issuance/, 'MD route parses watch probability');
assert.ok(mcdRoute.includes('Valid\\s+'), 'MD route parses valid time');
assert.match(mcdRoute, /Areas affected/, 'MD route parses areas affected');
assert.match(mcdRoute, /Concerning/, 'MD route parses the concerning field');
assert.doesNotMatch(mcdModal, /AI Operational Brief|Regenerate Briefing/, 'MD modal is not an AI-generated brief');
assert.match(mcdModal, /Official NWS product/, 'MD modal labels the product as official');
assert.match(mcdModal, /Watch probability/, 'MD modal shows probability fields');
assert.match(mcdModal, /Valid:/, 'MD modal shows valid time');
assert.match(mcdModal, /<pre/, 'MD modal preserves discussion formatting');
assert.match(radarMap, /if \(onSelectMcdRef\.current && discussionNumber\)/, 'map opens the official discussion reader');

/** Phase 22: CPC */
const cpcProducts = ['6-10-day', '6-10-day-precip', '8-14-day', '8-14-day-precip', 'monthly-temp', 'monthly-precip', 'seasonal-temp', 'seasonal-precip'];
for (const product of cpcProducts) {
  assert.ok(cpcRoute.includes(`'${product}':`), `CPC route serves ${product}`);
}
assert.match(cpcRoute, /layer: 1,/, 'CPC precipitation layers are served separately from temperature');
for (const product of ['cpc_6_10_temp', 'cpc_6_10_precip', 'cpc_8_14_temp', 'cpc_8_14_precip', 'cpc_monthly_temp', 'cpc_monthly_precip', 'cpc_seasonal_temp', 'cpc_seasonal_precip']) {
  assert.ok(outlookLib.includes(`id: '${product}'`), `CPC product registered: ${product}`);
}
assert.match(outlookLib, /startsWith\('cpc_'\)/, 'CPC labels derive from real upstream fields');
assert.match(outlookLib, /pick\(props, \['prob', 'PROB'\]\)/, 'CPC probability is taken from the upstream field');

/** Phase 23: tropical */
assert.match(cyclonesRoute, /queryLayer\(slot\.ids\.cone\)/, 'NHC cone layer is ingested');
assert.match(cyclonesRoute, /queryLayer\(slot\.ids\.track\)/, 'NHC track layer is ingested');
assert.match(cyclonesRoute, /queryLayer\(slot\.ids\.windRadii\)/, 'NHC wind radii layer is ingested');
assert.match(cyclonesRoute, /fetchAdvisoryText/, 'NHC advisory discussion text is ingested');
assert.match(cyclonesRoute, /forecastCone/, 'NHC cone geometry is returned');
assert.match(cyclonesRoute, /forecastTrack/, 'NHC track geometry is returned');
assert.match(cyclonesRoute, /windRadii/, 'NHC wind radii geometry is returned');
assert.match(nhcOutlookRoute, /SEVEN_DAY_OUTLOOK_LAYER = 3/, 'NHC GTWO layer is verified');
assert.match(nhcOutlookRoute, /prob7day/, 'NHC outlook probabilities are returned');
assert.doesNotMatch(cyclonesRoute, /placeholder|synthetic|fabricat/i, 'no synthetic tropical track generation');
assert.match(jtwcRoute, /metoc\.navy\.mil/, 'JTWC uses the official metoc.navy.mil feed');
assert.match(jtwcRoute, /warningText/, 'JTWC warning text links are parsed');
assert.match(jtwcRoute, /prognosticReasoning/, 'JTWC prognostic reasoning links are parsed');
assert.ok(jtwcProductRoute.includes('(\\.txt)$'), 'JTWC text reader is restricted to .txt products');
assert.match(jtwcProductRoute, /metoc\.navy\.mil/, 'JTWC text reader is host-restricted');
assert.match(tropicalWorkspace, /JtwcProductReader/, 'JTWC official text is displayed in-app');
assert.match(tropicalWorkspace, /NHC Tropical Weather Outlook/, 'NHC outlook status is displayed');
assert.match(tropicalWorkspace, /No synthetic tracks or fabricated cones/, 'tropical honesty guard is user-visible');

console.log('PASS: Phase 17-23 operational products restoration');