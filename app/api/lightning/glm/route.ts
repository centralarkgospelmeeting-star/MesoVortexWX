import { NextResponse } from 'next/server';
import { spawn } from 'child_process';
import path from 'path';
import fs from 'fs';
import { normalizeGlmResponse } from '../../../../lib/lightning/glm-metrics';

export const dynamic = 'force-dynamic';

/**
 * Phase 18D lightning verification.
 *
 * The interpreter used to be a hard-coded absolute path that existed only on
 * the machine that built the venv, so on any other deployment the route failed
 * open with "GLM parser/runtime not available" — and because lightning is one
 * of the default-on layers, operators saw a permanently unavailable layer.
 *
 * The interpreter is now resolved from the environment, in order:
 *   1. GLM_PYTHON         - explicit interpreter for this deployment
 *   2. GLM_PYTHON_BASE    - a venv *directory* (its bin/python is used)
 *   3. the historical build-machine path (harmless: still checked, not used)
 * A working interpreter is verified to exist before it is spawned, so a
 * deployment without one still fails fast and honestly.
 */
const GLM_PYTHON_CANDIDATES: string[] = [
  process.env.GLM_PYTHON || '',
  process.env.GLM_PYTHON_BASE ? path.join(process.env.GLM_PYTHON_BASE, 'bin', 'python') : '',
  'python3',
].filter((value) => value.length > 0);

function resolvePython(): string | null {
  for (const candidate of GLM_PYTHON_CANDIDATES) {
    try {
      if (candidate.includes('/')) {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
      } else {
        // Phase 30A reliability: bare names ('python3') are never found by a
        // cwd-relative existsSync — search PATH like a shell would.
        for (const dir of (process.env.PATH || '').split(path.delimiter)) {
          const full = path.join(dir, candidate);
          if (fs.existsSync(full) && fs.statSync(full).isFile()) return full;
        }
      }
    } catch {
      // A candidate may be unreadable; try the next one.
    }
  }
  return null;
}

let resolvedPython: string | null | undefined;

function glmPython(): string | null {
  if (resolvedPython === undefined) resolvedPython = resolvePython();
  return resolvedPython;
}

const SCRIPT = path.join(process.cwd(), 'scripts', 'glm_fetch.py');

function run(minutes: number): Promise<any> {
  return new Promise((resolve) => {
    const py = glmPython();
    if (!py || !fs.existsSync(SCRIPT)) {
      resolve({ available: false, source: 'NOAA GOES-R GLM', reason: 'DATA UNAVAILABLE - GLM parser/runtime not available', features: { type: 'FeatureCollection', features: [] } });
      return;
    }
    const child = spawn(py, [SCRIPT, String(minutes)], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = ''; let err = '';
    const timer = setTimeout(() => { try { child.kill('SIGKILL'); } catch {} }, 45000);
    child.stdout.on('data', (d) => { out += d.toString(); if (out.length > 5_000_000) { try { child.kill('SIGKILL'); } catch {} } });
    child.stderr.on('data', (d) => { err += d.toString(); });
    child.on('close', () => {
      clearTimeout(timer);
      try {
        const parsed = JSON.parse(out);
        resolve(parsed);
      } catch {
        resolve({ available: false, source: 'NOAA GOES-R GLM', reason: `DATA UNAVAILABLE - GLM parse failed${err ? ': ' + err.slice(0,200) : ''}`, features: { type: 'FeatureCollection', features: [] } });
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
