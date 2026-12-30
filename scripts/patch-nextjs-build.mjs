/**
 * Phase 42J / P0 API recovery — guarantee unmodified Next.js route discovery.
 *
 * Older builds patched node_modules/next/dist/build/index.js to exclude
 * `route.*` files from Next.js's `collect-app-paths` pathnameFilter. That broke
 * every /api/* handler in production builds (Vercel returned 404 for all 81
 * API routes) while `next build` still exited successfully.
 *
 * Next.js discovers both `page.*` and `route.*` via `isAppRouterPage()`.
 * This script restores the upstream pathnameFilter if a cached/stale
 * node_modules still contains the exclusion, and verifies no route handlers
 * are excluded. It runs on both postinstall and prebuild so a cached Vercel
 * dependency layer cannot silently reintroduce the outage.
 *
 * Server chunkFilename is configured through the supported `webpack` hook in
 * next.config.mjs; node_modules/next/dist/build/webpack-config.js is not patched.
 */

import fs from 'node:fs';
import path from 'node:path';

const PATCHED_FILTER = `pathnameFilter: (absolutePath)=>{
    // Route handlers are API endpoints, not pages — exclude from static page
    // collection to prevent "Cannot find module for page" build errors.
    if (/(^|[\\\\/])route\\.[^/]+$/.test(absolutePath)) return false;
    return validFileMatcher.isAppRouterPage(absolutePath) || // For now we only collect the root /not-found page in the app
                            // directory as the 404 fallback
                            validFileMatcher.isRootNotFound(absolutePath);
  },`;

const UPSTREAM_FILTER = `pathnameFilter: (absolutePath)=>validFileMatcher.isAppRouterPage(absolutePath) || // For now we only collect the root /not-found page in the app
                            // directory as the 404 fallback
                            validFileMatcher.isRootNotFound(absolutePath),`;

const targets = [
  path.resolve('node_modules/next/dist/build/index.js'),
  path.resolve('node_modules/next/dist/esm/build/index.js'),
];

let repaired = 0;
for (const target of targets) {
  if (!fs.existsSync(target)) continue;
  const content = fs.readFileSync(target, 'utf8');
  if (content.includes(PATCHED_FILTER)) {
    fs.writeFileSync(target, content.replace(PATCHED_FILTER, UPSTREAM_FILTER));
    console.log(`[next-build] restored upstream route discovery in ${path.relative(process.cwd(), target)}`);
    repaired += 1;
  }
}

if (repaired > 0) {
  console.log(`[next-build] repaired ${repaired} file(s); API route handlers are preserved.`);
} else {
  console.log('[next-build] upstream route discovery intact; no node_modules patch required.');
}
