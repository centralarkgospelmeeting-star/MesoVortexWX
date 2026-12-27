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
 *      Next.js's recursiveReadDir during build, causing isPageStatic
 *      to try loading them as pages and failing with "Cannot find
 *      module for page" errors. Fix: exclude route.* files from the
 *      recursiveReadDir pathname filter in build/index.js.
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

// Patch 1: Exclude route.ts files from recursiveReadDir in build/index.js
// Route handlers are API endpoints, not pages — exclude from static page
// collection to prevent "Cannot find module for page" build errors.
const buildIndex = path.join(NEXT_ROOT, 'dist/build/index.js');
const routeSearch = `pathnameFilter: (absolutePath)=>validFileMatcher.isAppRouterPage(absolutePath) || // For now we only collect the root /not-found page in the app
                            // directory as the 404 fallback
                            validFileMatcher.isRootNotFound(absolutePath),`;

const routeReplace = `pathnameFilter: (absolutePath)=>{
    // Route handlers are API endpoints, not pages — exclude from static page
    // collection to prevent "Cannot find module for page" build errors.
    if (/(^|[\\\\/])route\\.[^/]+$/.test(absolutePath)) return false;
    return validFileMatcher.isAppRouterPage(absolutePath) || // For now we only collect the root /not-found page in the app
                            // directory as the 404 fallback
                            validFileMatcher.isRootNotFound(absolutePath);
  },`;

patchFile(buildIndex, routeSearch, routeReplace, 'build/index.js: exclude route handlers from static page collection');

// Patch 2: Set server chunkFilename to chunks/[name].js
const webpackConfig = path.join(NEXT_ROOT, 'dist/build/webpack-config.js');
const chunkSearch = `chunkFilename: isNodeOrEdgeCompilation ? "[name].js" :`;
const chunkReplace = `chunkFilename: isNodeOrEdgeCompilation ? "chunks/[name].js" :`;

patchFile(webpackConfig, chunkSearch, chunkReplace, 'webpack-config.js: server chunkFilename to chunks/[name].js');

console.log('Next.js build reliability patches complete.');
