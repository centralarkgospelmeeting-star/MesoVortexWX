import { NextResponse } from 'next/server';
import { level2ReliabilitySnapshot } from '../../../../../lib/radar/level2-polar';

export const dynamic = 'force-dynamic';

/**
 * Phase 30B — read-only Level II feed health.
 *
 * Exposes the process-wide counters maintained by `loadVolume` so an operator
 * (or a support call) can distinguish an upstream outage from a local decode
 * failure. Counters reset when the server process restarts; there is no
 * persistence layer and no synthetic backfill.
 */
export async function GET() {
  return NextResponse.json(level2ReliabilitySnapshot(), {
    status: 200,
    headers: { 'Cache-Control': 'no-store' },
  });
}
