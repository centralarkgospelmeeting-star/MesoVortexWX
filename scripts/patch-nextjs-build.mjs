/**
 * Phase 42J / P0 API recovery — no Next.js internals are patched.
 *
 * Historically this script modified node_modules/next to exclude `route.*`
 * files from Next.js's app-path discovery. That broke every /api/* handler in
 * production builds (Vercel returned 404 for all 81 API routes) while `next
 * build` still exited successfully.
 *
 * Next.js 14 discovers both `page.*` and `route.*` via `isAppRouterPage()`;
 * route handlers MUST remain in `collect-app-paths`. The server chunkFilename
 * requirement is handled through the supported `webpack` hook in
 * next.config.mjs instead of editing node_modules/next/dist/build/webpack-config.js.
 *
 * Kept as a postinstall no-op so existing tooling and CI commands continue to
 * work without mutating installed dependencies.
 */

console.log('[next-build] Using unmodified Next.js route discovery and next.config.mjs webpack configuration.');
