/**
 * Restore unmodified Next.js app-route discovery in installed dependencies.
 *
 * Two historical postinstall patches excluded `route.*` files from Next.js
 * discovery (first in server/lib/find-page-file.js's isAppRouterPage(), later
 * in build/index.js's collect-app-paths pathnameFilter). Either patch silently
 * removes every /api/* handler from production builds while `next build` still
 * exits 0. Cached/stale node_modules layers on Vercel or CI can retain them.
 *
 * This module strips that exclusion from all four locations. It deliberately
 * uses escaping-agnostic pattern matching: the previous exact-string matcher
 * failed silently (reporting "intact") whenever the guard line's regex escaping
 * or the comment wording drifted from the hard-coded literal, leaving API routes
 * stripped from the build. Matching on the stable comment text and the
 * `if (/<regex>/.test(x)) return false;` shape — without reproducing the guard's
 * internal escaping — is robust to those drifts. Idempotent; no-op on unmodified
 * Next.js installations.
 */

import fs from 'node:fs';
import path from 'node:path';

const FILES = [
  'node_modules/next/dist/build/index.js',
  'node_modules/next/dist/esm/build/index.js',
  'node_modules/next/dist/server/lib/find-page-file.js',
  'node_modules/next/dist/esm/server/lib/find-page-file.js',
];

// The two-line comment block that introduces the exclusion guard. The first line
// is matched on its stable prefix; the optional second line absorbs the wrapped
// continuation. Em-dashes / wording after the prefix are irrelevant.
const EXCLUSION_COMMENTS =
  /[ \t]*\/\/ Route handlers are API endpoints[^\n]*\n(?:[ \t]*\/\/ [^\n]*\n)?/g;

// The exclusion guard itself, e.g.
//   if (/(^|[\/])route\.[^/]+$/.test(filePath)) return false;      (find-page-file)
//   if (/(^|[\/])route\.[^/]+$/.test(absolutePath)) return false;  (build/index)
// The internal regex literal is matched loosely (`[^\n]*?`) so backslash-escaping
// differences cannot defeat the removal. It must end in `.test(<path>)) return
// false;` on a single line, which is specific to this patch.
const EXCLUSION_GUARD =
  /[ \t]*if \(\/[^\n]*?\/\.test\((?:filePath|absolutePath)\)\) return false;\n/g;

export function restoreNextRouteDiscovery() {
  let repaired = 0;
  for (const file of FILES) {
    const target = path.resolve(file);
    if (!fs.existsSync(target)) continue;
    const original = fs.readFileSync(target, 'utf8');
    let content = original.replace(EXCLUSION_COMMENTS, '').replace(EXCLUSION_GUARD, '');
    if (content !== original) {
      fs.writeFileSync(target, content);
      repaired += 1;
      console.log(`[next-build] removed route-exclusion patch from ${file}`);
    }
  }
  return repaired;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)
) {
  const count = restoreNextRouteDiscovery();
  console.log(
    count > 0
      ? `[next-build] repaired ${count} file(s); API route handlers are preserved.`
      : '[next-build] upstream route discovery intact; no node_modules patch required.',
  );
}