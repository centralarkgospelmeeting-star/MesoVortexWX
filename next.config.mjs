import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

let commit = 'unknown';
try {
  commit = execSync('git rev-parse --short HEAD', { stdio: ['pipe', 'pipe', 'ignore'] })
    .toString()
    .trim();
} catch {
  /* git not available in this environment */
}

let version = '1.0.0';
try {
  version = JSON.parse(readFileSync('package.json', 'utf8')).version ?? '1.0.0';
} catch {
  /* package.json not readable */
}

const buildTime = new Date().toISOString();

/**
 * Phase 37 Stage B — build identification.
 *
 * Injects build identity as client-accessible env vars so the about page and
 * /api/build-info can display version, commit, and build time without a
 * runtime server round-trip. Values are inlined at build time.
 */
export default {
  reactStrictMode: true,
  output: 'standalone',
  images: {
    remotePatterns: [{ protocol: 'https', hostname: '**' }],
  },
  env: {
    NEXT_PUBLIC_APP_VERSION: version,
    NEXT_PUBLIC_BUILD_ID: commit,
    NEXT_PUBLIC_BUILD_TIME: buildTime,
  },
  webpack: (config, { isServer }) => {
    // Fix chunk filename so server runtime can resolve async chunks
    // placed in the chunks/ subdirectory (Next.js 14.2.15 + standalone output)
    if (isServer) {
      config.output.chunkFilename = 'chunks/[id].js';
    }
    return config;
  },
};
