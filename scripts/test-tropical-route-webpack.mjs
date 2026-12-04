#!/usr/bin/env node
/**
 * Tropical route webpack sanity check.
 *
 * Guards against the two plausible source causes of the observed runtime
 * error "Cannot find module './9161.js": a broken/local import inside the
 * route and a hard-coded webpack chunk id. Production trace chunk links are
 * checked when a production `route.js.nft.json` is present.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const routeSourcePath = path.join('app', 'api', 'tropical', 'cyclones', 'route.ts');
const builtRoutePath = path.join('.next', 'server', 'app', 'api', 'tropical', 'cyclones', 'route.js');
const tracePath = `${builtRoutePath}.nft.json`;

const routeSource = fs.readFileSync(routeSourcePath, 'utf8');

// The route is intentionally self-contained; a lazy/local import is the kind of
// change that can produce a server chunk requirement the runtime cannot serve.
assert.match(routeSource, /^import \{ NextResponse \} from 'next\/server';$/m, 'route imports NextResponse from next/server');
assert.doesNotMatch(routeSource, /import\(/, 'route must not contain dynamic imports');
assert.doesNotMatch(routeSource, /require\(/, 'route must not contain CommonJS require calls');
assert.doesNotMatch(routeSource, /9161/, 'route must not reference a webpack chunk id');

if (!fs.existsSync(builtRoutePath) || !fs.existsSync(tracePath)) {
  console.log('SKIP: tropical route production trace not present');
  process.exit(0);
}

const builtRoute = fs.readFileSync(builtRoutePath, 'utf8');
assert.doesNotMatch(builtRoute, /9161/, 'built tropical route must not require chunk 9161');

const trace = JSON.parse(fs.readFileSync(tracePath, 'utf8'));
const chunkIds = new Set();
const startup = /\.X\(0,\[([^\]]+)\]/.exec(builtRoute);
if (startup) {
  for (const id of startup[1].split(',')) {
    const trimmed = id.trim();
    if (trimmed) chunkIds.add(trimmed);
  }
}
for (const file of trace.files || []) {
  const match = /(?:^|\/)chunks\/([^/]+)\.js$/.exec(file);
  if (match) chunkIds.add(match[1]);
}

assert.ok(chunkIds.size > 0, 'built tropical route must declare webpack chunks');
for (const id of chunkIds) {
  assert.ok(fs.existsSync(path.join('.next', 'server', 'chunks', `${id}.js`)), `missing webpack chunk ${id}.js`);
}

console.log(`PASS: tropical route webpack sanity (${chunkIds.size} built chunk refs)`);