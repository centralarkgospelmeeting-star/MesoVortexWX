'use client';

import { useMemo, useState } from 'react';

type VerticalProfileLevel = {
  sweep: number;
  elevationDegrees: number;
  heightFtAboveRadar: number | null;
  heightKmAboveRadar: number | null;
  rangeKm: number;
  slantRangeKm: number;
  tiltDegrees: number;
  values: { ref: number | null; vel: number | null; cc: number | null; zdr: number | null };
  hasData: boolean;
};

type VerticalProfileData = {
  site: string;
  siteName: string;
  scanTime: string;
  source: string;
  point: { lon: number; lat: number };
  rangeKm: number;
  bearingDegrees: number;
  radarElevationFt: number;
  levels: VerticalProfileLevel[];
  note: string;
};

type Props = { data: VerticalProfileData; onClose: () => void };

function valueColor(key: string, value: number): string {
  switch (key) {
    case 'ref':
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
    case 'vel': {
      const magnitude = Math.min(1, Math.abs(value) / 33);
      if (value <= 0) {
        const green = Math.round(120 + 110 * (1 - magnitude));
        const blue = Math.round(60 + 170 * magnitude);
        return `rgb(20, ${green}, ${blue})`;
      }
      return `rgb(${Math.round(225 + 30 * magnitude)}, ${Math.round(210 - 190 * magnitude)}, 25)`;
    }
    case 'cc':
      if (value >= 0.99) return '#ffffff';
      if (value >= 0.97) return '#00ffff';
      if (value >= 0.95) return '#0064ff';
      if (value >= 0.90) return '#00be00';
      if (value >= 0.85) return '#ffdc00';
      if (value >= 0.80) return '#ff8000';
      return '#dc0000';
    case 'zdr':
      if (value >= 5) return '#be00d2';
      if (value >= 4) return '#f06400';
      if (value >= 3) return '#ffc800';
      if (value >= 2) return '#b4e600';
      if (value >= 1) return '#00c800';
      if (value >= 0) return '#00becc';
      if (value >= -1) return '#287aff';
      return '#8246c8';
    default:
      return '#64748b';
  }
}

export function VerticalProfileModal({ data, onClose }: Props) {
  const levels = data.levels;
  const maxHeightFt = useMemo(
    () => Math.max(1000, ...levels.filter((l) => l.heightFtAboveRadar != null).map((l) => l.heightFtAboveRadar!)),
    [levels],
  );
  const axisMaxFt = Math.max(5000, Math.ceil(maxHeightFt / 5000) * 5000);
  const plot = { left: 60, right: 340, top: 20, bottom: 280 };
  const plotWidth = plot.right - plot.left;
  const plotHeight = plot.bottom - plot.top;

  const cols = ['ref', 'vel', 'cc', 'zdr'] as const;
  const colLabels: Record<string, string> = { ref: 'Ref', vel: 'Vel', cc: 'CC', zdr: 'ZDR' };
  const colUnits: Record<string, string> = { ref: 'dBZ', vel: 'm/s', cc: '', zdr: 'dB' };

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-[#020617]/90 p-4 font-sans">
      <section className="flex h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-cyan-700/70 bg-slate-950 shadow-2xl">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-slate-900 px-4 py-3">
          <div>
            <h2 className="text-base font-black text-white">Vertical Storm Structure · {data.site}</h2>
            <p className="mt-1 text-[11px] text-slate-400">{data.siteName} · {data.point.lat.toFixed(3)}, {data.point.lon.toFixed(3)} · {data.rangeKm.toFixed(1)} km from radar · Scan {data.scanTime || 'time unavailable'}</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700">Close ✕</button>
        </header>

        <div className="grid grid-cols-4 gap-2 border-b border-white/10 bg-slate-900/50 p-3">
          <div className="rounded-lg border border-slate-800 bg-slate-900 p-2"><div className="text-[10px] uppercase text-slate-500">Levels</div><div className="text-sm font-bold text-white">{levels.length}</div></div>
          <div className="rounded-lg border border-slate-800 bg-slate-900 p-2"><div className="text-[10px] uppercase text-slate-500">Max height</div><div className="text-sm font-bold text-white">{typeof data.radarElevationFt === 'number' ? `${Math.round(data.radarElevationFt).toLocaleString()} ft radar elev.` : 'DATA UNAVAILABLE'}</div></div>
          <div className="rounded-lg border border-slate-800 bg-slate-900 p-2"><div className="text-[10px] uppercase text-slate-500">Beam model</div><div className="text-sm font-bold text-white">4/3 earth</div></div>
          <div className="rounded-lg border border-slate-800 bg-slate-900 p-2"><div className="text-[10px] uppercase text-slate-500">Source</div><div className="text-sm font-bold text-white">NEXRAD Level II</div></div>
        </div>

        <div className="min-h-0 flex-1 overflow-auto p-3 sm:p-5">
          <div className="flex min-h-0 flex-1">
            {/* Vertical axis labels (height) */}
            <div className="flex w-20 shrink-0 flex-col justify-between pb-2 pr-2 text-right text-[10px] tabular-nums text-slate-400">
              {[0, 0.25, 0.5, 0.75, 1].map((fraction) => (
                <span key={fraction}>{Math.round(axisMaxFt * fraction).toLocaleString()} ft</span>
              ))}
            </div>
            <div className="relative min-h-0 flex-1 rounded-lg border border-slate-700 bg-[#030712]">
              <svg className="h-full w-full" viewBox="0 0 400 330" preserveAspectRatio="none" role="img" aria-label="Vertical profile of reflectivity, velocity, CC and ZDR by height above radar level">
                {/* Height grid lines */}
                {[0, 0.25, 0.5, 0.75, 1].map((fraction) => {
                  const y = plot.bottom - fraction * plotHeight;
                  return <line key={'y'+fraction} x1={plot.left} x2={plot.right} y1={y} y2={y} stroke="#475569" strokeDasharray="5 7" strokeOpacity=".65" />;
                })}
                {/* Product columns */}
                {cols.map((col, ci) => {
                  const x = plot.left + (ci + 0.5) / cols.length * plotWidth;
                  const colWidth = plotWidth / cols.length * 0.7;
                  return levels.map((level, li) => {
                    const value = level.values[col];
                    const height = level.heightFtAboveRadar;
                    if (value === null || height === null || !Number.isFinite(height)) return null;
                    const y = plot.bottom - Math.max(0, Math.min(axisMaxFt, height)) / axisMaxFt * plotHeight;
                    const barHeight = Math.max(3, plotHeight / Math.max(1, levels.length) * 0.8);
                    return (
                      <rect
                        key={col + '-' + li}
                        x={x - colWidth / 2}
                        y={y - barHeight / 2}
                        width={colWidth}
                        height={barHeight}
                        rx="1"
                        fill={valueColor(col, value)}
                        fillOpacity=".95"
                      >
                        <title>{`${colLabels[col]} ${value.toFixed(col === 'cc' ? 3 : 1)} ${colUnits[col]} · ${Math.round(height).toLocaleString()} ft · ${level.elevationDegrees.toFixed(2)}° tilt`}</title>
                      </rect>
                    );
                  });
                })}
              </svg>
              <div className="absolute bottom-0 left-0 w-full flex justify-between px-1 text-[9px] text-slate-400">
                {cols.map((col, ci) => (
                  <span key={col} className="text-center">{colLabels[col]}</span>
                ))}
              </div>
            </div>
          </div>

          {/* Legend */}
          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-white/10 pt-3">
            <span className="mr-1 text-[10px] font-bold uppercase tracking-wide text-slate-400">Levels (ground → upper)</span>
            {levels.map((level) => (
              <span key={level.sweep} className="flex items-center gap-1 text-[10px] text-slate-300">
                <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: '#38bdf8' }} />
                {level.elevationDegrees.toFixed(2)}° · {level.heightFtAboveRadar != null ? level.heightFtAboveRadar.toLocaleString() + ' ft' : 'n/a'}
              </span>
            ))}
          </div>

          <div className="mt-2 text-[10px] leading-relaxed text-slate-500">
            Vertical axis: estimated beam height above radar level (radar elevation {typeof data.radarElevationFt === 'number' ? `${Math.round(data.radarElevationFt).toLocaleString()} ft` : 'DATA UNAVAILABLE'}) · Each block is a measured gate from an actual elevation sweep at the nearest radial · No synthetic profiles are fabricated · {data.note}
          </div>
        </div>

        <footer className="border-t border-amber-500/30 bg-amber-950/30 px-4 py-3 text-[10px] leading-relaxed text-amber-200">
          {data.note}
        </footer>
      </section>
    </div>
  );
}
