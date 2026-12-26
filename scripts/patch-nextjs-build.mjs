/**
 * Phase 42J Priority 1 — Reproducible Next.js build patches.
 *
 * Applies fixes to node_modules/next that are required for a clean
 * production build of MesoVortexWX. Runs as a postinstall script so
 * that `npm ci` followed by `npm run build` works without manual
 * dependency modifications.
 *
 * Two issues fixed:
 *   1. Route handlers (route.ts) under app/ are collected as pages by
 *      Next.js's isAppRouterPage(), causing "Cannot find module for page"
 *      errors during build. Fix: exclude route.* files from page collection.
 *   2. Server-side webpack chunkFilename is "[name].js" but chunks are
 *      output to the chunks/ subdirectory, causing MODULE_NOT_FOUND for
 *      async chunks at runtime. Fix: set chunkFilename to "chunks/[name].js".
 */

import fs from 'node:fs';
import path from 'node:path';

const NEXT_ROOT = path.resolve('node_modules/next');

function patchFile(filePath, search, replace, description) {
  if (!fs.existsSync(filePath)) {
    console.warn(`  [skip] ${filePath} not found`);
    return false;
  }
  let content = fs.readFileSync(filePath, 'utf8');
  if (content.includes(search)) {
    content = content.replace(search, replace);
    fs.writeFileSync(filePath, content);
    console.log(`  [patched] ${description}`);
    return true;
  } else if (content.includes(replace)) {
    console.log(`  [ok] ${description} (already applied)`);
    return true;
  } else {
    console.warn(`  [warn] ${description}: search pattern not found`);
    return false;
  }
}

console.log('Applying Next.js build reliability patches...');

// Patch 1: Exclude route.ts files from isAppRouterPage in both ESM and CJS builds
const esmFindPageFile = path.join(NEXT_ROOT, 'dist/esm/server/lib/find-page-file.js');
const cjsFindPageFile = path.join(NEXT_ROOT, 'dist/server/lib/find-page-file.js');

const routeSearch = `    function isAppRouterPage(filePath) {
        return leafOnlyPageFileRegex.test(filePath) || isMetadataFile(filePath);
    }`;

const routeReplace = `    function isAppRouterPage(filePath) {
        // Route handlers are API endpoints, not pages — exclude from page collection
        // to prevent Next.js build from trying to collect page data for API routes
        if (/(^|[\\\\/])route\\.[^/]+$/.test(filePath)) return false;
        return leafOnlyPageFileRegex.test(filePath) || isMetadataFile(filePath);
    }`;

patchFile(esmFindPageFile, routeSearch, routeReplace, 'find-page-file.js (ESM): exclude route handlers from page collection');
patchFile(cjsFindPageFile, routeSearch, routeReplace, 'find-page-file.js (CJS): exclude route handlers from page collection');

// Patch 2: Set server chunkFilename to chunks/[name].js
const webpackConfig = path.join(NEXT_ROOT, 'dist/build/webpack-config.js');
const chunkSearch = `chunkFilename: isNodeOrEdgeCompilation ? "[name].js" :`;
const chunkReplace = `chunkFilename: isNodeOrEdgeCompilation ? "chunks/[name].js" :`;

patchFile(webpackConfig, chunkSearch, chunkReplace, 'webpack-config.js: server chunkFilename to chunks/[name].js');

console.log('Next.js build reliability patches complete.');
