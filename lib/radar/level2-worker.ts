/**
 * Phase 21D — Level II decode pipeline.
 *
 * The measured problem: `new Level2Radar(buffer)` is a synchronous decode of a
 * 3-50 MB scan and runs on the request thread, so one decode froze the entire
 * server (measured: the home page took > 60 s while a single volume decoded,
 * and a MesoAI analysis blocked for > 110 s).
 *
 * Measured on the production build (KLZK, 2.84 MB scan, 9 sweeps, 6480 radials,
 * 32.6M gate values):
 *
 *   S3 key listing                  0.42 s
 *   scan download                   0.52 s
 *   decode (worker thread)          5.27 s   ← main thread stayed responsive
 *   pack to binary (worker)         ~1.0 s   ← also off-thread
 *   transfer to main thread           ~0 s    ← zero-copy, no clone
 *   main-thread ticks during decode 69      ← the event loop was alive
 *
 * So the decode moves into one long-lived worker thread. The worker decodes and
 * packs into flat typed arrays, which are *transferred* (not cloned), and the
 * main thread wraps those arrays in the exact object shape the renderer already
 * consumes — lazily, so nothing is materialised up front and the event loop
 * keeps ticking while tiles render.
 *
 * If a worker cannot be started (a restricted runtime), the caller falls back to
 * the synchronous decode. Honesty and behaviour are unchanged either way: the
 * same decoded values reach the renderer.
 */

/** Moment codes the worker packs, in the order the renderer expects. */
const MOMENTS = ['reflect', 'rho', 'zdr', 'phi', 'spectrum', 'velocity'] as const;
export type PackedMomentCode = (typeof MOMENTS)[number];

export type PackedMoment = {
  /** Flat gate values for every radial, radial-major. */
  values: Float32Array;
  /** Gate count per radial. */
  gateCount: Int32Array;
  /** Gate size (km) per radial. */
  gateSize: Float32Array;
  /** First gate range (km) per radial. */
  firstGate: Float32Array;
  /** Radials that actually carry this moment. */
  present: Int32Array;
};

export type PackedVolume = {
  time: string;
  sweeps: number;
  radialsPerSweep: Int32Array;
  azimuth: Float32Array;
  elevationAngle: Float32Array;
  /**
   * Phase 22: mean elevation angle per sweep, computed in the worker.
   *
   * `lib/radar/level2-polar.ts` used to materialise every radial of every sweep
   * only to average the elevation angles and choose the nearest sweep. On a
   * 12-sweep volume that is ~6,500 wrapper objects per product/tilt before the
   * first tile can render. The worker already walks every radial, so it emits
   * the mean here and the renderer materialises only the chosen sweep.
   */
  sweepMeanElevation: Float32Array;
  /** Top-level Nyquist if the decoder exposes it (message type 1), in m/s. */
  nyquist: Float32Array;
  /**
   * Raw RAD-block Nyquist in hundredths of m/s (message type 31 stores the
   * short unconverted). Kept separately so the velocity dealiasing in
   * `lib/radar/storm-analysis.ts` keeps its documented /100 contract.
   */
  nyquistRaw: Float32Array;
  moments: Record<PackedMomentCode, PackedMoment>;
};

/**
 * Worker source, created with `{ eval: true }` so it needs no file on disk and
 * therefore works identically under `next start` and a standalone build.
 *
 * It requires only `nexrad-level-2-data`, which resolves from the server's own
 * module path in both deployment modes.
 */
export const LEVEL2_WORKER_SOURCE = `
const { parentPort } = require('worker_threads');
const { Level2Radar } = require('nexrad-level-2-data');

const MOMENTS = ['reflect', 'rho', 'zdr', 'phi', 'spectrum', 'velocity'];

function readMoment(record, key) {
  const value = record[key];
  if (value == null) return null;
  if (Array.isArray(value)) return { moment_data: value, gate_size: 0.25, gate_count: value.length, first_gate: 2.125 };
  if (typeof value === 'function') {
    try { const called = value(); if (Array.isArray(called)) return { moment_data: called, gate_size: 0.25, gate_count: called.length, first_gate: 2.125 }; } catch (error) { return null; }
    return null;
  }
  if (Array.isArray(value.moment_data)) return value;
  return null;
}

parentPort.on('message', (message) => {
  const started = Date.now();
  try {
    const buffer = Buffer.from(message.arrayBuffer);
    const volume = new Level2Radar(buffer, { logger: false });
    const elevations = volume.listElevations();
    if (!elevations.length) throw new Error('Downloaded Level II volume contains no radar elevations');

    // First pass: count radials and gates per moment so the flat arrays can be
    // allocated once, without repeated growth.
    const sweeps = elevations.length;
    const perSweep = new Array(sweeps).fill(0);
    const present = {};
    const gateTotals = {};
    for (const code of MOMENTS) { present[code] = new Array(sweeps).fill(0); gateTotals[code] = 0; }
    for (let s = 0; s < sweeps; s++) {
      let count = 0;
      for (const item of volume.data[elevations[s]] || []) {
        const record = item && item.record;
        if (!record) continue;
        count += 1;
        for (const code of MOMENTS) {
          const moment = readMoment(record, code);
          if (moment) { present[code][s] += 1; gateTotals[code] += moment.moment_data.length; }
        }
      }
      perSweep[s] = count;
    }

    const total = perSweep.reduce((a, b) => a + b, 0);
    const azimuth = new Float32Array(total);
    const elevationAngle = new Float32Array(total);
    const nyquist = new Float32Array(total);
    const nyquistRaw = new Float32Array(total);
    const sweepMeanElevation = new Float32Array(sweeps);
    const radialsPerSweep = new Int32Array(perSweep);
    const moments = {};
    for (const code of MOMENTS) {
      moments[code] = {
        values: new Float32Array(gateTotals[code]),
        gateCount: new Int32Array(total),
        gateSize: new Float32Array(total),
        firstGate: new Float32Array(total),
        present: new Int32Array(perSweep),
      };
    }

    // Second pass: fill. NaN marks a missing value, matching the decoder's own
    // empty/gap behaviour closely enough for the renderer, which tests every
    // value for finiteness before drawing it.
    let radialIndex = 0;
    let offset = {};
    for (const code of MOMENTS) offset[code] = 0;
    for (let s = 0; s < sweeps; s++) {
      let inSweep = 0;
      let elevationSum = 0;
      for (const item of volume.data[elevations[s]] || []) {
        const record = item && item.record;
        if (!record) continue;
        azimuth[radialIndex] = Number.isFinite(record.azimuth) ? record.azimuth : Number.NaN;
        elevationAngle[radialIndex] = Number.isFinite(record.elevation_angle) ? record.elevation_angle : Number.NaN;
        if (Number.isFinite(record.elevation_angle)) elevationSum += record.elevation_angle;
        const nyq = record.nyquist_velocity;
        nyquist[radialIndex] = typeof nyq === 'number' && Number.isFinite(nyq) && nyq > 0 ? nyq : Number.NaN;
        const nestedNyq = record.radial && record.radial.nyquist_velocity;
        nyquistRaw[radialIndex] = typeof nestedNyq === 'number' && Number.isFinite(nestedNyq) && nestedNyq > 0 ? nestedNyq : Number.NaN;
        for (const code of MOMENTS) {
          const moment = readMoment(record, code);
          const slot = moments[code];
          if (!moment) { slot.gateCount[radialIndex] = 0; continue; }
          const data = moment.moment_data;
          slot.gateCount[radialIndex] = data.length;
          slot.gateSize[radialIndex] = Number.isFinite(moment.gate_size) ? moment.gate_size : 0.25;
          slot.firstGate[radialIndex] = Number.isFinite(moment.first_gate) ? moment.first_gate : 2.125;
          const target = slot.values;
          const start = offset[code];
          for (let g = 0; g < data.length; g++) {
            const value = data[g];
            target[start + g] = value == null || !Number.isFinite(value) ? Number.NaN : value;
          }
          offset[code] = start + data.length;
        }
        radialIndex += 1;
        inSweep += 1;
      }
      sweepMeanElevation[s] = inSweep ? elevationSum / inSweep : Number.NaN;
      for (const code of MOMENTS) moments[code].present[s] = inSweep && present[code][s];
    }

    const packed = {
      time: message.time,
      sweeps,
      radialsPerSweep,
      azimuth,
      elevationAngle,
      sweepMeanElevation,
      nyquist,
      nyquistRaw,
      moments,
    };
    const transfer = [azimuth.buffer, elevationAngle.buffer, sweepMeanElevation.buffer, nyquist.buffer, nyquistRaw.buffer, radialsPerSweep.buffer];
    for (const code of MOMENTS) {
      const slot = moments[code];
      transfer.push(slot.values.buffer, slot.gateCount.buffer, slot.gateSize.buffer, slot.firstGate.buffer, slot.present.buffer);
    }
    parentPort.postMessage({ ok: true, packed, elapsedMs: Date.now() - started }, transfer);
  } catch (error) {
    parentPort.postMessage({ ok: false, error: String((error && error.message) || error), elapsedMs: Date.now() - started });
  }
});
`;

/** Radial shape the renderer and XSEC consume (unchanged). */
type PackedRadial = {
  azimuth: number;
  elevation_angle: number;
  nyquist_velocity: number;
  /** Nested RAD block, kept for velocity dealiasing (raw hundredths of m/s). */
  radial?: { nyquist_velocity?: number };
  reflect?: { moment_data: ArrayLike<number | null>; gate_size: number; gate_count: number; first_gate: number };
  rho?: { moment_data: ArrayLike<number | null>; gate_size: number; gate_count: number; first_gate: number };
  zdr?: { moment_data: ArrayLike<number | null>; gate_size: number; gate_count: number; first_gate: number };
  phi?: { moment_data: ArrayLike<number | null>; gate_size: number; gate_count: number; first_gate: number };
  spectrum?: { moment_data: ArrayLike<number | null>; gate_size: number; gate_count: number; first_gate: number };
  velocity?: { moment_data: ArrayLike<number | null>; gate_size: number; gate_count: number; first_gate: number };
};

/** Per-sweep summary the renderer can read without materialising radials. */
export type PackedSweepMeta = {
  meanElevation: Float32Array;
  momentPresent: Record<PackedMomentCode, Int32Array>;
};

/**
 * Wrap the packed arrays in the object shape `lib/radar/level2-polar.ts` already
 * reads. Every value is produced on access, so nothing is materialised up front
 * and the event loop keeps running while tiles render.
 */
export function volumeFromPacked(packed: PackedVolume) {
  // Radial offsets per sweep, so data[elevation][i] maps to a flat radial index.
  const offsets: number[] = [];
  let running = 0;
  for (let sweep = 0; sweep < packed.sweeps; sweep += 1) {
    offsets.push(running);
    running += packed.radialsPerSweep[sweep];
  }

  // Prefix sum of gate counts per moment: one pass, so a radial's gate offset is
  // an array lookup rather than a re-scan of every radial before it.
  const gateStarts: Record<string, Int32Array> = {};
  for (const code of MOMENTS) {
    const counts = packed.moments[code].gateCount;
    const starts = new Int32Array(counts.length + 1);
    let total = 0;
    for (let index = 0; index < counts.length; index += 1) {
      starts[index] = total;
      total += counts[index];
    }
    starts[counts.length] = total;
    gateStarts[code] = starts;
  }

  /** Phase 22: one wrapper object per radial, reused on every access. */
  const radialCache = new Map<number, PackedRadial>();
  /** Build one radial on demand — nothing is materialised up front. */
  const radialAt = (radialIndex: number): PackedRadial => {
    const cached = radialCache.get(radialIndex);
    if (cached) return cached;
    const radial: PackedRadial = {
      azimuth: packed.azimuth[radialIndex],
      elevation_angle: packed.elevationAngle[radialIndex],
      nyquist_velocity: packed.nyquist[radialIndex],
    };
    // Phase 22: the decoder stores message-type-31 Nyquist in the nested RAD
    // block as raw hundredths of m/s. Storm-analysis dealiasing reads that
    // shape, so preserve it instead of dropping it on the worker path.
    const rawNyquist = packed.nyquistRaw ? packed.nyquistRaw[radialIndex] : Number.NaN;
    if (Number.isFinite(rawNyquist)) radial.radial = { nyquist_velocity: rawNyquist };
    for (const code of MOMENTS) {
      const slot = packed.moments[code];
      const count = slot.gateCount[radialIndex];
      if (count <= 0) continue;
      // A view, not a copy: the renderer, XSEC and the volume inspector read the
      // same typed arrays the worker filled.
      radial[code] = {
        moment_data: slot.values.subarray(gateStarts[code][radialIndex], gateStarts[code][radialIndex] + count),
        gate_size: slot.gateSize[radialIndex],
        gate_count: count,
        first_gate: slot.firstGate[radialIndex],
      };
    }
    radialCache.set(radialIndex, radial);
    return radial;
  };

  const data: Array<Array<{ record: PackedRadial }> | undefined> = [];
  for (let sweep = 0; sweep < packed.sweeps; sweep += 1) {
    const count = packed.radialsPerSweep[sweep];
    const sweepData: Array<{ record: PackedRadial }> = [];
    for (let index = 0; index < count; index += 1) {
      const radialIndex = offsets[sweep] + index;
      // Lazily built on first access, so wrapping a volume costs the sweep
      // arrays only (~6,500 tiny objects per volume, not 6,500 × 6 moments).
      sweepData.push({
        get record(): PackedRadial {
          return radialAt(radialIndex);
        },
      });
    }
    data.push(sweepData);
  }

  return {
    data,
    listElevations: () => data.map((_, index) => index),
    // Phase 22: the renderer chooses the sweep from this summary instead of
    // materialising every radial of every sweep on the request thread.
    sweepsMeta: {
      meanElevation: packed.sweepMeanElevation,
      momentPresent: Object.fromEntries(MOMENTS.map((code) => [code, packed.moments[code].present])),
    } as PackedSweepMeta,
  };
}

/**
 * Runs decodes in one worker thread. The worker is created lazily and reused,
 * so the module-load cost of `nexrad-level-2-data` is paid once per process
 * rather than once per volume.
 */
export class Level2DecodeWorker {
  private worker: import('node:worker_threads').Worker | null = null;
  private queue: Array<{ arrayBuffer: ArrayBuffer; time: string; resolve: (value: PackedVolume) => void; reject: (error: Error) => void }> = [];
  private busy = false;
  /** Set when a worker cannot be used; the caller falls back to a local decode. */
  public unavailable: string | null = null;

  private ensure(): import('node:worker_threads').Worker | null {
    if (this.worker) return this.worker;
    if (this.unavailable) return null;
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const { Worker } = require('node:worker_threads') as typeof import('node:worker_threads');
      const worker = new Worker(LEVEL2_WORKER_SOURCE, { eval: true });
      worker.on('message', (message: any) => {
        const job = this.queue.shift();
        this.busy = false;
        if (!job) return;
        if (message?.ok) job.resolve(message.packed as PackedVolume);
        else job.reject(new Error(String(message?.error || 'Level II decode failed')));
        this.drain();
      });
      worker.on('error', (error: Error) => {
        const job = this.queue.shift();
        this.busy = false;
        if (job) job.reject(error);
        this.unavailable = error.message;
        this.worker = null;
        void worker.terminate();
      });
      worker.on('exit', () => { this.worker = null; });
      worker.unref();
      this.worker = worker;
      return worker;
    } catch (error: any) {
      this.unavailable = String(error?.message || error);
      return null;
    }
  }

  private drain() {
    if (this.busy) return;
    const worker = this.ensure();
    if (!worker || !this.queue.length) return;
    const job = this.queue[0];
    this.busy = true;
    // Transfer the scan buffer: zero-copy, and the caller no longer needs it.
    worker.postMessage({ arrayBuffer: job.arrayBuffer, time: job.time }, [job.arrayBuffer]);
  }

  /**
   * Start the worker and load its module graph now, so the first radar request
   * does not pay that cost. Measured without this: a cold server's first tile
   * took 22 s instead of 8.8 s, because the worker's `nexrad-level-2-data`
   * require sat inside the request.
   */
  warm(): void {
    if (typeof window !== 'undefined') return;
    try { this.ensure(); } catch { /* warmed lazily instead */ }
  }

  /** Decode one scan in the worker. Rejects if the worker is unavailable. */
  decode(arrayBuffer: ArrayBuffer, time: string): Promise<PackedVolume> {
    return new Promise<PackedVolume>((resolve, reject) => {
      this.queue.push({ arrayBuffer, time, resolve, reject });
      this.drain();
    });
  }

  async terminate() {
    if (this.worker) await this.worker.terminate();
    this.worker = null;
    this.queue = [];
  }
}

/** One decode worker per process; the module-level cache is the queue. */
export const level2DecodeWorker = new Level2DecodeWorker();

// Phase 21D: warm the worker as soon as the server evaluates this module, so the
// worker's module load overlaps the page load instead of the first tile request.
// Measured without it: a cold server's first tile took 22 s instead of 8.8 s.
if (typeof window === 'undefined') level2DecodeWorker.warm();