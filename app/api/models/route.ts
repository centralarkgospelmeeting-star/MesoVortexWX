import { NextResponse } from 'next/server';
import { modelCapabilityMatrix, type ModelCapabilityRow } from '../../../lib/model-capability-matrix';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Phase 37 Stage C — Forecast model capability API.
 *
 * Returns the model capability matrix from lib/model-capability-matrix.ts,
 * which is derived from lib/model-registry.ts. Each row reports:
 *   - status: IMPLEMENTED / PARTIAL / UNAVAILABLE
 *   - rawStatus: READY_NOW / NEEDS_SOURCE / RESTRICTED / NOT_FEASIBLE
 *   - implementedFields / totalFields: how many fields are verified vs total
 *   - source, forecastRange, updateFrequency, note
 *
 * No model is ever marked READY at the model level unless every field is
 * verified; entries with missing fields are PARTIAL or UNAVAILABLE and must
 * not be rendered as though data exists.
 */

export async function GET() {
  const matrix: ModelCapabilityRow[] = modelCapabilityMatrix();

  return NextResponse.json(
    {
      models: matrix,
      generatedAt: new Date().toISOString(),
      summary: {
        total: matrix.length,
        implemented: matrix.filter((m) => m.status === 'IMPLEMENTED').length,
        partial: matrix.filter((m) => m.status === 'PARTIAL').length,
        unavailable: matrix.filter((m) => m.status === 'UNAVAILABLE').length,
      },
    },
    {
      headers: { 'Cache-Control': 'public, max-age=300, stale-while-revalidate=600' },
    },
  );
}
