/**
 * Phase 37B Stage B — Service worker build generator.
 *
 * Generates public/service-worker.js from public/service-worker.template.js,
 * injecting the build ID (git commit short hash) and build time. The service
 * worker uses the build ID as part of its cache name so that a new deployment
 * always gets a fresh cache, and old caches are purged on activate.
 *
 * This guarantees that a user never runs a stale application shell after a
 * verified new deployment, while still preserving user preferences (which are
 * stored in localStorage, not in the cache).
 */

import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

let commit = 'unknown';
try {
  commit = execSync('git rev-parse --short HEAD', { stdio: ['pipe', 'pipe', 'ignore'] })
    .toString()
    .trim();
} catch {
  /* git not available in this environment */
}

const buildTime = new Date().toISOString();
const cacheName = `mesovortexwx-shell-v5-${commit}`;

const template = readFileSync('public/service-worker.template.js', 'utf8');

const output = template
  .replace(/{{BUILD_ID}}/g, commit)
  .replace(/{{CACHE_NAME}}/g, JSON.stringify(cacheName))
  .replace(/{{BUILD_TIME}}/g, JSON.stringify(buildTime));

writeFileSync('public/service-worker.js', output);

console.log(`Generated public/service-worker.js (cache=${cacheName}, buildTime=${buildTime})`);
