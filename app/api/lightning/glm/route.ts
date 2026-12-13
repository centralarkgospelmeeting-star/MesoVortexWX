import { NextResponse } from 'next/server';
import { spawn } from 'child_process';
import path from 'path';
import fs from 'fs';
import { normalizeGlmResponse } from '../../../../lib/lightning/glm-metrics';

export const dynamic = 'force-dynamic';

/**
 * Phase 30B lightning.
 *
 * Phase 30A fixed interpreter PATH lookup, but the decoder still needed a
 * Python interpreter with netCDF4 installed. That is an operator-managed venv,
 * so every deployment without one reported "GLM parser/runtime not available"
 * even though the app was otherwise healthy.
 *
 * The decoder is now `scripts/glm_fetch.mjs`, a self-contained Node program
 * that reads GLM-L2-LCFA HDF5/netCDF4 scans through the app's own `h5wasm`
 * dependency. It is spawned with the same Node binary that runs this route, so
 * there is no interpreter search and no Python dependency to provision.
 */
const SCRIPT = path.join(process.cwd(), 'scripts', 'glm_fetch.mjs');
const PARSE_TIMEOUT_MS = 45_000;
const MAX_STDOUT_BYTES = 8_000_000;

function unavailable(reason: string) {
  return {
    available: false,
    source: 'NOAA GOES-R GLM',
    reason: `DATA UNAVAILABLE - ${reason}`,
    features: { type: 'FeatureCollection', features: [] },
  };
}

function run(minutes: number): Promise<any> {
  return new Promise((resolve) => {
    if (!fs.existsSync(SCRIPT)) {
      resolve(unavailable('GLM decoder script missing'));
      return;
    }
    const child = spawn(process.execPath, [SCRIPT, String(minutes)], {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: process.env,
    });
    let out = '';
    let err = '';
    let settled = false;
    const finish = (payload: any) => {
      if (settled) return;
      settled = true;
      resolve(payload);
    };
    const timer = setTimeout(() => {
      try { child.kill('SIGKILL'); } catch { /* already exited */ }
      finish(unavailable('GLM decoder timed out after 45s'));
    }, PARSE_TIMEOUT_MS);

    child.stdout.on('data', (chunk) => {
      out += chunk.toString();
      if (out.length > MAX_STDOUT_BYTES) {
        try { child.kill('SIGKILL'); } catch { /* already exited */ }
        finish(unavailable('GLM decoder produced an oversized response'));
      }
    });
    child.stderr.on('data', (chunk) => { err += chunk.toString(); });
    child.on('error', (error) => {
      clearTimeout(timer);
      finish(unavailable(`GLM decoder could not start: ${error.message}`));
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      try {
        finish(JSON.parse(out));
      } catch {
        const detail = err.trim().split('\n').slice(-1)[0] || `exit code ${code}`;
        finish(unavailable(`GLM parse failed: ${detail.slice(0, 240)}`));
      }
    });
  });
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const requested = Number(searchParams.get('minutes') ?? 5);
  const minutes = Number.isFinite(requested) ? Math.max(1, Math.min(15, requested)) : 5;
  const data = await run(minutes);
  return NextResponse.json(normalizeGlmResponse(data, minutes), { status: 200, headers: { 'Cache-Control': 'no-store' } });
}
