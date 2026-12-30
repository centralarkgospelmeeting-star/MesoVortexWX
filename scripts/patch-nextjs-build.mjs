/**
 * P0 API recovery — guarantee unmodified Next.js route discovery.
 *
 * Compatibility entry point for postinstall/prebuild. The actual restore logic
 * lives in scripts/restore-next-route-discovery.mjs so next.config.mjs can also
 * invoke it at build time (Vercel may bypass npm lifecycle scripts).
 */

import { restoreNextRouteDiscovery } from './restore-next-route-discovery.mjs';

const repaired = restoreNextRouteDiscovery();
console.log(
  repaired > 0
    ? `[next-build] repaired ${repaired} file(s); API route handlers are preserved.`
    : '[next-build] upstream route discovery intact; no node_modules patch required.',
);
