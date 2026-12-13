'use client';

/**
 * Phase 21 — dedicated Lightning workspace.
 *
 * Lightning was the one dataset with no dedicated surface: GLM flashes could
 * only be seen as a map layer toggled from three unrelated places (Settings →
 * Layers, the lightning panel, the radar control card) and the numbers the
 * server already computed — flash count, 0.1° occupied cells, extent, energy —
 * were never displayed anywhere.
 *
 * This workspace surfaces, in workflow order:
 *   Flash Locations · Flash Density · Extent Density · Metrics
 *
 * Honesty rules this component follows:
 *  - It only renders values returned by /api/lightning/glm or derived from the
 *    features in that response. Nothing is interpolated or forecast.
 *  - "Extent Density" is an app-derived flashes-per-area figure over the GLM
 *    bounding box. It is not official GOES Flash Extent Density and is labelled
 *    as such everywhere it appears.
 *  - When GLM is unavailable the panel states the reason instead of showing
 *    zeros that would look like "no storms".
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PANEL_Z } from '../lib/ui/panel-layers';
import type { GlmDerivedMetrics } from '../lib/lightning/glm-metrics';

export type LightningWorkspaceProps = {
  open: boolean;
  onClose: () => void;
  /** Lightning map-layer state. Opening this workspace turns flashes on. */
  showLightning: boolean;
  onShowLightning: (value: boolean) => void;
};

type LightningResponse = {
  available?: boolean;
  source?: string;
  reason?: string;
  minutes?: number;
  windowMinutes?: number;
  flashCount?: number;
  count?: number;
  features?: { type?: string; features?: unknown[] };
  metrics?: GlmDerivedMetrics | null;
};

type FlashPoint = {
  lon: number;
  lat: number;
  time: string | null;
  energyJ: number | null;
};

const WINDOW_OPTIONS = [5, 10, 15] as const;

function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function formatNumber(value: number | null, digits = 0): string {
  if (value === null) return 'DATA UNAVAILABLE';
  return value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function formatCompact(value: number | null): string {
  if (value === null) return 'DATA UNAVAILABLE';
  return value.toLocaleString('en-US', { notation: 'compact', maximumFractionDigits: 1 });
}

/** Most recent N flash points, newest first, straight from the GLM payload. */
function readFlashPoints(features: unknown[], limit = 8): FlashPoint[] {
  const points: Array<FlashPoint & { sortKey: number }> = [];
  for (const feature of features) {
    const coordinates = (feature as any)?.geometry?.coordinates;
    if (!Array.isArray(coordinates) || coordinates.length < 2) continue;
    const lon = num(coordinates[0]);
    const lat = num(coordinates[1]);
    if (lon === null || lat === null) continue;
    const rawTime = (feature as any)?.properties?.time;
    const timeMs = typeof rawTime === 'string' ? Date.parse(rawTime) : (typeof rawTime === 'number' ? rawTime : NaN);
    points.push({
      lon,
      lat,
      time: typeof rawTime === 'string' ? rawTime : null,
      energyJ: num((feature as any)?.properties?.energy_j),
      sortKey: Number.isFinite(timeMs) ? timeMs : -Infinity,
    });
  }
  points.sort((a, b) => b.sortKey - a.sortKey);
  return points.slice(0, limit);
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded border border-slate-700 bg-slate-900/60 px-2 py-1.5" title={hint}>
      <div className="text-[10px] font-black uppercase tracking-wider text-slate-500">{label}</div>
      <div className="font-mono text-[13px] font-bold text-amber-100">{value}</div>
      {hint && <div className="text-[10px] leading-snug text-slate-500">{hint}</div>}
    </div>
  );
}

/**
 * Small density glyph grid: one cell per 0.1° occupied cell, shaded by flash
 * count. A picture of the same 0.1° binning the map density layer uses, so the
 * panel and the map agree by construction.
 */
function DensityGrid({ features }: { features: unknown[] }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cells = useMemo(() => {
    const map = new Map<string, { lat: number; lon: number; count: number }>();
    for (const feature of features) {
      const coordinates = (feature as any)?.geometry?.coordinates;
      if (!Array.isArray(coordinates) || coordinates.length < 2) continue;
      const lon = num(coordinates[0]);
      const lat = num(coordinates[1]);
      if (lon === null || lat === null) continue;
      const key = `${Math.floor(lat / 0.1)}:${Math.floor(lon / 0.1)}`;
      const existing = map.get(key);
      const cellLat = (Math.floor(lat / 0.1) + 0.5) * 0.1;
      const cellLon = (Math.floor(lon / 0.1) + 0.5) * 0.1;
      if (existing) existing.count += 1;
      else map.set(key, { lat: cellLat, lon: cellLon, count: 1 });
    }
    return Array.from(map.values());
  }, [features]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const width = canvas.width;
    const height = canvas.height;
    ctx.clearRect(0, 0, width, height);
    if (!cells.length) {
      ctx.fillStyle = '#1e293b';
      ctx.font = '10px monospace';
      ctx.fillText('NO FLASHES IN WINDOW', 6, height / 2);
      return;
    }
    const lats = cells.map((c) => c.lat);
    const lons = cells.map((c) => c.lon);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLon = Math.min(...lons);
    const maxLon = Math.max(...lons);
    const spanLat = Math.max(0.3, maxLat - minLat);
    const spanLon = Math.max(0.3, maxLon - minLon);
    const pad = 6;
    const maxCount = Math.max(...cells.map((c) => c.count));
    for (const cell of cells) {
      const x = pad + ((cell.lon - minLon) / spanLon) * (width - pad * 2);
      const y = height - pad - ((cell.lat - minLat) / spanLat) * (height - pad * 2);
      const intensity = cell.count / maxCount;
      // Same low→high ramp family as the map density layer.
      const color = intensity > 0.66 ? '#b91c1c' : intensity > 0.33 ? '#ef4444' : intensity > 0.12 ? '#fb923c' : '#fde68a';
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.35 + intensity * 0.6;
      ctx.fillRect(x - 3, y - 3, 6, 6);
    }
    ctx.globalAlpha = 1;
  }, [cells]);

  return (
    <canvas
      ref={canvasRef}
      width={320}
      height={168}
      data-lightning-density-grid="true"
      data-lightning-density-cells={cells.length}
      className="h-[168px] w-full rounded border border-slate-700 bg-[#0b1220]"
      aria-label={`Density grid, ${cells.length} occupied 0.1 degree cells`}
    />
  );
}

export function LightningWorkspace({ open, onClose, showLightning, onShowLightning }: LightningWorkspaceProps) {
  const [minutes, setMinutes] = useState<number>(5);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [payload, setPayload] = useState<LightningResponse | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch(`/api/lightning/glm?minutes=${minutes}`, { cache: 'no-store' });
      const data = (await response.json()) as LightningResponse;
      setPayload(data);
      setError(null);
      setLastUpdated(new Date().toISOString());
    } catch (e: any) {
      setError(String(e?.message || e));
      setPayload(null);
    } finally {
      setLoading(false);
    }
  }, [minutes]);

  // Lightning must be visible immediately: opening this workspace enables the
  // GLM map layer so the flashes this panel describes are on screen.
  useEffect(() => {
    if (open && !showLightning) onShowLightning(true);
  }, [open, showLightning, onShowLightning]);

  useEffect(() => {
    if (!open) return;
    void load();
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(load, 120000);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      timerRef.current = null;
    };
  }, [open, load]);

  const features = useMemo(
    () => (Array.isArray(payload?.features?.features) ? payload!.features!.features! : []),
    [payload]
  );
  const flashPoints = useMemo(() => readFlashPoints(features), [features]);
  const available = payload?.available === true;
  const metrics = payload?.metrics ?? null;
  const flashCount = available ? num(payload?.flashCount) ?? num(payload?.count) ?? features.length : 0;

  /** App-derived flashes per 1000 km² over the GLM bounding box. */
  const extentDensity = useMemo(() => {
    const lat = metrics?.extentLatKm ?? null;
    const lon = metrics?.extentLonKm ?? null;
    if (lat === null || lon === null || lat <= 0 || lon <= 0) return null;
    const areaKm2 = lat * lon;
    if (areaKm2 <= 0) return null;
    return (flashCount / areaKm2) * 1000;
  }, [metrics?.extentLatKm, metrics?.extentLonKm, flashCount]);

  if (!open) return null;

  const section = 'rounded-lg border border-slate-700 bg-slate-900/60 p-2.5';

  return (
    <div
      data-lightning-workspace="true"
      className={`pointer-events-auto absolute inset-y-0 right-0 ${PANEL_Z.menu} flex max-h-[100dvh] w-[min(24rem,calc(100vw-0.5rem))] flex-col overflow-hidden border-l border-slate-700 bg-[#0b1220] text-slate-100 shadow-2xl sm:w-[min(28rem,calc(56vw-1rem))] lg:w-[min(30rem,calc(48vw-1rem))]`}
    >
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-800 px-3 py-2">
        <div className="min-w-0">
          <div className="text-[11px] font-black uppercase tracking-[0.14em] text-amber-300">Lightning Workspace</div>
          <div className="truncate text-[10px] text-slate-500">
            Flash locations · flash density · extent density · metrics
          </div>
        </div>
        <button type="button" onClick={onClose} className="rounded p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white" aria-label="Close Lightning Workspace">
          ✕
        </button>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-800 px-3 py-2">
        <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">Window</span>
        {WINDOW_OPTIONS.map((option) => (
          <button
            key={option}
            type="button"
            data-lightning-window={option}
            onClick={() => setMinutes(option)}
            className={`rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
              minutes === option ? 'border-amber-400 bg-amber-400 text-slate-950' : 'border-slate-700 bg-[#111827] text-slate-300 hover:bg-slate-700 hover:text-white'
            }`}
          >
            {option} min
          </button>
        ))}
        <label className="ml-auto flex items-center gap-1.5 text-[11px] font-bold text-slate-300" title="GLM flash layers on every map">
          <input type="checkbox" checked={showLightning} onChange={(event) => onShowLightning(event.target.checked)} />
          Show on map
        </label>
        <button type="button" onClick={() => void load()} className="rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] font-bold text-slate-200 hover:bg-slate-700">
          {loading ? 'Reading…' : 'Refresh'}
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {/* Status ---------------------------------------------------------- */}
        <div className={section}>
          <div className="flex items-center gap-2">
            <span
              data-lightning-status={available ? 'available' : error ? 'error' : payload ? 'unavailable' : 'idle'}
              className={`rounded-full border px-2 py-0.5 text-[10px] font-black uppercase tracking-wider ${
                available ? 'border-amber-400/50 text-amber-200' : 'border-amber-500/60 text-amber-300'
              }`}
            >
              {available ? 'GLM AVAILABLE' : 'DATA UNAVAILABLE'}
            </span>
            <span className="text-[10px] text-slate-500">
              {payload?.source ?? 'NOAA GOES-R GLM'} · {lastUpdated ? new Date(lastUpdated).toLocaleTimeString() : '—'}
            </span>
          </div>
          {!available && (
            <div className="mt-2 text-[11px] leading-snug text-amber-200">
              {payload?.reason ?? error ?? 'GLM interpreter or NetCDF reader is not available in this deployment.'}
              {' '}Flash counts are not shown as zero, because an empty layer and a missing feed are different findings.
            </div>
          )}
          {available && (
            <div className="mt-2 grid grid-cols-2 gap-2">
              <Stat label="Flashes" value={formatNumber(flashCount)} hint={`Flashes in the last ${minutes} minutes`} />
              <Stat label="Flashes / min" value={formatNumber(metrics?.flashesPerMinute ?? null, 2)} hint="App-derived rate" />
              <Stat label="Occupied cells" value={formatNumber(metrics?.occupiedCells01Deg ?? null)} hint="0.1° lat/lon cells with ≥1 flash" />
              <Stat label="Extent (km)" value={`${formatNumber(metrics?.extentLatKm ?? null, 1)} × ${formatNumber(metrics?.extentLonKm ?? null, 1)}`} hint="GLM bounding box, not storm size" />
            </div>
          )}
        </div>

        {/* Flash locations ------------------------------------------------ */}
        <section className={`mt-2 ${section}`} data-lightning-section="flash-locations">
          <div className="text-[10px] font-black uppercase tracking-wider text-amber-300">Flash Locations</div>
          <div className="mt-1 text-[10px] leading-snug text-slate-500">
            Most recent flash points in the window. Each row is a GLM-reported location; the map draws all {available ? formatNumber(flashCount) : '—'} points.
          </div>
          <table className="mt-2 w-full text-left font-mono text-[10px] text-slate-300">
            <thead>
              <tr className="text-slate-500">
                <th className="py-0.5 pr-2 font-bold">LAT</th>
                <th className="py-0.5 pr-2 font-bold">LON</th>
                <th className="py-0.5 pr-2 font-bold">TIME (UTC)</th>
                <th className="py-0.5 font-bold">ENERGY (J)</th>
              </tr>
            </thead>
            <tbody data-lightning-flash-rows={flashPoints.length}>
              {flashPoints.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-2 text-slate-500">
                    {available ? 'No flash points in the current window.' : 'DATA UNAVAILABLE'}
                  </td>
                </tr>
              )}
              {flashPoints.map((point, index) => (
                <tr key={`${point.lat}-${point.lon}-${index}`} className="border-t border-slate-800">
                  <td className="py-0.5 pr-2">{point.lat.toFixed(3)}</td>
                  <td className="py-0.5 pr-2">{point.lon.toFixed(3)}</td>
                  <td className="py-0.5 pr-2">{point.time ?? '—'}</td>
                  <td className="py-0.5">{point.energyJ === null ? '—' : formatCompact(point.energyJ)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {/* Flash density -------------------------------------------------- */}
        <section className={`mt-2 ${section}`} data-lightning-section="flash-density">
          <div className="text-[10px] font-black uppercase tracking-wider text-amber-300">Flash Density</div>
          <div className="mt-1 text-[10px] leading-snug text-slate-500">
            Flashes binned into 0.1° cells — the same binning the map density layer uses. Warm colours are the busiest cells.
          </div>
          <div className="mt-2">
            <DensityGrid features={features} />
          </div>
          <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500">
            <span>fewer</span>
            <span className="flex gap-0.5">
              {['#fde68a', '#fb923c', '#ef4444', '#b91c1c'].map((color) => (
                <span key={color} className="inline-block h-2 w-4 rounded-sm" style={{ backgroundColor: color }} />
              ))}
            </span>
            <span>more flashes per cell</span>
          </div>
        </section>

        {/* Extent density ------------------------------------------------- */}
        <section className={`mt-2 ${section}`} data-lightning-section="extent-density">
          <div className="text-[10px] font-black uppercase tracking-wider text-amber-300">Extent Density</div>
          <div className="mt-1 text-[10px] leading-snug text-slate-500">
            App-derived flashes per 1000 km² over the GLM bounding box. This is <span className="font-bold text-amber-200">not</span> official GOES
            Flash Extent Density; it is computed here from flash count and bounding-box extent.
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Stat label="Flashes / 1000 km²" value={formatNumber(extentDensity, 2)} hint="flashCount ÷ (extentLat × extentLon)" />
            <Stat label="Bounding box" value={`${formatNumber(metrics?.extentLatKm ?? null, 0)} km × ${formatNumber(metrics?.extentLonKm ?? null, 0)} km`} hint="Span of reported flashes" />
          </div>
        </section>

        {/* Metrics -------------------------------------------------------- */}
        <section className={`mt-2 ${section}`} data-lightning-section="metrics">
          <div className="text-[10px] font-black uppercase tracking-wider text-amber-300">Metrics</div>
          <dl className="mt-2 grid grid-cols-2 gap-2 text-[10px]">
            {[
              ['Window (min)', String(minutes)],
              ['Flash count', formatNumber(flashCount)],
              ['Flashes per minute', formatNumber(metrics?.flashesPerMinute ?? null, 2)],
              ['Occupied 0.1° cells', formatNumber(metrics?.occupiedCells01Deg ?? null)],
              ['Extent latitude (km)', formatNumber(metrics?.extentLatKm ?? null, 1)],
              ['Extent longitude (km)', formatNumber(metrics?.extentLonKm ?? null, 1)],
              ['Mean energy (J)', formatCompact(metrics?.meanEnergyJ ?? null)],
              ['Max energy (J)', formatCompact(metrics?.maxEnergyJ ?? null)],
            ].map(([label, value]) => (
              <div key={label} className="rounded border border-slate-700 bg-slate-900/60 px-2 py-1.5">
                <dt className="text-[10px] font-black uppercase tracking-wider text-slate-500">{label}</dt>
                <dd className="font-mono text-[12px] font-bold text-amber-100">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-[10px] leading-snug text-slate-500">
            Every value above comes from the GLM response for this window. Nothing here is a forecast, and no value is carried over from a
            previous window.
          </p>
        </section>
      </div>
    </div>
  );
}

export default LightningWorkspace;