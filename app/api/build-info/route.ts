import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Phase 37 Stage B — build identification and data feed health.
 *
 * Returns the application build identity (version, commit, build time) and a
 * quick health check for each major data feed. This satisfies the Phase 37
 * Section 2 P0 reliability requirements:
 *   - Application build identification
 *   - Visible version and commit information
 *   - Data feed health monitoring
 *   - Provider-specific diagnostics
 *
 * The build identity is injected at build time via next.config.mjs env vars
 * (NEXT_PUBLIC_APP_VERSION, NEXT_PUBLIC_BUILD_ID, NEXT_PUBLIC_BUILD_TIME).
 * Each feed health check is a lightweight HEAD/GET with a short timeout so a
 * single slow or dead upstream cannot hang the response.
 */

const BUILD_ID = process.env.NEXT_PUBLIC_BUILD_ID ?? 'unknown';
const BUILD_TIME = process.env.NEXT_PUBLIC_BUILD_TIME ?? 'unknown';
const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION ?? '1.0.0';

type FeedHealth = {
  name: string;
  status: 'ok' | 'degraded' | 'unavailable';
  statusCode: number | null;
  ms: number | null;
  error: string | null;
};

async function probeFeed(name: string, url: string, timeoutMs = 6000): Promise<FeedHealth> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const start = Date.now();
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: controller.signal,
    });
    clearTimeout(timer);
    const ms = Date.now() - start;
    if (!res.ok) {
      return { name, status: 'degraded', statusCode: res.status, ms, error: `HTTP ${res.status}` };
    }
    return { name, status: 'ok', statusCode: res.status, ms, error: null };
  } catch (err) {
    clearTimeout(timer);
    const ms = Date.now() - start;
    return {
      name,
      status: 'unavailable',
      statusCode: null,
      ms,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function GET() {
  const feeds: FeedHealth[] = await Promise.all([
    probeFeed('radar-level2', '/api/radar/level2/metrics'),
    probeFeed('cameras', '/api/cameras/regional'),
    probeFeed('alerts', '/api/alerts'),
    probeFeed('soundings', '/api/sounding/nearest?lat=35.23&lon=-97.46'),
    probeFeed('surface', '/api/surface/observations?lat=35.23&lon=-97.46'),
  ]);

  const overall =
    feeds.every((f) => f.status === 'ok')
      ? 'ok'
      : feeds.some((f) => f.status === 'ok')
        ? 'degraded'
        : 'unavailable';

  return NextResponse.json(
    {
      build: {
        version: APP_VERSION,
        commit: BUILD_ID,
        buildTime: BUILD_TIME,
      },
      overall,
      feeds,
      generatedAt: new Date().toISOString(),
    },
    {
      headers: { 'Cache-Control': 'no-store' },
    },
  );
}
