'use client';

/**
 * Phase 20 — full-screen HSI dashboard.
 *
 * Purpose: make the HSI score explainable. Every number on this surface is
 * either the deterministic `calculateHsi` result, a category score it reports,
 * an observation stored in HSI history, or a linear continuation of the
 * observed slope. Nothing is predicted by a model: there is no machine
 * learning, no neural network, no tornado prediction, and no EF estimate here
 * or anywhere this dashboard reads from.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { WeatherAlert } from '../../lib/alerts/model';
import { PANEL_Z, PANEL_CHROME } from '../../lib/ui/panel-layers';
import {
  alertsForHsiScope,
  calculateHsi,
  hsiAreaLabel,
  HSI_SCALES,
  type HsiHistoryPoint,
  type HsiScaleId,
  type IntensityAlert,
} from '../../lib/hazard-severity';
import {
  buildHsiDashboardSnapshot,
  HSI_CATEGORY_LABELS,
  HSI_CAVEAT,
  type HsiCategoryId,
} from '../../lib/hsi/explain';
import { buildNearTermForecast } from '../../lib/hsi/forecast';
import {
  buildHistoryWindows,
  clearHsiHistory,
  loadHsiHistory,
  storeHsiHistoryPoint,
  HSI_HISTORY_WINDOWS,
  type HsiHistoryEntry,
  type HsiHistoryWindowId,
} from '../../lib/hsi/history-store';
import { HSI_INPUT_SOURCE_COUNT, loadHsiInputs, type HsiInputBundle, type HsiSite, type HsiSourceResolution } from './hsi-input-source';

type Props = {
  open: boolean;
  onClose: () => void;
  site: HsiSite;
  alerts: WeatherAlert[];
  /** True when the alert feed completed successfully, including a true zero. */
  alertsAvailable?: boolean;
  /** Emergency-manager drawn operational area: [lon, lat] points. */
  customPolygon?: Array<[number, number]> | null;
};

const SCALE_LABEL: Record<HsiScaleId, string> = {
  national: 'National',
  regional: 'Regional',
  state: 'State',
  local: 'Local',
  custom: 'Custom',
};

function signed(value: number): string {
  return value > 0 ? `+${value}` : `${value}`;
}

function timeLabel(at: string): string {
  const parsed = Date.parse(at);
  if (!Number.isFinite(parsed)) return '—';
  const date = new Date(parsed);
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const mm = String(date.getUTCMinutes()).padStart(2, '0');
  return `${date.getUTCMonth() + 1}/${date.getUTCDate()} ${hh}:${mm}Z`;
}

export function HsiDashboard({
  open,
  onClose,
  site,
  alerts,
  alertsAvailable,
  customPolygon,
}: Props) {
  const [bundle, setBundle] = useState<HsiInputBundle | null>(null);
  const [resolved, setResolved] = useState<HsiSourceResolution | null>(null);
  const [settledCount, setSettledCount] = useState(0);
  const [timedOut, setTimedOut] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshToken, setRefreshToken] = useState(0);
  const [scale, setScale] = useState<HsiScaleId>('national');
  const [scopeText, setScopeText] = useState('');
  const [history, setHistory] = useState<HsiHistoryEntry[]>([]);
  const [windowId, setWindowId] = useState<HsiHistoryWindowId>('hour');

  /* Restore persisted history once, so the trend graph survives a reload. */
  const historyLoadedRef = useRef(false);
  useEffect(() => {
    if (!open || historyLoadedRef.current) return;
    historyLoadedRef.current = true;
    setHistory(loadHsiHistory());
  }, [open]);

  const load = useCallback(async () => {
    setLoading(true);
    setTimedOut(false);
    setSettledCount(0);
    const outcome = await loadHsiInputs(site, { onSettled: (_resolved, count) => setSettledCount(count) });
    setBundle(outcome.inputs);
    setResolved(outcome.resolved);
    setTimedOut(outcome.timedOut);
    setLoading(false);
  }, [site]);

  useEffect(() => {
    if (!open) return;
    void load();
  }, [open, load, refreshToken]);

  /* Escape closes the dashboard, matching the rest of the workstation. */
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const siteState = site.name.split(',').pop()?.trim() || '';
  const effectiveScopeText = scopeText || (scale === 'state' || scale === 'local' ? siteState : '');
  const areaLabel = hsiAreaLabel({
    scale,
    text: effectiveScopeText || (scale === 'custom' && customPolygon && customPolygon.length >= 3 ? 'Drawn operational area' : null),
  });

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

  const nowIso = useMemo(() => new Date().toISOString(), [refreshToken]);

  const result = useMemo(() => calculateHsi({
    scale,
    areaLabel,
    radar: bundle?.radar ?? null,
    lightning: bundle?.lightning ?? null,
    outlook: bundle?.outlook ?? null,
    environment: bundle?.environment ?? null,
    reports: bundle?.reports ?? null,
    alerts: scopedAlerts,
    alertsAvailable,
    history: history as HsiHistoryPoint[],
    now: nowIso,
  }), [scale, areaLabel, bundle, scopedAlerts, alertsAvailable, history, nowIso]);

  /* Persist each newly observed score, then re-derive history for the graph.
     Nothing is stored while inputs are still loading: a score computed from a
     partially loaded bundle is not an observation and must not enter the
     trend series. */
  const storedScoreRef = useRef<number | null>(null);
  useEffect(() => {
    if (!open || loading) return;
    const score = result.score;
    if (score === null) return;
    if (storedScoreRef.current === score) return;
    storedScoreRef.current = score;
    setHistory(storeHsiHistoryPoint({ at: new Date().toISOString(), score, trend: result.trend }));
  }, [open, loading, result.score, result.trend]);

  const windows = useMemo(() => buildHistoryWindows(history, Date.parse(nowIso)), [history, nowIso]);
  const activeWindow = windows.find((item) => item.id === windowId) ?? windows[0];
  const chartPoints = activeWindow?.points ?? [];

  const forecast = useMemo(
    () => buildNearTermForecast(result.score, chartPoints, Date.parse(nowIso)),
    [result.score, chartPoints, nowIso]
  );

  const explanation = useMemo(() => {
    const categories = (Object.keys(HSI_CATEGORY_LABELS) as HsiCategoryId[]).map((id) => ({
      id,
      label: HSI_CATEGORY_LABELS[id],
      score: result.subscores[id] ?? null,
      weightPercent: Math.round(result.weights[id] * 100),
    }));
    const explained = result.factors.map((factor) => ({
      id: factor.id,
      label: factor.label,
      detail: factor.detail,
      source: factor.source,
      points: factor.points,
      direction: factor.points > 0 ? 'raises' as const : factor.points < 0 ? 'lowers' as const : 'neutral' as const,
    }));
    return {
      positive: explained.filter((item) => item.direction === 'raises').sort((a, b) => b.points - a.points),
      negative: explained.filter((item) => item.direction === 'lowers').sort((a, b) => a.points - b.points),
      neutral: explained.filter((item) => item.direction === 'neutral'),
      categories,
      sources: categories.map((category) => ({
        id: category.id,
        label: category.label,
        available: category.score !== null,
        weightPercent: category.weightPercent,
        reason: category.score === null
          ? `Unavailable for this area; its ${category.weightPercent}% weight contributes nothing to HSI.`
          : null,
      })),
      completenessPercent: Math.round(result.dataCompleteness * 100),
    };
  }, [result]);

  const supernaturSnapshot = useMemo(() => buildHsiDashboardSnapshot({
    areaLabel,
    result,
    history,
    forecast: {
      areaLabel,
      current: result.score,
      confidence: result.confidence,
      trend: result.trend,
      horizons: forecast.map((item) => ({
        minutes: item.minutes,
        label: item.label,
        value: item.value,
        basis: item.basis,
        note: item.note,
        confidence: item.confidence,
        slopePerHour: item.slopePerHour,
      })),
    },
    extraLimits: [
      `Scope: ${areaLabel}. ${result.sourceCount} of 5 categories reported.`,
      `Observed trend history: ${history.length} stored point(s).`,
    ],
  }), [areaLabel, result, history, forecast]);

  if (!open) return null;

  const score = result.score;
  const band = result.band;
  const scoreColor = band?.color || '#64748b';
  const missingSources = explanation.sources.filter((source) => !source.available);
  const trendLabel = result.trend;
  const trendDelta = result.trendDetails.m15.delta ?? result.trendDetails.m30.delta ?? result.trendDetails.m60.delta;

  /* Chart geometry: score on Y (0-100), time on X, drawn inside the box. */
  const chartWidth = 100;
  const chartHeight = 100;
  const chartSeries = chartPoints.length >= 2
    ? chartPoints.map((point, index) => {
      const first = Date.parse(chartPoints[0].at);
      const last = Date.parse(chartPoints[chartPoints.length - 1].at);
      const span = last - first || 1;
      const x = (Date.parse(point.at) - first) / span;
      return { x, y: point.score, at: point.at, score: point.score };
    })
    : [];
  const polyline = chartSeries.length
    ? chartSeries.map((point) => `${(point.x * chartWidth).toFixed(2)},${(chartHeight - point.y).toFixed(2)}`).join(' ')
    : '';

  return (
    <div
      data-hsi-dashboard="true"
      data-hsi-dashboard-state={loading ? 'loading' : timedOut ? 'partial' : 'ready'}
      className={`pointer-events-auto absolute inset-y-0 right-0 ${PANEL_Z.menu} flex w-[calc(100vw-1rem)] flex-col overflow-hidden border-l border-slate-700 bg-[#0b1220] text-slate-100 shadow-2xl sm:w-[min(46rem,calc(60vw-1rem))]`}
    >
      {/* Header */}
      <div className={`${PANEL_CHROME.header} shrink-0`}>
        <div className="min-w-0">
          <div className="text-[11px] font-black uppercase tracking-[0.14em] text-sky-300">HSI Dashboard · Explainability</div>
          <div className="truncate text-[10px] text-slate-500">
            {areaLabel} · {SCALE_LABEL[scale]} scale · deterministic 0–100 · not official
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setRefreshToken((value) => value + 1)}
            className="rounded border border-slate-700 px-2 py-1 text-[10px] font-bold text-slate-300 hover:bg-slate-800"
          >
            Refresh
          </button>
          <button type="button" onClick={onClose} className={PANEL_CHROME.closeButton} aria-label="Close HSI dashboard">
            ✕
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4">
        {loading && (
          <div className="mb-3 rounded border border-sky-700/50 bg-sky-950/20 px-3 py-2 text-[11px] text-sky-200">
            Loading verified inputs… ({settledCount}/{HSI_INPUT_SOURCE_COUNT} sources settled)
          </div>
        )}
        {!loading && timedOut && (
          <div className="mb-3 rounded border border-amber-500/40 bg-amber-950/20 px-3 py-2 text-[10px] text-amber-200">
            PARTIAL DATA — source timeout; showing the verified inputs that arrived.
          </div>
        )}

        {/* TOP SECTION --------------------------------------------------- */}
        <section className="rounded-xl border border-slate-700 bg-slate-900/60 p-3" data-hsi-dashboard-top="true">
          <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
            <div>
              <div className="text-[10px] font-black uppercase tracking-wider text-slate-500">HSI Score</div>
              <div className="flex items-baseline gap-2">
                <div className="text-5xl font-black leading-none" style={{ color: score === null ? '#64748b' : scoreColor }}>
                  {score === null ? '—' : score}
                </div>
                <div className="text-[11px] text-slate-500">/ 100</div>
              </div>
            </div>
            <div>
              <div className="text-[10px] font-black uppercase tracking-wider text-slate-500">Threat Level</div>
              <div className="text-xl font-black leading-tight" style={{ color: score === null ? '#94a3b8' : scoreColor }}>
                {result.bandLabel}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-black uppercase tracking-wider text-slate-500">Confidence</div>
              <div className="text-xl font-black leading-tight text-slate-100">
                {result.confidence}
                <span className="ml-1 text-[11px] font-bold text-slate-500">{Math.round(result.confidenceScore * 100)}%</span>
              </div>
            </div>
            <div>
              <div className="text-[10px] font-black uppercase tracking-wider text-slate-500">Trend</div>
              <div className="text-xl font-black leading-tight text-slate-100">
                {trendLabel}
                {trendDelta !== null && (
                  <span className="ml-1 text-[11px] font-bold text-slate-500">
                    ({trendDelta > 0 ? '+' : ''}{trendDelta})
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full border border-slate-700 bg-slate-900">
            <div className="h-full" style={{ width: `${score === null ? 0 : Math.max(2, score)}%`, backgroundColor: scoreColor }} />
          </div>
          <div className="mt-2 text-[11px] leading-relaxed text-slate-300">{result.summary}</div>
          <div className="mt-1 text-[10px] text-slate-500">{HSI_CAVEAT}</div>
        </section>

        {/* THREAT BREAKDOWN --------------------------------------------- */}
        <section className="mt-3 rounded-xl border border-slate-700 bg-slate-900/60 p-3" data-hsi-dashboard-breakdown="true">
          <h3 className="text-[11px] font-black uppercase tracking-wider text-sky-300">Threat Breakdown</h3>
          <div className="mt-1 text-[10px] text-slate-500">
            Category scores 0–100. Percentages are each category&apos;s fixed weight in the HSI score.
          </div>
          <div className="mt-2 space-y-2">
            {explanation.categories.map((category) => (
              <div key={category.id} className="flex items-center gap-3">
                <div className="w-40 shrink-0 text-[11px] font-bold text-slate-200">{category.label}</div>
                <div className="h-4 min-w-0 flex-1 rounded border border-slate-700 bg-slate-900">
                  <div
                    className="h-full rounded"
                    style={{
                      width: `${category.score === null ? 0 : Math.max(2, category.score)}%`,
                      backgroundColor: category.score === null ? '#334155' : bandColorFor(category.score),
                    }}
                  />
                </div>
                <div className="w-16 shrink-0 text-right font-mono text-[12px] font-bold text-slate-100">
                  {category.score === null ? '—' : category.score}
                </div>
                <div className="w-12 shrink-0 text-right text-[10px] text-slate-500">{category.weightPercent}%</div>
              </div>
            ))}
          </div>
        </section>

        {/* CONTRIBUTING FACTORS ----------------------------------------- */}
        <section className="mt-3 rounded-xl border border-slate-700 bg-slate-900/60 p-3" data-hsi-dashboard-factors="true">
          <h3 className="text-[11px] font-black uppercase tracking-wider text-sky-300">Contributing Factors</h3>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <div>
              <div className="text-[10px] font-black uppercase tracking-wider text-emerald-300">Positive factors</div>
              {explanation.positive.length === 0 && (
                <div className="mt-1 text-[11px] text-slate-500">No measured factor raised the score for this area.</div>
              )}
              <ul className="mt-1 space-y-1">
                {explanation.positive.map((factor) => (
                  <li key={factor.id} className="rounded border border-emerald-800/50 bg-emerald-950/20 px-2 py-1">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[11px] font-bold text-emerald-200">+ {factor.label}</span>
                      <span className="shrink-0 font-mono text-[11px] font-bold text-emerald-300">{signed(factor.points)}</span>
                    </div>
                    <div className="text-[10px] text-slate-400">{factor.detail}</div>
                    <div className="text-[10px] text-slate-500">Source: {factor.source}</div>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">Negative factors</div>
              {explanation.negative.length === 0 && (
                <div className="mt-1 text-[11px] text-slate-500">No measured factor reduced the score for this area.</div>
              )}
              <ul className="mt-1 space-y-1">
                {explanation.negative.map((factor) => (
                  <li key={factor.id} className="rounded border border-slate-700 bg-slate-800/40 px-2 py-1">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[11px] font-bold text-slate-200">− {factor.label}</span>
                      <span className="shrink-0 font-mono text-[11px] font-bold text-slate-400">{signed(factor.points)}</span>
                    </div>
                    <div className="text-[10px] text-slate-400">{factor.detail}</div>
                    <div className="text-[10px] text-slate-500">Source: {factor.source}</div>
                  </li>
                ))}
              </ul>
              {explanation.neutral.length > 0 && (
                <details className="mt-2 text-[10px] text-slate-500">
                  <summary className="cursor-pointer">{explanation.neutral.length} measured factor(s) did not move the score</summary>
                  <ul className="mt-1 space-y-1">
                    {explanation.neutral.map((factor) => (
                      <li key={factor.id} className="text-slate-400">· {factor.label} — {factor.detail}</li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          </div>

          {/* Reasons: the engine's own ordered explanation, shown verbatim
              with its + / − / · coding so the score reads as a sentence. */}
          <div className="mt-3 border-t border-slate-700 pt-2" data-hsi-dashboard-reasons="true">
            <div className="text-[10px] font-black uppercase tracking-wider text-sky-300">Reasons</div>
            {result.reasons.length === 0 && (
              <div className="mt-1 text-[11px] text-slate-500">No reason was produced for this area.</div>
            )}
            <ul className="mt-1 space-y-1">
              {result.reasons.map((reason, index) => (
                <li key={`reason-${index}`} className="flex items-start gap-2 text-[11px] leading-relaxed">
                  <span className="shrink-0 font-mono text-slate-500">·</span>
                  <span className="text-slate-200">{reason}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* TREND GRAPH --------------------------------------------------- */}
        <section className="mt-3 rounded-xl border border-slate-700 bg-slate-900/60 p-3" data-hsi-dashboard-trend="true">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[11px] font-black uppercase tracking-wider text-sky-300">Trend Graph</h3>
            <div className="flex flex-wrap gap-1">
              {HSI_HISTORY_WINDOWS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setWindowId(item.id)}
                  className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                    windowId === item.id
                      ? 'border-sky-600 bg-sky-900/40 text-sky-200'
                      : 'border-slate-700 text-slate-400 hover:bg-slate-800'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-1 text-[10px] text-slate-500">
            Observed HSI history stored on this workstation: {history.length} point(s)
            {activeWindow ? ` · window shows ${activeWindow.sampleCount} over ${activeWindow.spanMinutes === null ? 'a single observation' : `${activeWindow.spanMinutes} minutes`}` : ''}.
          </div>
          <div className="mt-2 rounded border border-slate-700 bg-slate-950 p-2">
            {chartSeries.length >= 2 ? (
              <svg viewBox={`0 0 ${chartWidth} ${chartHeight}`} preserveAspectRatio="none" className="h-40 w-full">
                <line x1="0" y1={chartHeight} x2={chartWidth} y2={chartHeight} stroke="#334155" strokeWidth="0.4" vectorEffect="non-scaling-stroke" />
                <line x1="0" y1="0" x2="0" y2={chartHeight} stroke="#334155" strokeWidth="0.4" vectorEffect="non-scaling-stroke" />
                <polyline
                  points={polyline}
                  fill="none"
                  stroke={result.band?.color ?? '#38bdf8'}
                  strokeWidth="1.6"
                  vectorEffect="non-scaling-stroke"
                />
                {chartSeries.map((point, index) => (
                  <circle key={`${point.at}-${index}`} cx={(point.x * chartWidth).toFixed(2)} cy={(chartHeight - point.y).toFixed(2)} r="0.9" fill="#e2e8f0" />
                ))}
              </svg>
            ) : (
              <div className="flex h-40 items-center justify-center px-4 text-center text-[11px] text-slate-500">
                Not enough observed history in {activeWindow?.label ?? 'this window'} to draw a line. HSI history builds as the
                dashboard is left open across scans; nothing is interpolated to fill the gap.
              </div>
            )}
          </div>
          <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500">
            <span>
              Window: {timeLabel(chartPoints[0]?.at ?? new Date(nowIso).toISOString())}
              {' → '}
              {timeLabel(chartPoints[chartPoints.length - 1]?.at ?? new Date(nowIso).toISOString())}
            </span>
            <span>Y axis 0–100 HSI</span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-3 text-[10px] text-slate-400">
            <span>Engine trend: <b className="text-slate-200">{result.trend}</b></span>
            <span>15 m delta: {result.trendDetails.m15.delta === null ? '—' : signed(result.trendDetails.m15.delta)}</span>
            <span>30 m delta: {result.trendDetails.m30.delta === null ? '—' : signed(result.trendDetails.m30.delta)}</span>
            <span>60 m delta: {result.trendDetails.m60.delta === null ? '—' : signed(result.trendDetails.m60.delta)}</span>
          </div>
          <button
            type="button"
            onClick={() => { clearHsiHistory(); setHistory([]); }}
            className="mt-2 rounded border border-slate-700 px-2 py-1 text-[10px] font-bold text-slate-400 hover:bg-slate-800"
          >
            Clear stored HSI history
          </button>
        </section>

        {/* FORECAST PANEL ------------------------------------------------ */}
        <section className="mt-3 rounded-xl border border-slate-700 bg-slate-900/60 p-3" data-hsi-dashboard-forecast="true">
          <h3 className="text-[11px] font-black uppercase tracking-wider text-sky-300">Forecast Panel · Near-Term Hazard Potential</h3>
          <div className="mt-1 text-[10px] text-slate-500">
            A straight-line continuation of the observed HSI slope. This is near-term hazard potential for the selected area —
            it is not a tornado prediction, not a storm forecast, and not a probability.
          </div>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            <div className="rounded border border-slate-700 bg-slate-950 px-3 py-2">
              <div className="text-[10px] font-black uppercase tracking-wider text-slate-500">Current HSI</div>
              <div className="text-3xl font-black leading-none text-slate-100">{score === null ? '—' : score}</div>
              <div className="mt-1 text-[10px] text-slate-500">Measured now from verified inputs</div>
            </div>
            {forecast.map((estimate) => (
              <div key={estimate.minutes} className="rounded border border-slate-700 bg-slate-950 px-3 py-2">
                <div className="text-[10px] font-black uppercase tracking-wider text-slate-500">{estimate.label}</div>
                <div className="text-3xl font-black leading-none text-slate-100">
                  {estimate.value === null ? '—' : estimate.value}
                </div>
                <div className="mt-1 text-[10px] text-slate-500">
                  {estimate.value === null ? 'Unavailable — insufficient observed history' : estimate.note}
                </div>
                <div className="mt-1 text-[10px] text-slate-500">
                  Projection confidence: <b className="text-slate-300">{estimate.confidence}</b>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-2 text-[10px] text-slate-500">
            Engine near-term hazard score: {result.nearTermHazardScore === null ? 'unavailable' : `${result.nearTermHazardScore}/100`} ·
            Score confidence: {result.confidence} ({Math.round(result.confidenceScore * 100)}%)
          </div>
        </section>

        {/* TRANSPARENCY -------------------------------------------------- */}
        <section className="mt-3 rounded-xl border border-slate-700 bg-slate-900/60 p-3" data-hsi-dashboard-transparency="true">
          <h3 className="text-[11px] font-black uppercase tracking-wider text-sky-300">Transparency</h3>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <div>
              <div className="text-[10px] font-black uppercase tracking-wider text-emerald-300">Available sources</div>
              <ul className="mt-1 space-y-1">
                {explanation.sources.filter((source) => source.available).map((source) => (
                  <li key={source.id} className="flex items-center justify-between rounded border border-emerald-800/50 bg-emerald-950/20 px-2 py-1 text-[11px]">
                    <span className="font-bold text-emerald-200">{source.label}</span>
                    <span className="text-emerald-300">Available · {source.weightPercent}% weight</span>
                  </li>
                ))}
                {explanation.sources.filter((source) => source.available).length === 0 && (
                  <li className="text-[11px] text-slate-500">No verified source reported for this area.</li>
                )}
              </ul>
            </div>
            <div>
              <div className="text-[10px] font-black uppercase tracking-wider text-amber-300">Unavailable sources</div>
              <ul className="mt-1 space-y-1">
                {missingSources.map((source) => (
                  <li key={source.id} className="rounded border border-amber-800/50 bg-amber-950/20 px-2 py-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-bold text-amber-200">{source.label}</span>
                      <span className="text-amber-300">Unavailable · {source.weightPercent}% weight</span>
                    </div>
                    <div className="text-[10px] text-slate-400">{source.reason}</div>
                  </li>
                ))}
                {missingSources.length === 0 && (
                  <li className="text-[11px] text-slate-500">All five categories reported for this area.</li>
                )}
              </ul>
            </div>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            <Metric label="Sources reporting" value={`${result.sourceCount}/${HSI_INPUT_SOURCE_COUNT}`} />
            <Metric label="Data completeness" value={`${explanation.completenessPercent}%`} />
            <Metric label="Unavailable inputs" value={String(result.unavailable.length)} />
          </div>
          {result.unavailable.length > 0 && (
            <div className="mt-2 text-[10px] leading-relaxed text-amber-200">
              DATA INCOMPLETE — {result.unavailable.slice(0, 8).join(', ')}
              {result.unavailable.length > 8 ? ` +${result.unavailable.length - 8} more` : ''}
            </div>
          )}

          {/* Confidence drivers: the three weighted components the engine used
              and the caps that held the level down. */}
          <div className="mt-3 border-t border-slate-700 pt-2" data-hsi-dashboard-confidence-drivers="true">
            <div className="text-[10px] font-black uppercase tracking-wider text-sky-300">Confidence drivers</div>
            <div className="mt-1 text-[10px] leading-snug text-slate-500">
              Confidence is completeness (50%), source agreement (30%) and input recency (20%), re-weighted by
              whichever components are present. Each value is 0-1.
            </div>
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              <Metric label="Completeness" value={pct(result.confidenceDetail.components.completeness)} />
              <Metric label="Agreement" value={pct(result.confidenceDetail.components.agreement)} />
              <Metric label="Recency" value={pct(result.confidenceDetail.components.recency)} />
            </div>
            {result.confidenceDetail.caps.length > 0 ? (
              <ul className="mt-2 space-y-1">
                {result.confidenceDetail.caps.map((cap, index) => (
                  <li key={`cap-${index}`} className="flex items-start gap-2 text-[11px] leading-relaxed">
                    <span className="shrink-0 font-bold text-amber-400">↓</span>
                    <span className="text-amber-200">{cap}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="mt-2 text-[11px] text-emerald-300">No cap held the confidence level down for this area.</div>
            )}
          </div>
        </section>

        {/* MESOAI / SUPERNATUR PREPARATION ------------------------------- */}
        <section className="mt-3 rounded-xl border border-slate-700 bg-slate-900/60 p-3" data-hsi-dashboard-mesoai="true">
          <h3 className="text-[11px] font-black uppercase tracking-wider text-sky-300">MesoAI Preparation (Supernatur-ready)</h3>
          <div className="mt-1 text-[10px] text-slate-500">
            Deterministic explanation, threat-summary and forecast-summary structures produced for a future generation layer.
            No text is generated here: these are the structured inputs a separately gated layer would render.
            No machine learning, no neural network, no EF prediction.
          </div>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            <Metric label="Explanation factors" value={`${supernaturSnapshot.explanation.positive.length}+ / ${supernaturSnapshot.explanation.negative.length}−`} />
            <Metric label="Threat drivers" value={String(supernaturSnapshot.threat.primaryDrivers.length)} />
            <Metric label="Forecast horizons" value={String(supernaturSnapshot.forecast.horizons.length)} />
          </div>
          <div className="mt-2 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] leading-relaxed text-slate-300">
            {supernaturSnapshot.threat.headline}
          </div>
          <details className="mt-2">
            <summary className="cursor-pointer text-[10px] font-bold uppercase tracking-wider text-slate-400">
              View explanation payload ({supernaturSnapshot.schema})
            </summary>
            <pre className="mt-1 max-h-52 overflow-auto rounded border border-slate-700 bg-slate-950 p-2 text-[10px] text-slate-300">
              {JSON.stringify(supernaturSnapshot, null, 2)}
            </pre>
          </details>
        </section>

        {/* FOOTER -------------------------------------------------------- */}
        <section className="mt-3 rounded-xl border border-slate-700 bg-slate-900/60 p-3">
          <div className="text-[10px] font-black uppercase tracking-wider text-slate-500">Scope</div>
          <div className="mt-1 flex flex-wrap gap-1">
            {HSI_SCALES.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setScale(item.id)}
                className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                  scale === item.id
                    ? 'border-sky-600 bg-sky-900/40 text-sky-200'
                    : 'border-slate-700 text-slate-400 hover:bg-slate-800'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
          {scale !== 'national' && (
            <input
              value={scopeText}
              onChange={(event) => setScopeText(event.target.value)}
              placeholder={scale === 'custom' ? 'Operational area name' : 'Area name or state'}
              aria-label="HSI dashboard area scope"
              className="mt-2 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-200 outline-none"
            />
          )}
          <div className="mt-2 text-[10px] leading-relaxed text-slate-500">
            {site.name} ({site.id}) · deterministic · source-scoped · {HSI_CAVEAT}
          </div>
        </section>
      </div>
    </div>
  );
}

/** Phase 20: confidence components are 0-1; an absent component says so. */
function pct(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'DATA UNAVAILABLE';
  return `${Math.round(value * 100)}%`;
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded border border-slate-700 bg-slate-950 px-3 py-2">
      <div className="text-[10px] font-black uppercase tracking-wider text-slate-500">{label}</div>
      <div className="text-lg font-black leading-tight text-slate-100">{value}</div>
    </div>
  );
}

/** Category bar color by band, reused from the published HSI band palette. */
function bandColorFor(score: number): string {
  if (score >= 96) return '#7f1d1d';
  if (score >= 86) return '#dc2626';
  if (score >= 71) return '#ef4444';
  if (score >= 51) return '#f97316';
  if (score >= 31) return '#eab308';
  if (score >= 16) return '#38bdf8';
  if (score >= 6) return '#84cc16';
  return '#22c55e';
}

export default HsiDashboard;