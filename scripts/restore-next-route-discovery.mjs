/**
 * Restore unmodified Next.js app-route discovery in installed dependencies.
 *
 * Two historical postinstall patches excluded `route.*` files from Next.js
 * discovery (first in server/lib/find-page-file.js's isAppRouterPage(), later
 * in build/index.js's collect-app-paths pathnameFilter). Either patch silently
 * removes every /api/* handler from production builds while `next build` still
 * exits 0. Cached/stale node_modules layers on Vercel or CI can retain them.
 *
 * This module restores the upstream logic in all four locations. It is
 * idempotent and a no-op on unmodified Next.js installations.
 */

import fs from 'node:fs';
import path from 'node:path';

const PATCHES = [
  {
    file: 'node_modules/next/dist/build/index.js',
    patched: `pathnameFilter: (absolutePath)=>{
    // Route handlers are API endpoints, not pages — exclude from static page
    // collection to prevent "Cannot find module for page" build errors.
    if (/(^|[\\\\/])route\\.[^/]+$/.test(absolutePath)) return false;
    return validFileMatcher.isAppRouterPage(absolutePath) || // For now we only collect the root /not-found page in the app
                            // directory as the 404 fallback
                            validFileMatcher.isRootNotFound(absolutePath);
  },`,
    upstream: `pathnameFilter: (absolutePath)=>validFileMatcher.isAppRouterPage(absolutePath) || // For now we only collect the root /not-found page in the app
                            // directory as the 404 fallback
                            validFileMatcher.isRootNotFound(absolutePath),`,
  },
  {
    file: 'node_modules/next/dist/esm/build/index.js',
    patched: `pathnameFilter: (absolutePath)=>{
    // Route handlers are API endpoints, not pages — exclude from static page
    // collection to prevent "Cannot find module for page" build errors.
    if (/(^|[\\\\/])route\\.[^/]+$/.test(absolutePath)) return false;
    return validFileMatcher.isAppRouterPage(absolutePath) || // For now we only collect the root /not-found page in the app
                            // directory as the 404 fallback
                            validFileMatcher.isRootNotFound(absolutePath);
  },`,
    upstream: `pathnameFilter: (absolutePath)=>validFileMatcher.isAppRouterPage(absolutePath) || // For now we only collect the root /not-found page in the app
                            // directory as the 404 fallback
                            validFileMatcher.isRootNotFound(absolutePath),`,
  },
  {
    file: 'node_modules/next/dist/server/lib/find-page-file.js',
    patched: `    function isAppRouterPage(filePath) {
        // Route handlers are API endpoints, not pages — exclude from page collection
        // to prevent Next.js build from trying to collect page data for API routes
        if (/(^|[\\\\/])route\\.[^/]+$/.test(filePath)) return false;
        return leafOnlyPageFileRegex.test(filePath) || isMetadataFile(filePath);
    }`,
    upstream: `    function isAppRouterPage(filePath) {
        return leafOnlyPageFileRegex.test(filePath) || isMetadataFile(filePath);
    }`,
  },
  {
    file: 'node_modules/next/dist/esm/server/lib/find-page-file.js',
    patched: `    function isAppRouterPage(filePath) {
        // Route handlers are API endpoints, not pages — exclude from page collection
        // to prevent Next.js build from trying to collect page data for API routes
        if (/(^|[\\\\/])route\\.[^/]+$/.test(filePath)) return false;
        return leafOnlyPageFileRegex.test(filePath) || isMetadataFile(filePath);
    }`,
    upstream: `    function isAppRouterPage(filePath) {
        return leafOnlyPageFileRegex.test(filePath) || isMetadataFile(filePath);
    }`,
  },
];

export function restoreNextRouteDiscovery() {
  let repaired = 0;
  for (const { file, patched, upstream } of PATCHES) {
    const target = path.resolve(file);
    if (!fs.existsSync(target)) continue;
    const content = fs.readFileSync(target, 'utf8');
    if (content.includes(patched)) {
      fs.writeFileSync(target, content.replace(patched, upstream));
      console.log(`[next-build] restored upstream route discovery in ${file}`);
      repaired += 1;
    }
  }
  return repaired;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const count = restoreNextRouteDiscovery();
  console.log(
    count > 0
      ? `[next-build] repaired ${count} file(s); API route handlers are preserved.`
      : '[next-build] upstream route discovery intact; no node_modules patch required.',
  );
}
