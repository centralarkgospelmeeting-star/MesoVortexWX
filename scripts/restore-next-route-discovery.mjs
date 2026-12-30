/**
 * Restore unmodified Next.js app-route discovery in installed dependencies.
 *
 * Older builds patched node_modules/next/dist/build/index.js to exclude
 * `route.*` files from `collect-app-paths`. That silently removed every /api/*
 * handler from production builds while `next build` still exited 0.
 * Restoring the upstream pathnameFilter protects against stale/cached
 * node_modules layers on CI or Vercel.
 *
 * Safe and idempotent: no-ops when Next.js is unmodified.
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

export function restoreNextRouteDiscovery() {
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
