'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { WeatherAlert } from '../../lib/alerts/model';
import { distanceMeters } from '../../lib/map-tools/geo';
import { computeEnvironmentalIndices, parseSoundingLevels } from '../../lib/sounding/analysis';
import { PANEL_Z, PANEL_CHROME } from '../../lib/ui/panel-layers';
import {
  alertsForHsiScope,
  calculateHsi,
  hsiAreaLabel,
  lightningToInput,
  spcCategoryAtPoint,
  stormAnalysisToRadarInput,
  HSI_SCALES,
  type EnvironmentIntensityInput,
  type GroundTruthIntensityInput,
  type HsiHistoryPoint,
  type HsiScaleId,
  type IntensityAlert,
  type LightningIntensityInput,
  type OutlookIntensityInput,
  type RadarIntensityInput,
} from '../../lib/hazard-severity';

type Props = {
  open: boolean;
  onClose: () => void;
  siteId: string;
  siteName: string;
  siteLat: number;
  siteLon: number;
  alerts: WeatherAlert[];
  /** True when the alert feed completed successfully, including a true zero. */
  alertsAvailable?: boolean;
  /** Emergency-manager drawn operational area: [lon, lat] points. */
  customPolygon?: Array<[number, number]> | null;
  onStartDraw?: () => void;
  onClearDraw?: () => void;
};

/**
 * Hazard Severity Index (HSI): one source-scoped, deterministic 0–100 hazard
 * ranking for national, regional, state, local, and custom operational areas.
 * Missing inputs reduce confidence and are shown as DATA INCOMPLETE.
 */
export function HsiPanel({
  open,
  onClose,
  siteId,
  siteName,
  siteLat,
  siteLon,
  alerts,
  alertsAvailable,
  customPolygon,
  onStartDraw,
  onClearDraw,
}: Props) {
  const [radar, setRadar] = useState<RadarIntensityInput | null>(null);
  const [lightning, setLightning] = useState<LightningIntensityInput | null>(null);
  const [outlook, setOutlook] = useState<OutlookIntensityInput | null>(null);
  const [environment, setEnvironment] = useState<EnvironmentIntensityInput | null>(null);
  const [reports, setReports] = useState<GroundTruthIntensityInput | null>(null);
  const [history, setHistory] = useState<HsiHistoryPoint[]>([]);
  const [scale, setScale] = useState<HsiScaleId>('national');
  const [scopeText, setScopeText] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshToken, setRefreshToken] = useState(0);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  // Phase 4H: never spin forever. Track progress and expose partial state.
  const HSI_INPUT_TOTAL = 5;
  const HSI_TIMEOUT_MS = 20_000;
  const [inputsSettled, setInputsSettled] = useState(0);
  const [timedOut, setTimedOut] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setTimedOut(false);
    setInputsSettled(0);
    const json = async (url: string, timeoutMs: number) => {
      const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    };

    let settledCount = 0;
    const markSettled = () => {
      settledCount += 1;
      setInputsSettled(settledCount);
    };

    const radarP = json(`/api/radar/storm-analysis?site=${encodeURIComponent(siteId)}`, 20_000)
      .then((value) => { setRadar(stormAnalysisToRadarInput(value)); return value; })
      .catch(() => { setRadar(null); return null; })
      .finally(markSettled);
    const lightningP = json('/api/lightning/glm?minutes=5', 12_000)
      .then((value) => { setLightning(lightningToInput(value)); return value; })
      .catch(() => { setLightning(null); return null; })
      .finally(markSettled);
    const outlookP = json('/api/spc/outlooks?day=1', 12_000)
      .then((value) => { setOutlook({ available: true, day: '1', category: spcCategoryAtPoint(value, siteLat, siteLon) }); return value; })
      .catch(() => { setOutlook(null); return null; })
      .finally(markSettled);

    // Environmental inputs come only from the verified observed RAOB route.
    // If no recent profile exists, environment stays unavailable instead of
    // being estimated from a model or climatology.
    const environmentP = json(`/api/sounding/nearest?lat=${siteLat}&lon=${siteLon}`, 18_000)
      .then((value) => {
        if (!value?.available) { setEnvironment(null); return value; }
        const levels = parseSoundingLevels(value.levels);
        const indices = computeEnvironmentalIndices(levels);
        setEnvironment({
          available: true,
          capeJkg: indices.sbcape,
          cinJkg: indices.cin,
          shear06Kt: indices.shear06,
          srh01M2S2: indices.srh01,
          stp: indices.stp,
          ehi: indices.ehi,
          lclM: indices.lclM,
          observedAt: typeof value.observedAt === 'string' ? value.observedAt : null,
        });
        return value;
      })
      .catch(() => { setEnvironment(null); return null; })
      .finally(markSettled);

    // Ground truth comes from the verified IEM local storm report feed. Counts
    // are local to the site and a rolling one-hour window; a successful empty
    // feed is a real zero, not DATA UNAVAILABLE.
    const reportsP = json('/api/lsr', 12_000)
      .then((value) => {
        const features = Array.isArray(value?.features) ? value.features : [];
        const counts = { tornado: 0, hail: 0, wind: 0, flood: 0, damage: 0 };
        const cutoff = Date.now() - 60 * 60 * 1000;
        for (const feature of features) {
          const coords = feature?.geometry?.coordinates;
          if (!Array.isArray(coords) || coords.length < 2) continue;
          const lon = Number(coords[0]);
          const lat = Number(coords[1]);
          if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
          if (distanceMeters([siteLon, siteLat], [lon, lat]) > 50_000) continue;
          const props = feature?.properties || {};
          const validRaw = props.valid ?? props.valid_utc ?? props.validUTC ?? props.time;
          const validMs = typeof validRaw === 'string'
            ? Date.parse(validRaw)
            : typeof validRaw === 'number'
              ? validRaw
              : NaN;
          if (Number.isFinite(validMs) && validMs < cutoff) continue;
          const text = `${props.typetext || ''} ${props.type || ''} ${props.remark || ''}`.toLowerCase();
          if (/tornado/.test(text)) counts.tornado += 1;
          else if (/hail/.test(text)) counts.hail += 1;
          else if (/wind|gust|tstm wnd/.test(text)) counts.wind += 1;
          else if (/flood|flash/.test(text)) counts.flood += 1;
          if (/damage|structural|destroyed/.test(text)) counts.damage += 1;
        }
        setReports({
          available: true,
          tornadoReports: counts.tornado,
          hailReports: counts.hail,
          windReports: counts.wind,
          floodReports: counts.flood,
          damageReports: counts.damage,
          windowMinutes: 60,
        });
        return value;
      })
      .catch(() => { setReports(null); return null; })
      .finally(markSettled);

    const all = Promise.allSettled([radarP, lightningP, outlookP, environmentP, reportsP]);
    let timer: ReturnType<typeof setTimeout> | null = null;
    const timeout = new Promise<void>((resolve) => {
      timer = setTimeout(() => { setTimedOut(true); resolve(); }, HSI_TIMEOUT_MS);
    });
    try {
      await Promise.race([all, timeout]);
    } finally {
      if (timer) clearTimeout(timer);
      setLoading(false);
    }
  }, [siteId, siteLat, siteLon]);

  useEffect(() => {
    if (!open) return;
    void load();
  }, [open, load, refreshToken]);

  useEffect(() => {
    if (!contextMenu) return;
    const dismiss = () => setContextMenu(null);
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') dismiss(); };
    window.addEventListener('pointerdown', dismiss);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', dismiss);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [contextMenu]);

  const siteState = siteName.split(',').pop()?.trim() || '';
  const effectiveScopeText = scopeText || (scale === 'state' || scale === 'local' ? siteState : '');
  const areaLabel = hsiAreaLabel({ scale, text: effectiveScopeText || (scale === 'custom' && customPolygon?.length ? 'Drawn operational area' : null) });
  const scopedAlerts = useMemo(
    () => scale === 'custom' && (!customPolygon || customPolygon.length < 3)
      ? []
      : alertsForHsiScope(alerts as unknown as IntensityAlert[], {
        scale,
        text: effectiveScopeText,
        polygon: customPolygon,
      }),
    [alerts, scale, effectiveScopeText, customPolygon]
  );

  const result = useMemo(() => calculateHsi({
    scale,
    areaLabel,
    radar,
    lightning,
    outlook,
    environment,
    reports,
    alerts: scopedAlerts,
    alertsAvailable,
    history,
    now: new Date().toISOString(),
  }), [scale, areaLabel, radar, lightning, outlook, environment, reports, scopedAlerts, alertsAvailable, history]);

  // Trend history is built from real panel results, never from a synthetic
  // curve. A repeated score inside one minute does not add a duplicate point.
  useEffect(() => {
    const score = result.score;
    if (score === null) return;
    const nowMs = Date.now();
    setHistory((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.score === score && nowMs - Date.parse(last.at) < 60_000) return prev;
      return [...prev, { score, at: new Date(nowMs).toISOString() }]
        .filter((point) => nowMs - Date.parse(point.at) <= 6 * 60 * 60 * 1000);
    });
  }, [result.score]);

  const copySummary = useCallback(async () => {
    const lines = [
      `Hazard Severity Index (HSI) — ${areaLabel}`,
      `HSI: ${result.score === null ? 'unavailable' : `${result.score}/100 (${result.bandLabel})`}`,
      result.summary,
      `Confidence: ${result.confidence} (${Math.round(result.confidenceScore * 100)}%) · Trend: ${result.trend} · Near-term: ${result.nearTermHazardScore ?? 'unavailable'}`,
      `Subscores: environment ${result.subscores.environment ?? 'unavailable'}, radar ${result.subscores.radar ?? 'unavailable'}, reports ${result.subscores.reports ?? 'unavailable'}, official ${result.subscores.official ?? 'unavailable'}, impact ${result.subscores.impact ?? 'unavailable'}`,
      `Unavailable inputs: ${result.unavailable.join(', ') || 'none'}`,
      'Deterministic, source-scoped summary from verified app data. Not official and not a warning.',
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
    } catch {
      // Clipboard can be blocked; close the menu without a false success note.
    }
    setContextMenu(null);
  }, [areaLabel, result.score, result.bandLabel, result.summary, result.confidence, result.confidenceScore, result.trend, result.nearTermHazardScore, result.subscores, result.unavailable]);

  if (!open) return null;

  const score = result.score;
  const band = result.band;
  const width = score === null ? 0 : Math.max(2, score);
  const color = band?.color || '#64748b';
  const textColor = result.dataIncomplete ? 'text-amber-300' : band?.text || 'text-slate-400';
  // Partial data: some verified inputs are still missing after loading finished.
  const missingInputs = !radar || !lightning || !outlook || !environment || !reports;
  const partialData = !loading && missingInputs;
  const hsiState = loading ? 'loading' : timedOut ? 'partial' : partialData ? 'partial' : 'ready';
  const subscoreLabels: Record<keyof typeof result.subscores, string> = {
    environment: 'ENV',
    radar: 'RADAR',
    reports: 'GROUND',
    official: 'OFFICIAL',
    impact: 'IMPACT',
  };

  return (
    <div
      data-hsi-panel="true"
      data-hsi-state={hsiState}
      onContextMenu={(event) => { event.preventDefault(); setContextMenu({ x: event.clientX, y: event.clientY }); }}
      className={`pointer-events-auto absolute left-3 top-3 ${PANEL_Z.rail} w-[min(18rem,calc(100vw-1.5rem))] rounded-xl border border-slate-700 hsi-radar-backdrop p-2.5 text-slate-100 shadow-2xl`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] font-black uppercase tracking-[0.12em] text-sky-300">Hazard Severity Index (HSI)</div>
          <div className="truncate text-[10px] text-slate-500">{areaLabel}</div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className={PANEL_CHROME.closeButton}
          aria-label="Close Hazard Severity Index"
        >
          ✕
        </button>
      </div>

      <div className="mt-2 flex items-end gap-2">
        <div className={`text-3xl font-black leading-none ${textColor}`}>{score === null ? '—' : score}</div>
        <div className="min-w-0 flex-1 pb-0.5">
          <div className={`truncate text-[11px] font-bold ${textColor}`}>
            {loading ? `Loading verified inputs… (${inputsSettled}/${HSI_INPUT_TOTAL})` : result.bandLabel}
          </div>
          <div className="text-[10px] text-slate-500">HSI 0–100 · deterministic · not official</div>
        </div>
      </div>

      <div className="mt-2 h-1.5 overflow-hidden rounded-full border border-slate-700 bg-slate-900">
        <div className="h-full transition-all" style={{ width: `${width}%`, backgroundColor: color }} />
      </div>

      {loading && (
        <div className="mt-1.5" data-hsi-progress="true">
          <div className="flex items-center justify-between text-[10px] text-slate-400">
            <span>Verified sources ready</span>
            <span className="font-mono">{inputsSettled}/{HSI_INPUT_TOTAL}</span>
          </div>
          <div className="mt-0.5 h-1 overflow-hidden rounded-full border border-slate-800 bg-slate-900">
            <div className="h-full bg-sky-500 transition-all" style={{ width: `${Math.round((inputsSettled / HSI_INPUT_TOTAL) * 100)}%` }} />
          </div>
        </div>
      )}

      {!loading && (timedOut || partialData) && (
        <div className="mt-1.5 rounded border border-amber-500/40 bg-amber-950/20 px-1.5 py-1 text-[10px] text-amber-200" data-hsi-partial="true">
          {timedOut ? 'PARTIAL DATA — source timeout; showing verified inputs received' : 'PARTIAL DATA — some inputs unavailable; showing verified inputs received'}
        </div>
      )}

      <div className="mt-2 flex items-center justify-between text-[10px] text-slate-400">
        <span>Confidence: {result.confidence} ({Math.round(result.confidenceScore * 100)}%) · {result.sourceCount}/5 categories</span>
        <span>{result.areaCount} areas</span>
      </div>

      <div className="mt-1 flex items-center justify-between text-[10px] text-slate-400">
        <span>
          Trend: {result.trend}
          {result.trendDetails.m15.delta !== null ? ` (15m ${result.trendDetails.m15.delta > 0 ? '+' : ''}${result.trendDetails.m15.delta})` : ''}
        </span>
        <span>Near-term: {result.nearTermHazardScore ?? '—'}</span>
      </div>

      <div className="mt-1 grid grid-cols-5 gap-1 text-center">
        {(Object.keys(subscoreLabels) as Array<keyof typeof result.subscores>).map((key) => (
          <div key={key} className="rounded border border-slate-800 bg-slate-900/40 px-0.5 py-0.5">
            <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{subscoreLabels[key]}</div>
            <div className="font-mono text-[10px] font-bold text-slate-200">{result.subscores[key] ?? '—'}</div>
          </div>
        ))}
      </div>

      {/* Scale views: national / regional / state / local / custom. */}
      <div className="mt-2 border-t border-slate-800 pt-2">
        <div className="text-[10px] font-black uppercase tracking-wider text-slate-500">HSI scale</div>
        <div className="mt-1 flex flex-wrap gap-1">
          {HSI_SCALES.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setScale(item.id)}
              className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                scale === item.id ? 'border-sky-600 bg-sky-900/40 text-sky-200' : 'border-slate-700 text-slate-400 hover:bg-slate-800'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="mt-1 truncate text-[10px] text-slate-500">
          {HSI_SCALES.find((item) => item.id === scale)?.example}
        </div>
        {scale !== 'national' && (
          <input
            value={scopeText}
            onChange={(event) => setScopeText(event.target.value)}
            placeholder={scale === 'custom' ? 'Operational area name' : 'Area name or state'}
            aria-label="HSI area scope"
            className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-200 outline-none"
          />
        )}
        {scale === 'custom' && (
          <div className="mt-1">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onStartDraw}
                className="rounded border border-slate-600 bg-[#111827] px-2 py-0.5 text-[10px] font-bold text-slate-200 hover:bg-slate-700"
              >
                Draw operational area
              </button>
              {customPolygon && customPolygon.length >= 3 && (
                <button
                  type="button"
                  onClick={onClearDraw}
                  className="rounded border border-slate-700 px-2 py-0.5 text-[10px] font-bold text-slate-400 hover:bg-slate-800"
                >
                  Clear ({customPolygon.length} pts)
                </button>
              )}
            </div>
            {(!customPolygon || customPolygon.length < 3) && (
              <div className="mt-1 text-[10px] text-amber-200">DATA INCOMPLETE — draw an area on the map to scope HSI.</div>
            )}
          </div>
        )}
      </div>

      <div className="mt-2 space-y-1">
        {result.contributors.filter((item) => item.points > 0).slice(0, 4).map((item) => (
          <div key={item.id} className="flex items-start justify-between gap-2 text-[10px] leading-tight">
            <div className="min-w-0">
              <div className="truncate font-bold text-slate-200">{item.label}</div>
              <div className="truncate text-slate-500">{item.detail} · {item.source}</div>
            </div>
            <div className="shrink-0 font-mono font-bold text-amber-300">+{item.points}</div>
          </div>
        ))}
        {loading && result.contributors.length === 0 && (
          <div className="text-[10px] text-slate-500">Reading live radar, sounding, reports, lightning, outlook, and alerts…</div>
        )}
        {!loading && result.factors.filter((factor) => factor.effect === 'NEGATIVE').slice(0, 2).map((factor) => (
          <div key={`limit-${factor.id}`} className="flex items-start justify-between gap-2 text-[10px] leading-tight">
            <div className="min-w-0">
              <div className="truncate font-bold text-slate-400">{factor.label}</div>
              <div className="truncate text-slate-500">{factor.detail}</div>
            </div>
            <div className="shrink-0 font-mono font-bold text-slate-500">{factor.points > 0 ? '+' : ''}{factor.points}</div>
          </div>
        ))}
        {!loading && result.contributors.length === 0 && (
          <div className="text-[10px] text-slate-400">{result.summary}</div>
        )}
        {result.dataIncomplete && !loading && (
          <div className="rounded border border-amber-500/40 bg-amber-950/20 px-1.5 py-1 text-[10px] text-amber-200">
            DATA INCOMPLETE — {result.unavailable.slice(0, 3).join(', ')}{result.unavailable.length > 3 ? ` +${result.unavailable.length - 3} more` : ''}
          </div>
        )}
      </div>

      <div className="mt-2 flex items-center justify-between border-t border-slate-800 pt-2 text-[10px] text-slate-500">
        <span className="truncate">{loading ? 'Checking verified sources…' : result.summary}</span>
        <button
          type="button"
          onClick={() => setRefreshToken((v) => v + 1)}
          className="ml-2 shrink-0 rounded border border-slate-700 px-1.5 py-0.5 font-bold text-slate-300 hover:bg-slate-800"
          aria-label="Refresh Hazard Severity Index"
        >
          Refresh
        </button>
      </div>

      <div className="mt-1 text-[10px] text-slate-400">Archived radar backdrop · not live data or an HSI input</div>

      {contextMenu && (
        <div
          data-hsi-context-menu="true"
          role="menu"
          aria-label="Hazard Severity Index actions"
          onPointerDown={(event) => event.stopPropagation()}
          onContextMenu={(event) => event.preventDefault()}
          className="fixed z-[60] w-44 overflow-hidden rounded-lg border border-slate-600 bg-[#0b1220] py-1 text-[11px] text-slate-200 shadow-2xl"
          style={{
            left: Math.min(contextMenu.x, Math.max(0, window.innerWidth - 184)),
            top: Math.min(contextMenu.y, Math.max(0, window.innerHeight - 132)),
          }}
        >
          <button type="button" role="menuitem" className="block w-full px-3 py-1.5 text-left hover:bg-slate-800"
            onClick={() => { setRefreshToken((v) => v + 1); setContextMenu(null); }}>
            Refresh HSI
          </button>
          <button type="button" role="menuitem" className="block w-full px-3 py-1.5 text-left hover:bg-slate-800"
            onClick={() => { void copySummary(); }}>
            Copy summary
          </button>
          <button type="button" role="menuitem" className="block w-full px-3 py-1.5 text-left hover:bg-slate-800"
            onClick={onClose}>
            Hide HSI
          </button>
          <div className="border-t border-slate-800 px-3 py-1 text-[10px] text-slate-500">Deterministic · not official</div>
        </div>
      )}
    </div>
  );
}

export default HsiPanel;
