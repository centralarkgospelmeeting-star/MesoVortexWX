'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  computeEnvironmentalIndices,
  DATA_UNAVAILABLE,
  meanLowestLayer,
  parcelPath,
  parseSoundingLevels,
  type SoundingIndices,
  type SoundingLevel,
} from '../../lib/sounding/analysis';

type Props = {
  open: boolean;
  lat: number;
  lon: number;
  onClose: () => void;
  soundingType?: 'observed' | 'forecast';
  /** Phase 24B: re-point the analysis at a location the operator picks. */
  onPickPoint?: () => void;
  pickingPoint?: boolean;
};

type Loaded = {
  station: string;
  source: string;
  observedAt: string | null;
  validAt: string | null;
  location: string | null;
  kind: 'observed' | 'forecast';
  levels: SoundingLevel[];
  error: string | null;
  /** Phase 24C: provenance for the trust audit (real upstream, not fabricated). */
  stationDistanceKm?: number | null;
  model?: string | null;
  modelRun?: string | null;
};

const INDEX_LABELS: Array<{ key: keyof SoundingIndices; label: string }> = [
  { key: 'sbcape', label: 'SBCAPE' },
  { key: 'mlcape', label: 'MLCAPE' },
  { key: 'mucape', label: 'MUCAPE' },
  { key: 'cin', label: 'CIN' },
  { key: 'li', label: 'LI' },
  { key: 'srh01', label: 'SRH 0–1 km' },
  { key: 'srh03', label: 'SRH 0–3 km' },
  { key: 'srh06', label: 'SRH 0–6 km' },
  { key: 'shear06', label: 'Shear 0–6 km' },
  { key: 'ehi', label: 'EHI' },
  { key: 'stp', label: 'STP' },
  { key: 'scp', label: 'SCP' },
  { key: 'dcape', label: 'DCAPE' },
  { key: 'pwat', label: 'PWAT' },
  { key: 'lclM', label: 'LCL' },
  { key: 'lfcM', label: 'LFC' },
  { key: 'elM', label: 'EL' },
  { key: 'freezingLevelM', label: 'Freezing level' },
  { key: 'wbzM', label: 'WBZ height' },
];

function valueText(value: number | null, key: keyof SoundingIndices): string {
  if (value === null) return DATA_UNAVAILABLE;
  const units = ['lclM', 'lfcM', 'elM', 'freezingLevelM', 'wbzM'].includes(key) ? ' m' : key === 'pwat' ? ' in' : '';
  return `${value}${units}`;
}

/** Parcel temperature at a map height, interpolated from the integrated path. */
function parcelAtHeight(path: Array<{ heightM: number; tempC: number }>, heightM: number): number | null {
  if (!path.length) return null;
  if (heightM <= path[0].heightM) return path[0].tempC;
  for (let i = 1; i < path.length; i += 1) {
    const a = path[i - 1];
    const b = path[i];
    if (heightM <= b.heightM) {
      const span = b.heightM - a.heightM;
      if (span <= 0) return b.tempC;
      const t = (heightM - a.heightM) / span;
      return a.tempC + (b.tempC - a.tempC) * t;
    }
  }
  return path[path.length - 1].tempC;
}

/** Atmospheric Analysis: real sounding levels only, no default parameters. */
export function AtmosphericAnalysisPanel({ open, lat, lon, onClose, soundingType = 'observed', onPickPoint, pickingPoint = false }: Props) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loading, setLoading] = useState(false);
  const [size, setSize] = useState({ w: 720, h: 560 });
  const [collapsed, setCollapsed] = useState(false);
  const [kind, setKind] = useState<'observed' | 'forecast'>(soundingType);
  const skewRef = useRef<HTMLCanvasElement | null>(null);
  const hodoRef = useRef<HTMLCanvasElement | null>(null);
  const resizeRef = useRef<{ x: number; y: number; w: number; h: number } | null>(null);
  // Phase 30B: side-by-side SPC verification for observed profiles.
  const [spc, setSpc] = useState<{
    status: 'idle' | 'loading' | 'ready' | 'unavailable';
    image: string | null;
    cycleTime: string | null;
    sameCycle: boolean;
    reason: string | null;
  }>({ status: 'idle', image: null, cycleTime: null, sameCycle: false, reason: null });

  useEffect(() => {
    if (!open || !loaded || loaded.kind !== 'observed') {
      setSpc({ status: 'idle', image: null, cycleTime: null, sameCycle: false, reason: null });
      return;
    }
    const station = (loaded.station || '').trim().toUpperCase();
    if (!/^[A-Z][A-Z0-9]{2,3}$/.test(station)) {
      setSpc({ status: 'unavailable', image: null, cycleTime: null, sameCycle: false, reason: 'No 3-letter RAOB station ID to look up in the SPC archive.' });
      return;
    }
    let cancelled = false;
    setSpc({ status: 'loading', image: null, cycleTime: null, sameCycle: false, reason: null });
    const valid = loaded.validAt || loaded.observedAt || '';
    (async () => {
      try {
        const res = await fetch(`/api/sounding/spc?meta=1&station=${encodeURIComponent(station)}&valid=${encodeURIComponent(valid)}`, { cache: 'no-store' });
        const data = await res.json();
        if (cancelled) return;
        if (data?.available && data?.image) {
          setSpc({
            status: 'ready',
            image: data.image,
            cycleTime: data.cycleTime || null,
            sameCycle: Boolean(data.sameCycle),
            reason: null,
          });
        } else {
          setSpc({ status: 'unavailable', image: null, cycleTime: null, sameCycle: false, reason: data?.reason || 'SPC archive image unavailable for this station/cycle.' });
        }
      } catch (error) {
        if (!cancelled) {
          setSpc({ status: 'unavailable', image: null, cycleTime: null, sameCycle: false, reason: `SPC lookup failed: ${(error as Error)?.message || error}` });
        }
      }
    })();
    return () => { cancelled = true; };
  }, [open, loaded]);

  useEffect(() => { setKind(soundingType); }, [soundingType]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    (async () => {
      try {
        // Phase 24: observed comes from IEM RAOB (no key); the forecast profile
        // comes from the public model profile route. The WeatherPower route
        // required a server key and could never answer here.
        const url = kind === 'observed'
          ? `/api/sounding/nearest?lat=${lat.toFixed(3)}&lon=${lon.toFixed(3)}`
          : `/api/sounding/forecast?lat=${lat.toFixed(3)}&lon=${lon.toFixed(3)}`;
        const res = await fetch(url, { cache: 'no-store' });
        const data = await res.json();
        if (cancelled) return;
        const available = data?.available !== false && Array.isArray(data?.levels);
        setLoaded({
          station: data?.station || data?.site || DATA_UNAVAILABLE,
          source: data?.source || (kind === 'observed' ? 'IEM RAOB observed sounding' : 'Model forecast profile'),
          observedAt: data?.observedAt || data?.validAt || data?.time || null,
          validAt: data?.validAt || data?.valid_time || data?.observedAt || data?.time || null,
          location: data?.location || `${lat.toFixed(3)}, ${lon.toFixed(3)}`,
          kind,
          levels: parseSoundingLevels(data?.levels),
          error: available ? null : data?.error || DATA_UNAVAILABLE,
          // Phase 25B bug fix: the RAOB route returns `distanceKm`; the panel
          // only read `stationDistanceKm`, so distance never displayed.
          stationDistanceKm: typeof data?.distanceKm === 'number' ? data.distanceKm : typeof data?.stationDistanceKm === 'number' ? data.stationDistanceKm : null,
          model: data?.model ?? null,
          modelRun: data?.modelRun ?? null,
        });
      } catch (error) {
        if (!cancelled) setLoaded({ station: DATA_UNAVAILABLE, source: kind === 'observed' ? 'IEM RAOB' : 'Model forecast profile', observedAt: null, validAt: null, location: `${lat.toFixed(3)}, ${lon.toFixed(3)}`, kind, levels: [], error: error instanceof Error ? error.message : String(error), stationDistanceKm: null, model: null, modelRun: null });
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [open, lat, lon, kind]);

  const levels = useMemo(() => loaded?.levels || [], [loaded]);
  const indices = useMemo(() => computeEnvironmentalIndices(levels), [levels]);

  useEffect(() => {
    if (!open || collapsed) return;
    const canvas = skewRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#071426';
    ctx.fillRect(0, 0, w, h);
    const usable = levels.filter((l) => l.pressureMb !== null && l.tempC !== null);
    if (!usable.length) {
      // Phase 21C: an empty canvas with no caption reads as a broken chart. Say
      // which quantity is missing so the operator knows it is the data, not the
      // drawing.
      ctx.fillStyle = '#fbbf24';
      ctx.font = 'bold 15px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('NO SOUNDING PROFILE', w / 2, h / 2 - 10);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '12px sans-serif';
      ctx.fillText('temperature/pressure levels unavailable', w / 2, h / 2 + 10);
      ctx.fillText('for this location', w / 2, h / 2 + 28);
      ctx.textAlign = 'left';
      return;
    }
    const minP = 200;
    const maxP = 1000;
    // Phase 29A correctness: this is titled Skew-T/log-P, so implement it —
    // logarithmic pressure axis and isotherms skewed 40°C per pressure
    // decade. Previously both axes were linear (a plain T-P plot with no
    // isotherm grid or temperature scale labels to read values from).
    const LOG_MAX = Math.log10(maxP);
    const LOG_MIN = Math.log10(minP);
    const SKEW_K = 40;
    const y = (p: number) => 12 + ((Math.log10(Math.max(20, p)) - LOG_MIN) / (LOG_MAX - LOG_MIN)) * (h - 28);
    const x = (temp: number, p: number) => 30 + (((temp + SKEW_K * Math.log10(maxP / Math.max(20, p))) + 40) / 130) * (w - 50);
    ctx.strokeStyle = '#1e3a5f';
    ctx.lineWidth = 1;
    for (const p of [1000, 850, 700, 500, 400, 300, 200]) {
      ctx.beginPath(); ctx.moveTo(24, y(p)); ctx.lineTo(w - 8, y(p)); ctx.stroke();
      ctx.fillStyle = '#64748b'; ctx.font = '10px monospace'; ctx.fillText(String(p), 14, y(p) + 3);
    }
    // Isotherm gridlines (sloped on a Skew-T) with top temperature labels —
    // without them there was no temperature scale to read values from.
    ctx.strokeStyle = 'rgba(56,89,138,0.55)';
    for (let t = -40; t <= 50; t += 10) {
      ctx.beginPath(); ctx.moveTo(x(t, maxP), y(maxP)); ctx.lineTo(x(t, minP), y(minP)); ctx.stroke();
      ctx.fillStyle = '#64748b'; ctx.font = '10px monospace'; ctx.fillText(String(t), x(t, minP) - 6, 10);
    }
    const trace = (field: 'tempC' | 'dewC', color: string) => {
      ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.beginPath();
      let started = false;
      for (const l of usable) {
        const v = l[field];
        if (v === null) continue;
        if (!started) { ctx.moveTo(x(v, l.pressureMb as number), y(l.pressureMb as number)); started = true; }
        else ctx.lineTo(x(v, l.pressureMb as number), y(l.pressureMb as number));
      }
      ctx.stroke();
    };
    trace('tempC', '#f87171');
    trace('dewC', '#34d399');
    // Parcel path: integrated by the same routine that computes the indices, so
    // the drawn path and the numbers can never disagree.
    const surface = usable.find((l) => l.tempC !== null && l.dewC !== null);
    if (surface) {
      const temp0 = surface.tempC as number; const dew0 = surface.dewC as number;
      const drawPath = (points: Array<{ heightM: number; tempC: number }>, color: string, dashed: boolean, width: number) => {
        ctx.strokeStyle = color; ctx.lineWidth = width;
        if (dashed) ctx.setLineDash([5, 4]); else ctx.setLineDash([]);
        ctx.beginPath();
        let started = false;
        for (const l of usable) {
          const value = parcelAtHeight(points, l.heightM ?? 0);
          if (value === null) continue;
          const px = x(value, l.pressureMb as number); const py = y(l.pressureMb as number);
          if (!started) { ctx.moveTo(px, py); started = true; } else { ctx.lineTo(px, py); }
        }
        ctx.stroke(); ctx.setLineDash([]);
      };
      const surfaceParcel = parcelPath(levels, { tempC: temp0, dewC: dew0 });
      // Phase 30A: shade positive buoyancy (parcel warmer than environment)
      // between the parcel path and the temperature trace — the visual CAPE area.
      {
        const fwd: Array<[number, number]> = [];
        const rev: Array<[number, number]> = [];
        for (const l of usable) {
          const pv = parcelAtHeight(surfaceParcel, l.heightM ?? 0);
          if (pv === null || l.tempC === null) continue;
          if (pv > (l.tempC as number)) {
            fwd.push([x(pv, l.pressureMb as number), y(l.pressureMb as number)]);
            rev.push([x(l.tempC as number, l.pressureMb as number), y(l.pressureMb as number)]);
          }
        }
        if (fwd.length > 1) {
          ctx.fillStyle = 'rgba(251,191,36,0.20)';
          ctx.beginPath();
          fwd.forEach(([px, py], i) => { if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py); });
          rev.reverse().forEach(([px, py]) => ctx.lineTo(px, py));
          ctx.closePath(); ctx.fill();
        }
      }
      drawPath(surfaceParcel, '#fbbf24', true, 1.5);
      ctx.fillStyle = '#fbbf24'; ctx.fillText('parcel (surface)', x(20, minP), 22);
      const mlLayer = meanLowestLayer(levels, 0, 500);
      if (mlLayer) {
        drawPath(parcelPath(levels, { tempC: mlLayer.tempC, dewC: mlLayer.dewC }), '#fbbf24', true, 1);
        ctx.fillStyle = '#fbbf24'; ctx.fillText('parcel (mixed layer)', x(20, minP), 34);
      }
    }
    // Wind barbs on Skew-T (real winds; missing skipped).
    ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 1;
    for (const l of usable) {
      if (l.windDirDeg === null || l.windSpdKt === null) continue;
      const py = y(l.pressureMb as number); const bx = w - 14;
      const rad = (l.windDirDeg * Math.PI) / 180; const spd = l.windSpdKt;
      ctx.beginPath(); ctx.moveTo(bx, py); ctx.lineTo(bx + Math.sin(rad) * 8, py - Math.cos(rad) * 8); ctx.stroke();
      const barbCount = Math.max(1, Math.round(spd / 10));
      for (let i = 0; i < barbCount; i++) { const t = 1 - i * 0.15; ctx.beginPath(); ctx.moveTo(bx + Math.sin(rad) * 8 * t, py - Math.cos(rad) * 8 * t); ctx.lineTo(bx + Math.sin(rad) * 8 * t + Math.cos(rad) * 4, py - Math.cos(rad) * 8 * t + Math.sin(rad) * 4); ctx.stroke(); }
    }
    ctx.fillStyle = '#94a3b8'; ctx.font = '10px monospace';
    ctx.fillText('T (°C)', x(30, minP), h - 6);
  }, [levels, open, collapsed, size]);

  useEffect(() => {
    if (!open || collapsed) return;
    const canvas = hodoRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#071426';
    ctx.fillRect(0, 0, w, h);
    const winds = levels.filter((l) => l.heightM !== null && l.windDirDeg !== null && l.windSpdKt !== null)
      .sort((a, b) => (a.heightM as number) - (b.heightM as number));
    if (!winds.length) {
      // Phase 21C: same honest-empty treatment as the Skew-T.
      ctx.fillStyle = '#fbbf24';
      ctx.font = 'bold 15px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('NO WIND PROFILE', w / 2, h / 2 - 10);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '12px sans-serif';
      ctx.fillText('wind direction/speed levels unavailable', w / 2, h / 2 + 10);
      ctx.fillText('for this location', w / 2, h / 2 + 28);
      ctx.textAlign = 'left';
      return;
    }
    // Phase 29B: plot the 0–6 km AGL layer the title/shear layers describe.
    // Full-depth traces (to 200 mb) drew a scribble mislabeled "0–6 km".
    const groundH = winds[0].heightM as number;
    const winds06 = winds.filter((l) => (l.heightM as number) <= groundH + 6000);
    const traceWinds = winds06.length >= 2 ? winds06 : winds;
    const maxKt = Math.max(30, ...traceWinds.map((l) => l.windSpdKt as number));
    const cx = w / 2;
    const cy = h / 2;
    const scale = Math.min(cx, cy) / (maxKt * 1.1);
    ctx.strokeStyle = '#1e3a5f'; ctx.lineWidth = 1;
    ctx.fillStyle = '#64748b'; ctx.font = '9px monospace';
    for (const kt of [10, 20, 30, 50]) {
      ctx.beginPath(); ctx.arc(cx, cy, kt * scale, 0, Math.PI * 2); ctx.stroke();
      ctx.fillText(`${kt}`, cx + kt * scale + 2, cy - 2);
    }
    ctx.fillText('N', cx - 3, 12); ctx.fillText('S', cx - 3, h - 4);
    ctx.fillText('E', w - 12, cy + 3); ctx.fillText('W', 4, cy + 3);
    ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 2; ctx.beginPath();
    traceWinds.forEach((l, i) => {
      const rad = (l.windDirDeg as number) * Math.PI / 180;
      const u = -(l.windSpdKt as number) * Math.sin(rad);
      const v = -(l.windSpdKt as number) * Math.cos(rad);
      const px = cx + u * scale;
      const py = cy - v * scale;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    });
    ctx.stroke();
    // Phase 24: shear layers as labelled points on the real wind path, so the
    // operator reads the hodograph against the layer heights they diagnose.
    for (const km of [1, 3, 6]) {
      const near = traceWinds.reduce((best, l) => Math.abs((l.heightM as number) - (groundH + km * 1000)) < Math.abs((best.heightM as number) - (groundH + km * 1000)) ? l : best, traceWinds[0]);
      const rad = (near.windDirDeg as number) * Math.PI / 180;
      const u = -(near.windSpdKt as number) * Math.sin(rad);
      const v = -(near.windSpdKt as number) * Math.cos(rad);
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath(); ctx.arc(cx + u * scale, cy - v * scale, 3, 0, Math.PI * 2); ctx.fill();
      ctx.font = '10px monospace';
      ctx.fillText(`${km} km`, cx + u * scale + 6, cy - v * scale - 4);
    }
    // Phase 24: storm-relative vectors from the real storm motion (Bunkers
    // right-mover approximation on the measured winds), drawn as a second trace.
    if (indices.stormMotion) {
      const motion = indices.stormMotion;
      const mrad = motion.dirDeg * Math.PI / 180;
      const mu = -motion.speedKt * Math.sin(mrad);
      const mv = -motion.speedKt * Math.cos(mrad);
      ctx.strokeStyle = '#f472b6'; ctx.lineWidth = 1.5; ctx.setLineDash([4, 3]); ctx.beginPath();
      traceWinds.forEach((l, i) => {
        const rad = (l.windDirDeg as number) * Math.PI / 180;
        const u = -(l.windSpdKt as number) * Math.sin(rad) - mu;
        const v = -(l.windSpdKt as number) * Math.cos(rad) - mv;
        const px = cx + u * scale;
        const py = cy - v * scale;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      });
      ctx.stroke(); ctx.setLineDash([]);
      // Storm-motion point on the GROUND-relative hodograph (pink dot).
      ctx.fillStyle = '#f472b6';
      ctx.beginPath(); ctx.arc(cx + mu * scale, cy - mv * scale, 3.5, 0, Math.PI * 2); ctx.fill();
      ctx.font = '10px monospace'; ctx.fillText('storm-relative', 8, 26);
    }
    ctx.fillStyle = '#94a3b8'; ctx.font = '10px monospace'; ctx.fillText('0–6 km wind path', 8, 14);
  }, [levels, open, collapsed, size, indices.stormMotion]);

  const exportPng = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 700;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#050a12'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#e2e8f0'; ctx.font = 'bold 18px sans-serif';
    ctx.fillText(`Atmospheric Analysis — ${loaded?.station || DATA_UNAVAILABLE}`, 20, 30);
    ctx.drawImage(skewRef.current!, 20, 50, 560, 560);
    ctx.drawImage(hodoRef.current!, 600, 50, 560, 560);
    ctx.fillStyle = '#94a3b8'; ctx.font = '12px monospace';
    ctx.fillText('Real sounding levels only. Missing parameters are DATA UNAVAILABLE.', 20, 640);
    const link = document.createElement('a');
    link.download = `atmospheric-analysis-${Math.round(lat)}-${Math.round(lon)}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  if (!open) return null;

  return (
    <div
      data-atmospheric-analysis="true"
      data-sounding-type={loaded?.kind || kind}
      data-sounding-source={loaded?.source || ''}
      data-sounding-valid={loaded?.validAt || ''}
      data-sounding-location={loaded?.location || `${lat.toFixed(3)}, ${lon.toFixed(3)}`}
      className="fixed bottom-4 left-4 z-40 flex flex-col overflow-hidden rounded-xl border border-slate-700 bg-[#0b1220] text-slate-100 shadow-2xl"
      style={{ width: size.w, height: collapsed ? undefined : size.h, maxWidth: 'calc(100vw - 2rem)', maxHeight: 'calc(100vh - 5rem)' }}
    >
      <div className="flex items-center justify-between border-b border-slate-700 px-3 py-2">
        <div className="text-[11px] font-black uppercase tracking-wider text-sky-300">Atmospheric Analysis · {loaded?.station || 'Loading…'}</div>
        <div className="flex items-center gap-2">
          {onPickPoint && (
            <button
              type="button"
              onClick={onPickPoint}
              aria-pressed={pickingPoint}
              className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${pickingPoint ? 'border-amber-500 bg-amber-900/40 text-amber-200' : 'border-slate-700 text-slate-300 hover:bg-slate-800'}`}
              title="Click the map to move this analysis to another point"
              data-sounding-pick-point="true"
            >
              {pickingPoint ? 'Click the map…' : 'Pick point'}
            </button>
          )}
          <div className="flex items-center gap-1" data-sounding-toggle="true">
            <button type="button" onClick={() => setKind('observed')} aria-pressed={kind==='observed'} className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${kind==='observed' ? 'bg-sky-900/40 text-sky-200' : 'text-slate-400 hover:bg-slate-800'}`}>Observed</button>
            <button type="button" onClick={() => setKind('forecast')} aria-pressed={kind==='forecast'} className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${kind==='forecast' ? 'bg-sky-900/40 text-sky-200' : 'text-slate-400 hover:bg-slate-800'}`}>Forecast</button>
          </div>
          <button type="button" onClick={() => setCollapsed((v) => !v)} className="rounded px-1 text-slate-400 hover:text-white" aria-label={collapsed ? 'Expand analysis panel' : 'Collapse analysis panel'}>{collapsed ? '▸' : '▾'}</button>
          <button type="button" onClick={exportPng} className="rounded border border-slate-700 px-2 py-0.5 text-[10px] font-bold text-slate-300 hover:bg-slate-800">Export PNG</button>
          <button type="button" onClick={onClose} className="rounded px-1 text-slate-400 hover:text-white" aria-label="Close analysis panel">✕</button>
        </div>
      </div>
      {!collapsed && (
        <>
          <div className="min-h-0 flex-1 overflow-auto p-3">
            {pickingPoint && (
              <div className="mb-2 rounded border border-amber-600/50 bg-amber-950/30 px-2 py-1 text-[10px] text-amber-200" data-sounding-picking="true">
                Click anywhere on the map: the observed profile and the hodograph will rebuild for that point.
              </div>
            )}
            <div className="mb-2 text-[10px] text-slate-500">
              {loading ? 'Reading real sounding levels…' : (
                <>
                  <div>
                    {loaded?.source || (kind === 'observed' ? 'Observed sounding' : 'Forecast profile')}
                    {loaded?.kind === 'forecast' && loaded?.model ? ` · ${loaded.model}` : ''}
                    {loaded?.kind === 'forecast' && loaded?.modelRun ? ` · run ${loaded.modelRun}` : ''}
                  </div>
                  <div className="mt-0.5">
                    Station: {loaded?.station ?? DATA_UNAVAILABLE}
                    {typeof loaded?.stationDistanceKm === 'number' ? ` (${loaded.stationDistanceKm.toFixed(0)} km from point)` : ''}
                    {' · '}{loaded?.kind === 'forecast' ? 'valid' : 'observed'} {loaded?.validAt || loaded?.observedAt || 'time unavailable'}
                    {' · '}point {lat.toFixed(3)}, {lon.toFixed(3)}
                  </div>
                </>
              )}
              {loaded?.error ? <div className="mt-1 text-amber-300">{loaded.error}</div> : null}
              {!loaded?.error && <div className="mt-1 text-slate-500">Real data only: levels come from the cited source. Indices are derived from those levels; a missing level stays {DATA_UNAVAILABLE} (never fabricated).</div>}
            </div>
            {/* Phase 25A sounding confidence: name the trust class in place,
                next to the data the forecaster is about to read. */}
            {(loaded?.kind ?? kind) === 'forecast' ? (
              <div data-sounding-trust="forecast-model" className="mb-2 rounded border border-cyan-800/70 bg-cyan-950/30 px-2 py-1 text-[10px] leading-snug text-cyan-100">
                Forecast = {loaded?.model ? `${loaded.model} model profile` : 'model profile'} — <b>not an SPC operational analysis</b>. Treat CAPE/SRH/STP as model guidance; prefer Observed RAOB for decisions.
              </div>
            ) : (
              <div data-sounding-trust="observed-raob" className="mb-2 rounded border border-emerald-800/70 bg-emerald-950/30 px-2 py-1 text-[10px] leading-snug text-emerald-100">
                Observed RAOB — real balloon profile{typeof loaded?.stationDistanceKm === 'number' ? `, ${loaded.stationDistanceKm.toFixed(0)} km from your point (representativeness decreases with distance)` : ''}.
              </div>
            )}
            {/* Phase 29E: freshness — age of the profile being displayed. */}
            {loaded && !loading && (() => {
              const validStr = loaded.validAt || loaded.observedAt || '';
              const t = Date.parse(validStr);
              if (!Number.isFinite(t)) return null;
              const hrs = (Date.now() - t) / 3600000;
              const stale = hrs > 18;
              return (
                <div data-sounding-freshness={stale ? 'stale' : 'fresh'} className={`mb-2 rounded border px-2 py-1 text-[10px] leading-snug ${stale ? 'border-amber-700/70 bg-amber-950/30 text-amber-200' : 'border-slate-700 bg-slate-900/60 text-slate-300'}`}>
                  {stale ? 'STALE — ' : ''}{hrs < 1 ? 'Fresh (<1h old)' : `${Math.round(hrs * 10) / 10}h old`} · valid {validStr}
                </div>
              );
            })()}
            {/* Phase 29C: headline indices up top — full grid remains below the charts. */}
            {loaded && !loading && (
              <div data-sounding-summary="true" className="mb-2 flex flex-wrap gap-x-3 gap-y-0.5 rounded border border-slate-700 bg-slate-900/70 px-2 py-1 font-mono text-[10px] text-slate-200">
                <span>SBCAPE <b>{indices.sbcape ?? DATA_UNAVAILABLE}</b></span>
                <span>CIN <b>{indices.cin ?? DATA_UNAVAILABLE}</b></span>
                <span>LI <b>{indices.li ?? DATA_UNAVAILABLE}</b></span>
                <span>LCL <b>{indices.lclM !== null ? `${indices.lclM} m` : DATA_UNAVAILABLE}</b></span>
                <span>SRH01 <b>{indices.srh01 ?? DATA_UNAVAILABLE}</b></span>
                <span>Shear06 <b>{indices.shear06 !== null ? `${indices.shear06} kt` : DATA_UNAVAILABLE}</b></span>
                <span>STP <b>{indices.stp ?? DATA_UNAVAILABLE}</b></span>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">Skew-T / Log-P</div>
                <div className="aspect-square w-full max-w-[560px]">
                  <canvas ref={skewRef} width={560} height={560} className="w-full h-full rounded border border-slate-800" data-skewt-canvas="true" />
                </div>
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">SPC Skew-T · comparison</div>
                  {spc.status === 'ready' && !spc.sameCycle && (
                    <span className="rounded border border-amber-700/70 bg-amber-950/30 px-1 text-[9px] font-bold uppercase tracking-wide text-amber-300">nearest cycle</span>
                  )}
                </div>
                <div data-spc-skewt="true" data-spc-status={spc.status}>
                  {spc.status === 'loading' && (
                    <div className="flex h-[220px] items-center justify-center rounded border border-slate-800 bg-[#0f172a] text-[10px] text-slate-500">
                      Resolving the same SPC archive cycle…
                    </div>
                  )}
                  {spc.status === 'ready' && spc.image && (
                    <>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={spc.image}
                        alt="SPC NSHARP skew-T for the nearest observed radiosonde station"
                        className="h-auto w-full rounded border border-slate-800 bg-white"
                        onError={() => setSpc((prev) => ({ ...prev, status: 'unavailable', image: null, reason: 'SPC archive image could not be loaded (proxy or upstream error).' }))}
                      />
                      <div className="mt-1 text-[10px] leading-snug text-slate-500">
                        SPC / NWS archive{spc.cycleTime ? ` · ${spc.cycleTime}` : ''}
                        {spc.sameCycle ? ' · same 00/12Z cycle as the local profile' : ' · closest published cycle; timing may differ from the local profile'}
                      </div>
                    </>
                  )}
                  {spc.status === 'unavailable' && (
                    <div className="rounded border border-amber-700/60 bg-amber-950/25 px-2 py-2 text-[10px] leading-snug text-amber-200">
                      <div className="font-bold">SPC comparison unavailable</div>
                      <div className="mt-0.5">{spc.reason || 'No archived image for this station/cycle.'}</div>
                      <a href="https://www.spc.noaa.gov/exper/soundings/" target="_blank" rel="noreferrer" className="mt-1 inline-block underline decoration-dotted">Open the SPC archive</a>
                    </div>
                  )}
                  {spc.status === 'idle' && (
                    <div className="flex h-[220px] items-center justify-center rounded border border-slate-800 bg-[#0f172a] px-2 text-center text-[10px] text-slate-500">
                      SPC comparison is shown for observed RAOB profiles.
                    </div>
                  )}
                </div>
                <div className="mb-1 mt-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">Hodograph · 0–1 / 0–3 / 0–6 km</div>
                <canvas ref={hodoRef} width={560} height={560} className="h-auto w-full rounded border border-slate-800" data-hodograph-canvas="true" data-hodograph-km="0-1,0-3,0-6" />
                <div className="mt-1 text-[10px] text-slate-500">
                  {indices.stormMotion ? `Storm motion ${indices.stormMotion.dirDeg}° / ${indices.stormMotion.speedKt} kt (real winds)` : DATA_UNAVAILABLE}
                </div>
                <div className="mt-1 grid grid-cols-3 gap-1 text-[10px]">
                  <div className="rounded border border-slate-800 bg-[#0f172a] px-1 py-0.5"><div className="text-slate-500">SRH 0–1</div><div className="font-mono font-bold">{indices.srh01 ?? DATA_UNAVAILABLE}</div></div>
                  <div className="rounded border border-slate-800 bg-[#0f172a] px-1 py-0.5"><div className="text-slate-500">SRH 0–3</div><div className="font-mono font-bold">{indices.srh03 ?? DATA_UNAVAILABLE}</div></div>
                  <div className="rounded border border-slate-800 bg-[#0f172a] px-1 py-0.5"><div className="text-slate-500">SRH 0–6</div><div className="font-mono font-bold">{indices.srh06 ?? DATA_UNAVAILABLE}</div></div>
                </div>
                <div className="mt-1 text-[10px] text-slate-500">Shear 0–6 km {indices.shear06 ?? DATA_UNAVAILABLE} · storm motion real winds. No synthetic SRH.</div>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-1 text-[10px] sm:grid-cols-4">
              {INDEX_LABELS.map(({ key, label }) => (
                <div key={key} className="rounded border border-slate-800 bg-[#0f172a] px-1.5 py-1">
                  <div className="text-slate-500">{label}</div>
                  <div className={`font-mono font-bold ${indices[key] === null ? 'text-amber-300' : 'text-slate-100'}`}>{valueText(indices[key] as number | null, key)}</div>
                </div>
              ))}
            </div>
            <div className="mt-2 text-[10px] text-slate-500">
          Parcel path uses real levels only. MLCAPE is a mixed-layer (lowest 500 m) parcel, DCAPE and PWAT are computed from the real dew-point profile; anything the profile cannot support stays DATA UNAVAILABLE rather than being defaulted.
        </div>
        {loaded?.kind === 'forecast' && (
          <div className="mt-1 text-[10px] text-amber-300">
            Model profile density: {levels.length} pressure levels. Low-level indices (SRH layers, storm motion) are interpolated between sparse model levels; the observed balloon profile is the more reliable source for them.
          </div>
        )}
          </div>
          <div
            data-analysis-resize="true"
            className="h-3 shrink-0 cursor-nwse-resize border-t border-slate-700 bg-slate-800/60"
            onPointerDown={(event) => { resizeRef.current = { x: event.clientX, y: event.clientY, w: size.w, h: size.h }; event.currentTarget.setPointerCapture(event.pointerId); }}
            onPointerMove={(event) => {
              if (!resizeRef.current) return;
              const start = resizeRef.current;
              setSize({
                w: Math.max(420, Math.min(window.innerWidth - 32, start.w + event.clientX - start.x)),
                h: Math.max(360, Math.min(window.innerHeight - 80, start.h + event.clientY - start.y)),
              });
            }}
            onPointerUp={() => { resizeRef.current = null; }}
            title="Drag to resize"
          />
        </>
      )}
    </div>
  );
}
