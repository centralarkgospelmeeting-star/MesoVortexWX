/**
 * Phase 21 — workstation experience redesign contract tests.
 *
 * Every assertion here is a measurable claim about the shipped code, checked
 * against source or DOM. Where a claim is about the UI it is phrased as an
 * observable attribute (a data-* hook, a computed style, a rendered label) so
 * the report and this suite cannot drift apart.
 */
import fs from 'node:fs';
import assert from 'node:assert/strict';

const load = (path) => fs.readFileSync(path, 'utf8');

const page = load('app/page.tsx');
const workspace = load('components/RadarWorkspace.tsx');
const lightning = load('components/LightningWorkspace.tsx');
const radarMap = load('components/RadarMap.tsx');
const card = load('components/WeatherWiseRadarCard.tsx');
const paneModes = load('lib/ui/pane-modes.ts');
const renderConfig = load('lib/radar/render-config.ts');
const globals = load('app/globals.css');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));

let checks = 0;
const check = (name, fn) => {
  fn();
  checks += 1;
};

/* ------------------------------------------------------------------------- *
 * Part 1 — one unified Radar Workspace
 * ------------------------------------------------------------------------- */
check('Radar Workspace exposes Site / Products / Tilts / Playback / Overlays / Display / Color Tables', () => {
  assert.match(workspace, /data-radar-workspace-section="site"/, 'Site section missing');
  assert.match(workspace, /data-radar-workspace-section="products"/, 'Products section missing');
  assert.match(workspace, /data-radar-workspace-section="display"/, 'Display section missing');
  assert.match(workspace, /data-radar-workspace-section="color-tables"/, 'Color Tables section missing');
  // Products, tilts and playback are the already-verified control card, reused.
  assert.match(workspace, /\{children\}/, 'verified product/tilt/playback surface must be reused, not reimplemented');
  assert.match(page, /embedded/, 'the reuse must be in-flow, not a second floating card');
});

check('Site section carries radar id, name, tower visibility and auto radar', () => {
  assert.match(workspace, /Tower visibility/, 'tower visibility toggle missing');
  assert.match(workspace, /Auto radar selection/, 'auto radar toggle missing');
  assert.match(workspace, /site\.radarId/, 'radar id not read from the addressed site');
  assert.match(workspace, /title=\{site\.name\}/, 'long radar names must not be clipped without a tooltip');
});

check('Overlay section lists the seven radar overlays and does not invent toggles', () => {
  for (const key of ['warnings', 'watches', 'mcd', 'lightning', 'rangeRings', 'counties', 'spotters']) {
    assert.match(workspace, new RegExp(`${key}: `), `overlay ${key} missing`);
  }
  // Outlooks/ERO are products, not radar overlays; claiming otherwise would be a dead control.
  assert.match(workspace, /SPC Outlooks and ERO live in the Outlooks workspace/, 'must explain the deliberate omission');
});

check('Color tables distinguish Level II palettes from legacy raster palettes', () => {
  assert.match(workspace, /Legacy raster palette/, 'legacy raster case must be labelled');
  assert.match(workspace, /Applied by the Level II renderer/, 'Level II case must be labelled');
  assert.match(page, /paletteApplies=\{isLevel2Product\(controlProduct\)\}/, 'palette must be applied only where the renderer honours it (all Level II moments)');
  assert.match(workspace, /parsePal, exportPal/, 'import/export must use the verified .pal codec');
});

check('Display section owns the tile-fade preference and it reaches the renderer', () => {
  assert.match(renderConfig, /radarFade\?: boolean \| null/, 'render config must accept the fade preference');
  assert.match(renderConfig, /params\.radarFade === false \? 0 : DEFAULT_RADAR_RASTER_FADE_DURATION/, 'fade off must be a hard tile swap, not a guess');
  assert.match(radarMap, /radarFade\?: boolean/, 'RadarMap must accept the preference');
  assert.match(radarMap, /radarFade: radarFadeRef\.current/, 'preference must be read at tile-config time');
  assert.match(page, /radarFade,\n/, 'preference must be persisted with the rest of the preferences');
});

/* ------------------------------------------------------------------------- *
 * Part 2 — settings organised by workflow
 * ------------------------------------------------------------------------- */
check('Settings are organised by weather workflow', () => {
  for (const id of ['severe', 'flooding', 'winter', 'tropical', 'display', 'alerts', 'workspaces']) {
    assert.match(page, new RegExp(`id="settings-section-${id}"`), `settings section ${id} missing`);
  }
  const sections = page.slice(page.indexOf('const SETTINGS_SECTIONS'), page.indexOf('const SETTINGS_SECTION_ALIASES'));
  assert.doesNotMatch(sections, /label: 'Layers'/, 'the old subsystem sections must be gone');
  assert.match(sections, /label: 'Severe Weather'/, 'Severe Weather section missing');
  assert.match(sections, /label: 'Flooding'/, 'Flooding section missing');
  assert.match(sections, /label: 'Winter'/, 'Winter section missing');
  assert.match(sections, /label: 'Tropical'/, 'Tropical section missing');
});

check('A remembered pre-Phase-21 section id is remapped, never dropped', () => {
  assert.match(page, /SETTINGS_SECTION_ALIASES\[stored\] \?\? stored/, 'stored section must be remapped');
  for (const alias of ['layers', 'observations', 'overlays', 'units', 'palettes', 'map', 'tools']) {
    assert.match(page, new RegExp(`\\n?\\s*${alias}: '`), `alias for ${alias} missing`);
  }
});

check('Radar product selection is not duplicated into Settings', () => {
  const displaySection = page.slice(page.indexOf('id="settings-section-display"'), page.indexOf('id="settings-section-alerts"'));
  assert.doesNotMatch(displaySection, /onSelectProduct/, 'Settings must link to the Radar Workspace instead of re-listing products');
});

/* ------------------------------------------------------------------------- *
 * Part 3 — Expert Mode 2.0
 * ------------------------------------------------------------------------- */
check('One pane-mode source of truth includes Lightning and Outlooks', () => {
  assert.doesNotMatch(page, /^type PaneMode = .*'Radar' \| 'Satellite' \| 'Composite' \| 'Models';/m, 'PaneMode must not be redeclared in page.tsx');
  assert.doesNotMatch(workspace, /^export type PaneMode = '/m, 'PaneMode must not be redeclared in RadarWorkspace.tsx');
  assert.match(paneModes, /'Lightning'/, 'Lightning pane mode missing from the shared list');
  assert.match(paneModes, /'Outlooks'/, 'Outlooks pane mode missing from the shared list');
  for (const mode of ['Radar', 'Satellite', 'Composite', 'Models', 'Lightning', 'Outlooks']) {
    assert.match(page, new RegExp(`const PANE_MODES: PaneMode\\[\\] = \\[[^\\]]*'${mode}'`), `${mode} must be selectable for a pane`);
  }
});

check('Four independent expert panes A–D are generated from one definition', () => {
  assert.match(paneModes, /'fourth'/, 'the 4th pane id is missing');
  assert.match(page, /EXPERT_PANE_IDS\.slice\(0, expertPaneCount\)\.map\(/, 'panes must be generated from the pane list');
  assert.match(page, /grid-cols-1 grid-rows-4 md:grid-cols-2 md:grid-rows-2/, 'a 4-pane layout must have its own grid');
  assert.match(page, /data-expert-pane-count=\{expertPaneCount\}/, 'pane count must be observable');
  // Every pane must receive the same per-pane override block.
  assert.match(page, /outlookProduct: paneState\.outlookProduct,/, 'panes must carry per-pane outlook state');
  assert.match(page, /label: EXPERT_PANE_LABELS\[paneId\]/, 'panes must be labelled A–D');
});

check('A Lightning pane is a data pane: no radar raster, and lightning on its own terms', () => {
  assert.match(radarMap, /mode === 'Models' \|\| mode === 'Outlooks' \|\| mode === 'Lightning'/, 'Lightning must not load a radar raster');
  assert.match(radarMap, /!showLightning && mode !== 'Lightning'/, 'a Lightning pane must not depend on the global flag');
  assert.match(radarMap, /\}, \[mapReady, showLightning, mode\]\);/, 'the GLM effect must re-run on pane-mode change');
  assert.match(radarMap, /\(showLightning \|\| mode === 'Lightning'\) && !tileError/, 'the lightning status chip must follow the pane');
});

check('Changing one pane never rewrites a sibling', () => {
  // Quad panes finally carry the tilt/site/opacity/outlook fields they declare.
  const quadState = page.slice(page.indexOf('Phase 21: quad panes declare'), page.indexOf('const [playbackFrames'));
  for (const field of ['tilt: string', 'radarSite: string', 'radarOpacity: number', 'outlookProduct: string', 'spcDay: string']) {
    assert.match(quadState, new RegExp(field.replace('.', '\.')), `quad pane field ${field} missing`);
  }
  const quadRender = page.slice(page.indexOf("'quad-main'"), page.indexOf("'expert-main'"));
  assert.match(quadRender, /tilt: pane\.tilt,/, 'quad panes must pass their own tilt');
  assert.match(quadRender, /radarSite: pane\.radarSite,/, 'quad panes must pass their own site');
  assert.match(quadRender, /radarOpacity: pane\.radarOpacity,/, 'quad panes must pass their own opacity');
  assert.match(quadRender, /modelId: pane\.modelId,/, 'quad panes must pass their own model');
});

check('Pane-mode questions are answered from the pane list, so a 3rd/4th pane is never ignored', () => {
  assert.match(page, /visiblePaneModes: PaneMode\[\] = quadMode/, 'a single pane-mode source must exist');
  assert.match(page, /const hasLightningPane = visiblePaneModes\.includes\('Lightning'\);/, 'Lightning pane gating missing');
  assert.match(page, /const hasOutlookPane = visiblePaneModes\.includes\('Outlooks'\);/, 'Outlooks pane gating missing');
  assert.doesNotMatch(page, /leftPane === 'Satellite' \|\| rightPane === 'Satellite'/, 'the old two-pane gate is still in use');
});

check('An Outlooks pane carries its own product and day', () => {
  assert.match(page, /data-pane-outlook-product=\{paneLabel\}/, 'per-pane outlook product control missing');
  assert.match(page, /paneLayout\?\.onOutlookProduct \?\? /, 'per-pane outlook handler missing');
  assert.match(page, /outlookProduct=\{paneOutlookProduct\}/, 'per-pane outlook product must reach the map');
  assert.match(page, /spcDay=\{paneSpcDay\}/, 'per-pane outlook day must reach the map');
});

/* ------------------------------------------------------------------------- *
 * Part 4 — Lightning workspace
 * ------------------------------------------------------------------------- */
check('Lightning workspace surfaces locations, density, extent density and metrics', () => {
  for (const section of ['flash-locations', 'flash-density', 'extent-density', 'metrics']) {
    assert.match(lightning, new RegExp(`data-lightning-section="${section}"`), `lightning section ${section} missing`);
  }
  assert.match(lightning, /data-lightning-status=/, 'GLM availability must be observable in the panel');
  assert.match(lightning, /occupiedCells01Deg/, 'occupied 0.1° cells must be shown');
  assert.match(lightning, /extentLatKm/, 'latitude extent must be shown');
  assert.match(lightning, /extentLonKm/, 'longitude extent must be shown');
  assert.match(lightning, /meanEnergyJ/, 'mean energy must be shown');
  assert.match(lightning, /maxEnergyJ/, 'max energy must be shown');
});

check('Lightning is visible immediately and the extent figure is honestly labelled', () => {
  assert.match(lightning, /if \(open && !showLightning\) onShowLightning\(true\);/, 'opening the workspace must enable the map layer');
  assert.match(lightning, /not<\/span> official GOES/, 'extent density must be disclaimed as app-derived');
  assert.match(lightning, /official GOES\s*\n?\s*Flash Extent Density/, 'the disclaimer must name the official product');
  assert.match(lightning, /are different findings/, 'an unavailable feed must not read as "no storms"');
});

check('The panel density grid uses the same 0.1° binning as the map layer', () => {
  assert.match(lightning, /Math\.floor\(lat \/ 0\.1\)/, 'panel binning must match the map density cells');
  assert.match(radarMap, /Math\.floor\(lat \/ 0\.1\)/, 'map density binning reference');
});

check('Lightning workspace is mounted and reachable', () => {
  assert.match(page, /import \{ LightningWorkspace \} from '\.\.\/components\/LightningWorkspace';/, 'workspace must be imported');
  assert.match(page, /data-menu-lightning-workspace="true"/, 'workspace needs a menu entry point');
  assert.match(page, /<LightningWorkspace[\s\S]*?showLightning=\{showLightning\}/, 'workspace must receive the live layer state');
});

/* ------------------------------------------------------------------------- *
 * Parts 5 & 6 — control-surface and visual-polish contracts
 * ------------------------------------------------------------------------- */
check('No new surface uses an ad-hoc z-index', () => {
  for (const [name, source] of [['RadarWorkspace', workspace], ['LightningWorkspace', lightning]]) {
    const classes = [...source.matchAll(/className="[^"]*z-\[[^"]*"/g)].map((m) => m[0]);
    assert.equal(classes.length, 0, `${name} still hardcodes an arbitrary z-index`);
    assert.match(source, /PANEL_Z\.menu/, `${name} must use the shared panel stack token`);
  }
});

check('New surfaces keep a 10px minimum type size and no looping animation', () => {
  for (const [name, source] of [['RadarWorkspace', workspace], ['LightningWorkspace', lightning]]) {
    assert.doesNotMatch(source, /text-\[8px\]|text-\[9px\]/, `${name} uses sub-10px text`);
    assert.doesNotMatch(source, /animate-(pulse|spin|bounce|ping)/, `${name} uses a looping animation`);
  }
});

check('Workspace chrome is consistent (one border/width/header recipe)', () => {
  const border = /border-l border-slate-700 bg-\[#0b1220\]/g;
  assert.equal((workspace.match(border) || []).length, 1, 'Radar Workspace chrome must be declared once');
  assert.equal((lightning.match(border) || []).length, 1, 'Lightning Workspace must reuse the same chrome recipe');
  assert.match(workspace, /sm:w-\[min\(28rem,calc\(56vw-1rem\)\)\]/, 'Radar Workspace width must be viewport-clamped (Phase 29A panel trim)');
  assert.match(lightning, /sm:w-\[min\(28rem,calc\(56vw-1rem\)\)\]/, 'Lightning Workspace width must match');
});

check('The embedded control card flows in-panel instead of overlapping it', () => {
  assert.match(globals, /\[data-radar-workspace\] \[data-radar-controls-card\]\[data-embedded='true'\]/, 'embedded card must be neutralised in-flow');
  assert.match(globals, /position: static;/, 'embedded card must not stay absolutely positioned');
  assert.match(card, /data-embedded=\{embedded \? 'true' : 'false'\}/, 'the embedded state must be observable');
});

check('Panel separation is structural, not hand-placed', () => {
  // 4 expert panes are separated by the grid gap over a solid background, so
  // there is no per-pane border arithmetic that can desynchronise.
  assert.match(page, /grid h-full w-full gap-px bg-slate-800/, 'expert panes must separate by grid gap');
  assert.match(page, /md:grid-cols-2 md:grid-rows-2/, 'the 4-pane layout must be a 2x2 grid');
  assert.match(page, /flex-wrap items-center gap-2/, 'pane badges must wrap instead of overflowing a 1/4-height pane');
});

/* ------------------------------------------------------------------------- *
 * Verification wiring
 * ------------------------------------------------------------------------- */
check('the suite is registered in the verification chain', () => {
  assert.match(pkg.scripts['test:verify'], /test-phase21-workstation\.mjs/, 'Phase 21 suite must run with the others');
});

console.log(`Phase 21 workstation contract: ${checks} checks passed`);