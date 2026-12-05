#!/usr/bin/env node
/** Reality check correction sprint contracts. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

const page = fs.readFileSync('app/page.tsx', 'utf8');

const compositeSourceModule = ts.transpileModule(
  fs.readFileSync('lib/radar/composite-sources.ts', 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 } }
).outputText;
const compositeModule = await import(`data:text/javascript;base64,${Buffer.from(compositeSourceModule).toString('base64')}`);
const compositeSources = compositeModule.COMPOSITE_SOURCES;

/* Footer must carry the requested verse. */
assert.match(page, /He sends forth the lightning with the rain and brings forth the wind from His storehouses\./, 'workstation footer must include the requested verse');
assert.match(page, /Psalm 135:7/, 'workstation footer must cite Psalm 135:7');
assert.doesNotMatch(page, /Weather data first\. Source-scoped, verified, and non-operational\./, 'old generic footer text must not remain on the workstation footer');

/* Workspace switches must not leave mode-specific panels open. */
assert.match(page, /setTab\(modeTab\);[\s\S]*?setOpenPanel\(null\);/, 'switching workspaces closes the previous mode-specific side panel');

/* Model switches must not strand users on an unavailable field when a verified field exists. */
assert.match(page, /function modelFieldForSelection\(/, 'model field fallback helper exists');
assert.match(page, /setModelField\(modelFieldForSelection\(id, modelField\)\)/, 'model selection uses the verified-field fallback helper');

/* Unavailable satellite products should not be silently selectable. */
assert.match(page, /disabled=\{!p\.available\}/, 'satellite product list disables unavailable products');
assert.match(page, /DATA UNAVAILABLE — \{activeSatDef\.unavailableReason/, 'satellite unavailable reason remains explicit');

/* Unavailable composite sources must not be presented as verified choices. */
assert.ok(Array.isArray(compositeSources) && compositeSources.length > 0, 'composite sources must be a real registry');
for (const source of compositeSources) {
  if (source.status === 'VERIFIED') {
    assert.ok(typeof source.url === 'string' && source.url.length > 0, `verified composite source ${source.id} must have a tile URL`);
  }
  if (source.status === 'UNAVAILABLE') {
    assert.equal(source.url, null, `unavailable composite source ${source.id} must not expose a tile URL`);
  }
}

console.log('PASS: Reality check and correction sprint contracts');