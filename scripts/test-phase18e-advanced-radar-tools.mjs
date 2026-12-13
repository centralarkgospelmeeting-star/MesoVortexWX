#!/usr/bin/env node
/**
 * Phase 18E — advanced radar tools restoration contracts.
 *
 * Part 1 XSEC, Part 2 expert pane independence, Part 3 lightning status,
 * Part 4 honest 3D labelling, Part 5 workflow invariants.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

const load = (path) => fs.readFileSync(path, 'utf8');

const xsecRoute = load('app/api/radar/cross-section/route.ts');
const xsecTypes = load('lib/radar/cross-section-types.ts');
const xsecModal = load('components/CrossSectionModal.tsx');
const radarMap = load('components/RadarMap.tsx');
const page = load('app/page.tsx');
const glm = load('app/api/lightning/glm/route.ts');
const glmScript = load('scripts/glm_fetch.py');
const glmMetrics = load('lib/lightning/glm-metrics.ts');
const featureCaps = load('lib/capabilities/feature-capabilities.ts');
const radarProvider = load('lib/radar/radar-provider.ts');

/* -------------------------------------------------------------------------
 * Part 1 — XSEC restoration
 * ----------------------------------------------------------------------- */
// 1. Product is respected: every named moment is sampled.
for (const product of ['ref', 'vel', 'cc', 'zdr', 'kdp', 'phi', 'sw']) {
  assert.ok(xsecRoute.includes(`${product}: { moment:`), `XSEC must sample ${product}`);
}
assert.match(xsecRoute, /XSEC_PRODUCTS/, 'the route must own a product table');
assert.match(xsecTypes, /export type LiveCrossSectionProduct/, 'the payload must declare its product');
// 2. Selected tilt is echoed and used to mark the nearest sweep.
assert.match(xsecRoute, /requestedTilt/, 'the route must accept the selected tilt');
assert.match(xsecRoute, /nearestSweepIndex/, 'the route must report the nearest sweep');
assert.match(xsecModal, /data\.nearestSweepIndex === sweepIndex/, 'the modal must mark the selected-tilt sweep');
// 3. Selected radar is respected and TDWR is rejected honestly.
assert.match(xsecRoute, /network === 'NEXRAD'/, 'only NEXRAD Level II sites can produce a cross section');
assert.match(xsecRoute, /is a \$\{known\.network\} site/, 'a non-NEXRAD site must be refused explicitly');
assert.match(page, /XSEC_PRODUCT_FOR/, 'the page must normalize the selected product onto an XSEC moment');
// 4/5. A/B markers and labels on the map.
for (const layerName of ['mv-xsec-marker', 'mv-xsec-label', 'mv-xsec-line']) {
  assert.ok(radarMap.includes(layerName), `the map must draw ${layerName}`);
}
assert.match(radarMap, /'text-field': \['get', 'label'\]/, 'A/B labels must be symbol text');
assert.match(radarMap, /label: 'A'/, 'point A must be labeled');
assert.match(radarMap, /label: 'B'/, 'point B must be labeled');
// 6. Live transect length before the run.
assert.match(page, /crossSectionPreviewInfo/, 'the page must track a live transect readout');
assert.match(page, /Transect \$\{crossSectionPreviewInfo\.lengthKm/, 'the banner must show the live length');
assert.match(page, /onCrossSectionPreview: crossSectionPreview/, 'the map must feed the live cursor');
// 7. Local validation before a Level II download.
assert.match(page, /must be between 0\.1 and 300 km/, 'length limits are validated locally');
assert.match(page, /supported radar range is 460 km/, 'radar range is validated locally');
assert.match(page, /needs the public NEXRAD Level II feed/, 'a non-NEXRAD site is refused before the request');
// 8. Height calculation stays the documented 4/3-earth model.
assert.match(xsecRoute, /EFFECTIVE_EARTH_KM \*\* 2 \+ slantRangeKm \*\* 2/, 'beam height uses the 4/3-earth model');
assert.match(xsecRoute, /heightM \* FT_PER_KM/, 'heights are reported above radar level');
// 9. Radar-relative vs AGL is disclosed, not silently converted.
assert.match(xsecTypes, /heightReference: 'ABOVE_RADAR_LEVEL'/, 'the payload declares its height reference');
assert.match(xsecRoute, /not terrain-corrected AGL/, 'the route states the height limitation');
assert.match(xsecTypes, /radarElevationFt: number/, 'the payload carries the radar elevation so AGL can be read');
assert.match(xsecModal, /radar elevation \{/, 'the modal shows the radar elevation next to the axis');
assert.match(xsecModal, /not terrain-corrected AGL/, 'the modal keeps the AGL caveat');
// KDP must use the same polarimetric-quality gate as the tile renderer.
assert.match(xsecRoute, /rho < 0\.8/, 'KDP is gated on correlation coefficient like the tile path');
// No fabricated values.
assert.doesNotMatch(xsecRoute, /Math\.random/, 'XSEC must be deterministic');
assert.match(xsecRoute, /DATA UNAVAILABLE - XSEC supports /, 'an unsupported product is refused explicitly');
// The payload must be product-typed end to end.
assert.match(xsecTypes, /product: LiveCrossSectionProduct;/);
assert.match(xsecModal, /valueColor\(data\.product, value\)/, 'the modal colors by the sampled product');
assert.match(xsecModal, /data\.productLabel\} Vertical Cross-Section/, 'the modal titles itself by product');

/* -------------------------------------------------------------------------
 * Part 2 — Expert mode: independent panes
 * ----------------------------------------------------------------------- */
assert.match(page, /const \[expertPanes, setExpertPanes\] = useState<ExpertPaneState\[\]>/, 'expert panes must have their own state');
assert.match(page, /EXPERT_PANES_KEY = 'mesovortex_expert_panes_v1'/, 'pane layout is persisted under its own key');
assert.match(page, /function loadExpertPanes\(\): ExpertPaneState\[\]/, 'pane layout must load defensively');
assert.match(page, /const updateExpertPane = useCallback/, 'there must be a per-pane updater');
assert.match(page, /expertPaneById = useCallback/, 'there must be a per-pane lookup');
// renderPane accepts per-pane overrides.
assert.match(page, /paneLayout\?: \{/, 'renderPane must accept per-pane overrides');
for (const field of ['tilt?: string', 'radarSite?: string', 'modelId?: string', 'modelField?: string', 'radarOpacity?: number']) {
  assert.ok(page.includes(field), `pane overrides must include ${field}`);
}
// Each pane's own values are passed to RadarMap.
assert.match(page, /radarSite=\{paneSite\}/, 'each pane renders its own radar site');
assert.match(page, /tilt=\{paneTilt\}/, 'each pane renders its own tilt');
assert.match(page, /modelId=\{paneModelId\}/, 'each pane renders its own model');
assert.match(page, /radarOpacity=\{paneOpacity\}/, 'each pane renders its own opacity');
// Mode changes must not write another pane.
// Phase 21: the panes are generated from EXPERT_PANE_IDS, so a pane's write
// targets the pane id it was rendered with — which is stronger than the old
// per-id literals, because the 4th pane is covered by the same code path.
assert.match(page, /updateExpertPane\(paneId, \{ mode \}\)/, 'a pane writes its own mode');
assert.match(page, /updateExpertPane\(paneId, \{ product: nextProduct \}\)/, 'product changes are pane-scoped');
assert.match(page, /setActiveExpertPane\(paneId\)/, 'addressing a pane follows the pane, not the layout');
// The control bar addresses one pane.
assert.match(page, /const controlSiteId = expertMode \? activePane!\.radarSite : radarSite;/, 'the control bar reads the active pane site');
assert.match(page, /if \(expertMode\) \{\s*\n\s*\/\/ Phase 18E: product changes apply to the addressed pane only\./, 'product changes go to the addressed pane');
assert.match(page, /if \(expertMode\) updateExpertPane\(activeExpertPane, \{ tilt: t \}\);/, 'tilt changes go to the addressed pane');
assert.match(page, /if \(expertMode\) updateExpertPane\(activeExpertPane, \{ radarOpacity: value \}\);/, 'opacity changes go to the addressed pane');
// Pane focus must be user-driven, and the badge must read pane values.
assert.match(page, /onPaneActivate=\{paneLayout\?\.onFocus\}/, 'clicking a pane makes it the addressed pane');
assert.match(radarMap, /onPaneActivate/, 'the map must report pane activation');
assert.match(page, /RADAR_SITES\.find\(\(s\) => s\.id === paneSite \|\| s\.radarId === paneSite\)/, 'the pane badge reads the pane site');
assert.match(page, /getRadarCapability\(effectiveProduct\)\?\.tiltSupport\.length \? `\$\{paneTilt\}°`/, 'the pane badge reads the pane tilt');
// The example in the brief must be expressible: left Radar, right Satellite.
assert.match(page, /id: 'right', mode: 'Radar'/, 'pane defaults keep each pane independently configurable');

/* -------------------------------------------------------------------------
 * Part 3 — Lightning verification and honest status
 * ----------------------------------------------------------------------- */
// The interpreter must be deployment-configurable and never a build machine.
assert.match(glm, /spawn\(process\.execPath/, 'the GLM decoder must spawn with the Node binary, not a Python venv');
assert.match(glm, /scripts', 'glm_fetch\.mjs/, 'the GLM decoder script path must be scripts/glm_fetch.mjs');
assert.match(glm, /const PARSE_TIMEOUT_MS = 45_000/, 'the GLM decoder spawn must have a bounded timeout');
assert.doesNotMatch(glm, /GLM_PYTHON|resolvePython/, 'the Python venv lookup must be removed');
// Honest status must be visible, not silent.
assert.match(radarMap, /data-lightning-status=\{glmStatus\.state\}/, 'lightning status must be observable in the DOM');
assert.match(radarMap, /LIGHTNING DATA UNAVAILABLE/, 'an unavailable layer must say so');
assert.match(radarMap, /LIGHTNING · \$\{glmStatus\.count\.toLocaleString\(\)\} FLASHES/, 'a live layer must report its flash count');
// Flash density must be visible, not just points.
assert.match(radarMap, /GLM_DENSITY_LAYER_ID/, 'a flash-density layer must exist');
assert.match(radarMap, /Math\.floor\(lat \/ 0\.1\)/, 'density uses the same 0.1-degree cells as the server');
assert.match(radarMap, /'circle-radius': \['interpolate'/, 'density circle size scales with measured flash count');
assert.match(radarMap, /'circle-color': \['interpolate'/, 'density color scales with measured flash count');
// Density must equal the server descriptor for the same points.
const metricsMod = ts.transpileModule(glmMetrics, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText;
const metrics = await import(`data:text/javascript;base64,${Buffer.from(metricsMod).toString('base64')}`);
const synthetic = {
  features: [
    { geometry: { coordinates: [-97.11, 32.74] }, properties: {} },
    { geometry: { coordinates: [-97.12, 32.75] }, properties: {} },
    { geometry: { coordinates: [-97.13, 32.74] }, properties: {} },
    { geometry: { coordinates: [-97.20, 33.10] }, properties: {} },
  ],
};
const derived = metrics.deriveGlmMetrics({ available: true, count: 4, features: synthetic, minutes: 5 });
assert.equal(derived.occupiedCells01Deg, 2, 'four flashes in two 0.1-degree cells must report two cells');
assert.equal(derived.flashCount, 4);
assert.equal(metrics.deriveGlmMetrics({ available: false, features: synthetic }), null,
  'an unavailable payload must never produce metrics');
// Verified units bug: GLM flash_area is m2, the property is km2.
assert.match(glmScript, /raw_area \/ 1e6/, 'flash area must be converted from square metres to square kilometres');
assert.match(glmScript, /overstate every footprint by 1e6/, 'the conversion must be documented');
// Energy must keep measured precision instead of rounding to zero.
assert.match(glmMetrics, /round\(energySum \/ energyCount, 18\)/, 'femtoscale energy must keep its precision');
assert.match(glmMetrics, /Math\.min\(digits, 15\)/, 'the rounding helper must not overflow');

/* -------------------------------------------------------------------------
 * Part 4 — honest 3D labelling
 * ----------------------------------------------------------------------- */
assert.match(page, /3D View · camera pitch\/tilt/, 'the pitch control must be labelled a view, not a radar volume');
assert.match(page, /This is a 3-D view, not a 3-D radar volume/, 'the control must state what it is not');
assert.match(page, /3-D radar rendering is UNAVAILABLE in this build/, 'volumetric rendering must be declared unavailable');
assert.match(featureCaps, /radar_3d.*name: '3D View \(camera pitch\/tilt\)'/, 'the capability must carry the honest name');
assert.match(featureCaps, /VOLUMETRIC rendering is NOT implemented/, 'the capability must keep the volumetric disclaimer');

/* -------------------------------------------------------------------------
 * Part 5 — workflow invariants
 * ----------------------------------------------------------------------- */
// Velocity + Reflectivity comparison is expressible per pane.
assert.match(page, /leftPane/, 'a left pane exists');
assert.match(page, /rightPane/, 'a right pane exists');
// Radar + Satellite comparison: panes carry their own mode and satellite selection.
// Phase 21: every pane reads its own state from the generated pane record, so
// the same code path covers panes A-D.
assert.match(page, /paneState\.satelliteSelection/, 'each pane carries its own satellite selection');
assert.match(page, /\(nextSat\) => updateExpertPane\(paneId, \{ satelliteSelection: nextSat \}\)/, 'satellite changes are pane-scoped');
// Radar + CAPE (Models) comparison: panes carry their own model layer.
assert.match(page, /modelId: paneState\.modelId/, 'each pane carries its own model');
assert.match(page, /modelField: paneState\.modelField/, 'each pane carries its own model field');
// XSEC is still disabled in multi-pane layouts, which must stay honest.
assert.match(page, /crossSectionMode: crossSectionMode && !expertMode && !quadMode/,
  'XSEC stays single-pane, as documented, rather than silently failing in a split view');
console.log('PASS: Phase 18E advanced radar tools restoration contracts');