#!/usr/bin/env node
/** Phase 4E workstation quality audit: one place per control, predictable escape paths. */
import assert from 'node:assert/strict';
import fs from 'node:fs';

const page = fs.readFileSync('app/page.tsx', 'utf8');
const alertSettings = fs.readFileSync('components/AlertSettingsPanel.tsx', 'utf8');
const surfacePanel = fs.readFileSync('components/surface/SurfaceLayersPanel.tsx', 'utf8');

// Menu is grouped by task, not one flat list of raw state keys.
assert.match(page, /const MENU_GROUPS/, 'menu must be grouped by task');
// Phase 21C regrouped the menu: 'Workspaces'/'Data & settings' became 'Weather'/'Tools & settings'.
for (const group of ['Weather', 'Observations', 'Alerts & reports', 'Tools & settings']) {
  assert.ok(page.includes(group), `menu group missing: ${group}`);
}
assert.match(page, /MENU_GROUPS\.map/, 'menu renders from the grouped definition');
assert.doesNotMatch(page, /\['Weather','Weather'\]/, 'flat duplicate-label menu list must be removed');

// Panels show a human title and one predictable close path.
assert.match(page, /const PANEL_LABELS/, 'panel titles must be human-readable');
assert.match(page, /PANEL_LABELS\[openPanel\] \?\? openPanel/, 'panel header must use the friendly title');
assert.match(page, /event\.key !== 'Escape'[\s\S]{0,900}setMenuOpen\(false\)[\s\S]{0,900}setOpenPanel\(null\)/, 'Escape closes menu, warning card, then panel');

// One owner per control: pane layout lives in the toolbar, alert policy lives in Alert Settings.
assert.doesNotMatch(page, /Enable Expert Mode|Enable Triple View|Enable Quad View/, 'settings must not duplicate pane layout controls');
// Phase 21: expert gained a 2/3/4-pane picker, so the pointer text names it.
assert.match(page, /Pane layout \(Expert 2\/3\/4 panes, Quad\) is controlled from the top toolbar/, 'settings must point to the single pane control');
assert.doesNotMatch(page, /warningVoiceEnabled|warningVoicePack/, 'legacy second voice path must be removed');
assert.match(page, /Open Alert Settings →/, 'settings must point to the canonical alert settings surface');

// Alert Settings is a real modal: Escape closes, destructive reset is confirmed,
// and speech has one toggle in the Spoken Alerts section.
assert.match(alertSettings, /event\.key === 'Escape'[\s\S]{0,40}onClose\(\)/, 'alert settings closes on Escape');
assert.match(alertSettings, /window\.confirm\('Reset every alert setting/, 'reset all must confirm');
assert.match(alertSettings, /Restore Default Alert Sounds/, 'sound restore control remains');
assert.equal((alertSettings.match(/setSpeech\(\{\s*enabled:/g) || []).length, 1, 'speech enable must have a single control');
assert.match(alertSettings, /Alert voice \(default: deep, calm, authoritative\)/, 'voice control stays in Spoken Alerts');
assert.match(alertSettings, /Fallback map colors \(advanced\)/, 'legacy colors must be clearly labeled and collapsed');

// Composite source details are informative and selectable, and no longer auto-open.
assert.match(page, /Source details/, 'composite details control has a clear label');
assert.doesNotMatch(page, /setCompositeOptionsExpanded\(true\)/, 'composite details must not auto-open on mode switch');
assert.match(page, /disabled=\{!verified\}[\s\S]{0,120}onClick=\{\(\) => setCompositeSource\(s\.id\)\}/, 'verified composite sources are selectable from details');

// Observation controls state their meaning and translate layer ids.
assert.doesNotMatch(surfacePanel, /masterEnabled \? 'All supported observation networks' : 'All supported observation networks'/, 'master toggle must not show identical text for on and off');
assert.match(surfacePanel, /All verified networks plot together/, 'master-on meaning is explicit');
assert.match(surfacePanel, /Off — no observation networks/, 'master-off meaning is explicit');
assert.match(surfacePanel, /SURFACE_LAYERS\.find\(\(l\) => l\.id === layer\)\?\.name/, 'error rows use the layer name');

console.log('PASS: Phase 4E workstation quality audit contracts');
