'use client';

import { useMemo, useState } from 'react';
import type { LiveCrossSectionResult } from '../lib/radar/cross-section-types';

type Props = { data: LiveCrossSectionResult; onClose: () => void; liveUpdates?: boolean; onToggleLiveUpdates?: (enabled: boolean) => void; }

type XsecProduct = LiveCrossSectionResult['product'];

/** Phase 18E: one color ramp per supported product, in the product's own unit. */
function valueColor(product: XsecProduct, value: number): string {
  switch (product) {
    case 'ref': return dbzColor(value);
    case 'vel': return velocityColor(value);
    case 'cc': return ccColor(value);
    case 'zdr': return zdrColor(value);
    case 'kdp': return kdpColor(value);
    case 'phi': return phiColor(value);
    case 'sw': return swColor(value);
    default: return '#64748b';
  }
}

function dbzColor(value: number): string {
  if (value >= 70) return '#ffffff';
  if (value >= 65) return '#9854c6';
  if (value >= 60) return '#f800fd';
  if (value >= 55) return '#d40000';
  if (value >= 50) return '#fd0000';
  if (value >= 45) return '#fd9500';
  if (value >= 40) return '#e5bc00';
  if (value >= 35) return '#fdf802';
  if (value >= 30) return '#008e00';
  if (value >= 25) return '#01c501';
  if (value >= 20) return '#02fd02';
  if (value >= 15) return '#0300f4';
  if (value >= 10) return '#019ff4';
  if (value >= 5) return '#04e9e7';
  return '#64748b';
}

/* Radial velocity in m/s: green inbound → red outbound. */
function velocityColor(value: number): string {
  const magnitude = Math.min(1, Math.abs(value) / 33);
  if (value <= 0) {
    const green = Math.round(120 + 110 * (1 - magnitude));
    const blue = Math.round(60 + 170 * magnitude);
    return `rgb(20, ${green}, ${blue})`;
  }
  return `rgb(${Math.round(225 + 30 * magnitude)}, ${Math.round(210 - 190 * magnitude)}, 25)`;
}

function ccColor(value: number): string {
  if (value >= 0.99) return '#ffffff';
  if (value >= 0.97) return '#00ffff';
  if (value >= 0.95) return '#0064ff';
  if (value >= 0.90) return '#00be00';
  if (value >= 0.85) return '#ffdc00';
  if (value >= 0.80) return '#ff8000';
  return '#dc0000';
}

function zdrColor(value: number): string {
  if (value >= 5) return '#be00d2';
  if (value >= 4) return '#f06400';
  if (value >= 3) return '#ffc800';
  if (value >= 2) return '#b4e600';
  if (value >= 1) return '#00c800';
  if (value >= 0) return '#00becc';
  if (value >= -1) return '#287aff';
  return '#8246c8';
}

function kdpColor(value: number): string {
  if (value >= 5) return '#dc0000';
  if (value >= 3) return '#ffd200';
  if (value >= 2) return '#beb600';
  if (value >= 1) return '#00c800';
  if (value >= 0) return '#00b4dc';
  if (value >= -0.5) return '#3c50e6';
  return '#7800b4';
}

function phiColor(value: number): string {
  if (value >= 300) return '#be00c8';
  if (value >= 240) return '#eb3c3c';
  if (value >= 180) return '#fabebe';
  if (value >= 140) return '#c8c81c';
  if (value >= 100) return '#00c85a';
  if (value >= 60) return '#00bede';
  if (value >= 20) return '#3c50e6';
  return '#3c50e6';
}

function swColor(value: number): string {
  if (value >= 20) return '#be00c8';
  if (value >= 12) return '#e61e14';
  if (value >= 8) return '#ff8c00';
  if (value >= 4) return '#00c850';
  if (value >= 2) return '#00dcdc';
  if (value >= 1) return '#285ad2';
  return '#285ad2';
}

const LEGENDS: Record<XsecProduct, { label: string; unit: string; ticks: Array<{ label: string; value: number }> }> = {
  ref: { label: 'Reflectivity', unit: 'dBZ', ticks: [
    { label: '0–9', value: 5 }, { label: '10–19', value: 15 }, { label: '20–29', value: 25 },
    { label: '30–39', value: 35 }, { label: '40–49', value: 45 }, { label: '50–59', value: 55 },
    { label: '60+', value: 65 },
  ] },
  vel: { label: 'Velocity', unit: 'm/s', ticks: [
    { label: '-33', value: -33 }, { label: '-16', value: -16 }, { label: '0', value: 0 },
    { label: '+16', value: 16 }, { label: '+33', value: 33 },
  ] },
  cc: { label: 'Correlation Coefficient', unit: 'unitless', ticks: [
    { label: '<0.80', value: 0.78 }, { label: '0.85', value: 0.85 }, { label: '0.90', value: 0.9 },
    { label: '0.95', value: 0.95 }, { label: '0.97', value: 0.97 }, { label: '0.99', value: 0.99 },
  ] },
  zdr: { label: 'Differential Reflectivity', unit: 'dB', ticks: [
    { label: '-8', value: -8 }, { label: '-1', value: -1 }, { label: '0', value: 0 },
    { label: '1', value: 1 }, { label: '2', value: 2 }, { label: '4', value: 4 }, { label: '6', value: 6 },
  ] },
  kdp: { label: 'Specific Differential Phase', unit: '°/km', ticks: [
    { label: '-1', value: -1 }, { label: '0', value: 0 }, { label: '1', value: 1 },
    { label: '2', value: 2 }, { label: '3', value: 3 }, { label: '5', value: 5 },
  ] },
  phi: { label: 'Differential Phase', unit: 'degrees', ticks: [
    { label: '10', value: 10 }, { label: '60', value: 60 }, { label: '120', value: 120 },
    { label: '180', value: 180 }, { label: '240', value: 240 }, { label: '300', value: 300 },
  ] },
  sw: { label: 'Spectrum Width', unit: 'm/s', ticks: [
    { label: '1', value: 1 }, { label: '2', value: 2 }, { label: '4', value: 4 },
    { label: '8', value: 8 }, { label: '12', value: 12 }, { label: '20', value: 20 },
  ] },
};

export function CrossSectionModal({ data, onClose, liveUpdates = false, onToggleLiveUpdates }: Props) {
  const [hover, setHover] = useState<{ distanceKm: number; heightFt: number; heightKm: number; rangeKm: number | null; value: number; elevation: number } | null>(null);
  const legend = LEGENDS[data.product] ?? LEGENDS.ref;
  const maxHeightFt = useMemo(
    () => Math.max(1000, ...data.sweeps.flatMap((s) => s.beamHeightFtAboveRadar.filter((v): v is number => v !== null && Number.isFinite(v)))),
    [data],
  );
  const axisMaxFt = Math.max(5000, Math.ceil(maxHeightFt / 5000) * 5000);
  const axisTicks = [0, 0.25, 0.5, 0.75, 1];
  const peak = data.sweeps.reduce((best, s) => {
    const values = s.values.filter((v): v is number => v !== null && Number.isFinite(v));
    return values.length ? Math.max(best, ...values) : best;
  }, Number.NEGATIVE_INFINITY);
  const validGates = data.sweeps.reduce((n, s) => n + s.values.filter((v) => v !== null).length, 0);
  const distanceMi = data.lengthKm * 0.621371;
  const plot = { left: 12, right: 992, top: 12, bottom: 532 };
  const plotWidth = plot.right - plot.left;
  const plotHeight = plot.bottom - plot.top;

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-[#020617]/95 p-2 sm:p-5 font-sans">
      <section className="flex h-[94vh] w-full max-w-7xl flex-col overflow-hidden rounded-2xl border border-sky-700/70 bg-slate-950 shadow-2xl">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-slate-900 px-4 py-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-black text-white">{data.productLabel} Vertical Cross-Section · XSEC</h2>
              <span className="rounded-full border border-emerald-500/50 bg-emerald-950/60 px-2 py-0.5 text-[10px] font-black uppercase text-emerald-300">Live Level II measurements</span>
            </div>
            <p className="mt-1 text-[11px] text-slate-400">{data.siteName} ({data.site}) · Scan {data.scanTime || 'time unavailable'} · {data.source}</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700">Close ✕</button>
        </header>

        <div className="grid grid-cols-2 gap-2 border-b border-white/10 bg-slate-900/50 p-3 sm:grid-cols-4">
          <div className="rounded-lg border border-slate-800 bg-slate-900 p-2"><div className="text-[10px] uppercase text-slate-500">Transect length</div><div className="text-sm font-bold text-white">{data.lengthKm.toFixed(1)} km / {distanceMi.toFixed(1)} mi</div></div>
          <div className="rounded-lg border border-slate-800 bg-slate-900 p-2"><div className="text-[10px] uppercase text-slate-500">Elevation sweeps</div><div className="text-sm font-bold text-white">{data.sweeps.length}</div></div>
          <div className="rounded-lg border border-slate-800 bg-slate-900 p-2"><div className="text-[10px] uppercase text-slate-500">Measured gates</div><div className="text-sm font-bold text-white">{validGates.toLocaleString()}</div></div>
          <div className="rounded-lg border border-slate-800 bg-slate-900 p-2"><div className="text-[10px] uppercase text-slate-500">Peak sampled {data.productLabel.toLowerCase()}</div><div className="text-sm font-bold text-white">{Number.isFinite(peak) ? `${peak.toFixed(data.product === 'cc' ? 3 : 1)} ${data.unit}` : 'DATA UNAVAILABLE'}</div></div>
          <div className="rounded-lg border border-slate-800 bg-slate-900 p-2"><div className="text-[10px] uppercase text-slate-500">Beam height at radar</div><div className="text-sm font-bold text-white">{typeof data.radarElevationFt === 'number' ? `${Math.round(data.radarElevationFt).toLocaleString()} ft` : 'DATA UNAVAILABLE'}</div></div>
          <div className="rounded-lg border border-slate-800 bg-slate-900 p-2"><div className="text-[10px] uppercase text-slate-500">Transect bearing</div><div className="text-sm font-bold text-white">{typeof data.bearingDegrees === 'number' ? `${data.bearingDegrees.toFixed(0)}°` : 'DATA UNAVAILABLE'}</div></div>
          <div className="rounded-lg border border-slate-800 bg-slate-900 p-2"><div className="text-[10px] uppercase text-slate-500">Selected tilt</div><div className="text-sm font-bold text-white">{data.selectedTilt === null ? 'All sweeps' : `${data.selectedTilt}°`}</div></div>
          <div className="rounded-lg border border-slate-800 bg-slate-900 p-2">
            <div className="text-[10px] uppercase text-slate-500">Live updates</div>
            <button type="button" onClick={() => onToggleLiveUpdates?.(!liveUpdates)} className={`w-full rounded border px-2 py-1 text-[10px] font-bold transition ${liveUpdates ? 'border-emerald-500 bg-emerald-950/30 text-emerald-200 hover:border-emerald-400' : 'border-slate-700 text-slate-400 hover:border-slate-400 hover:bg-slate-800'}`}>
              {liveUpdates ? 'On (60s)' : 'Off'}
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-auto p-3 sm:p-5">
          <div className="flex h-full min-h-[360px] flex-col">
            <div className="flex min-h-0 flex-1">
              <div className="flex w-16 shrink-0 flex-col justify-between pb-1 pr-2 text-right text-[10px] tabular-nums text-slate-400">
                {axisTicks.slice().reverse().map((fraction) => (
                  <span key={fraction}>{Math.round(axisMaxFt * fraction).toLocaleString()} ft</span>
                ))}
              </div>
              <div className="relative min-h-0 flex-1 rounded-lg border border-slate-700 bg-[#030712]" onMouseLeave={() => setHover(null)}>
                <svg className="h-full w-full" viewBox="0 0 1000 545" preserveAspectRatio="none" role="img" aria-label={`Measured ${data.productLabel} gates plotted by distance along the transect and estimated beam height above radar level`}>
                  {axisTicks.map((fraction) => {
                    const y = plot.bottom - fraction * plotHeight;
                    return <line key={'y'+fraction} x1={plot.left} x2={plot.right} y1={y} y2={y} stroke="#475569" strokeDasharray="5 7" strokeOpacity=".65" />;
                  })}
                  {axisTicks.map((fraction) => {
                    const x = plot.left + fraction * plotWidth;
                    return <line key={'x'+fraction} x1={x} x2={x} y1={plot.top} y2={plot.bottom} stroke="#334155" strokeDasharray="4 8" strokeOpacity=".55" />;
                  })}
                  {data.sweeps.map((sweep, sweepIndex) => sweep.values.map((value, column) => {
                    const height = sweep.beamHeightFtAboveRadar[column];
                    if (value === null || height === null || !Number.isFinite(height)) return null;
                    const x = plot.left + (data.columns <= 1 ? 0 : column / (data.columns - 1) * plotWidth);
                    const y = plot.bottom - Math.max(0, Math.min(axisMaxFt, height)) / axisMaxFt * plotHeight;
                    const width = Math.max(2.5, plotWidth / Math.max(1, data.columns) * 0.82);
                    // The sweep nearest the operator's selected tilt is outlined
                    // so the transect still answers "what is at my tilt".
                    const isSelectedTilt = data.nearestSweepIndex === sweepIndex;
                    return (
                      <rect
                        key={sweepIndex + '-' + column}
                        x={x - width / 2}
                        y={y - 4}
                        width={width}
                        height="8"
                        rx="1.5"
                        fill={valueColor(data.product, value)}
                        fillOpacity=".96"
                        stroke={isSelectedTilt ? '#38bdf8' : '#020617'}
                        strokeOpacity={isSelectedTilt ? '.95' : '.25'}
                        strokeWidth={isSelectedTilt ? '1.1' : '.6'}
                        onMouseEnter={() => setHover({
                          distanceKm: data.lengthKm * column / Math.max(1, data.columns - 1),
                          heightFt: height,
                          heightKm: height / 3280.839895,
                          rangeKm: sweep.rangeKm?.[column] ?? null,
                          value,
                          elevation: sweep.elevationDegrees,
                        })}
                      >
                        <title>{value.toFixed(data.product === 'cc' ? 3 : 1)} {data.unit} · {Math.round(height).toLocaleString()} ft / ${(height / 3280.839895).toFixed(1)} km above radar level · {sweep.rangeKm?.[column] != null ? sweep.rangeKm[column]!.toFixed(1) + ' km from radar' : 'range n/a'} · {sweep.elevationDegrees.toFixed(2)}° tilt{isSelectedTilt ? ' · nearest selected tilt' : ''}</title>
                      </rect>
                    );
                  }))}
                </svg>
                {validGates === 0 && <div className="absolute inset-0 flex items-center justify-center p-5 text-center text-sm text-amber-300">No valid {data.productLabel.toLowerCase()} gates intersected this transect. No synthetic echoes are displayed.</div>}
                {hover && (
                  <div className="pointer-events-none absolute left-2 top-2 z-10 rounded-lg border border-sky-700 bg-slate-950/95 px-3 py-2 text-[11px] text-white shadow-xl">
                    <div className="font-bold text-sky-300">Measured gate</div>
                    <div>{hover.distanceKm.toFixed(1)} km along transect · {hover.rangeKm != null ? hover.rangeKm.toFixed(1) + ' km from radar' : 'range n/a'}</div>
                    <div>{Math.round(hover.heightFt).toLocaleString()} ft / {hover.heightKm.toFixed(1)} km above radar level</div>
                    <div>{hover.value.toFixed(data.product === 'cc' ? 3 : 1)} {data.unit} · {hover.elevation.toFixed(2)}° tilt{data.nearestSweepIndex !== null && Math.abs(hover.elevation - data.sweeps[data.nearestSweepIndex].elevationDegrees) < 0.01 ? ' · nearest selected tilt' : ''}</div>
                    <div className="text-[9px] text-slate-400">{data.site} · {data.source}</div>
                  </div>
                )}
              </div>
            </div>
            <div className="ml-16 flex justify-between pt-2 text-[10px] tabular-nums text-slate-400">
              {axisTicks.map((fraction) => <span key={fraction}>{(data.lengthKm * fraction).toFixed(0)} km</span>)}
            </div>
            <div className="ml-16 mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-white/10 pt-3">
              <span className="mr-1 text-[10px] font-bold uppercase tracking-wide text-slate-400">{legend.label}</span>
              {legend.ticks.map((item) => (
                <span key={item.label} className="flex items-center gap-1 text-[10px] text-slate-300">
                  <span className="inline-block h-2.5 w-4 rounded-sm" style={{ backgroundColor: valueColor(data.product, item.value) }} />
                  {item.label} {legend.unit}
                </span>
              ))}
            </div>
            <div className="ml-16 mt-2 text-[10px] text-slate-500">Horizontal axis: distance along Point A–B transect · Vertical axis: estimated beam height above radar level (radar elevation {typeof data.radarElevationFt === 'number' ? `${Math.round(data.radarElevationFt).toLocaleString()} ft` : 'DATA UNAVAILABLE'}) · Blue outline marks the sweep nearest the selected tilt</div>
          </div>
        </div>

        <footer className="border-t border-amber-500/30 bg-amber-950/30 px-4 py-3 text-[10px] leading-relaxed text-amber-200">
          {data.note} Heights are approximate above radar level, not terrain-corrected AGL. The display plots measured gates at their estimated beam heights; it does not interpolate a Cartesian 3-D volume. A cross section is a sampling transect, not an updraft, hail-size, or storm-severity diagnosis.
        </footer>
      </section>
    </div>
  );
}
