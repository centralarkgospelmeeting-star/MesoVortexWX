'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { DATA_UNAVAILABLE, formatMinutes, formatTemp, formatWind, stationDetailFields } from '../../lib/surface/station-model';
import { OBSERVATION_MASTER_LAYERS, SURFACE_LAYERS, SURFACE_NETWORKS, type SurfaceLayerId, type StationPlot } from '../../lib/surface/types';
import { FlightCategoryBadge } from './FlightCategoryBadge';
import { stationHistory } from '../../lib/surface/station-history';
import { ObservationModeBar } from './ObservationModeBar';
import { stormReportsNearStation, type StationStormReport } from '../../lib/surface/storm-reports';

export type SurfaceLayerStatus = 'idle' | 'loading' | 'ready' | 'error' | 'unavailable';

type Props = {
  layers: Record<SurfaceLayerId, boolean>;
  statuses: Record<SurfaceLayerId, SurfaceLayerStatus>;
  counts: Record<SurfaceLayerId, number>;
  stations: StationPlot[];
  errors: Partial<Record<SurfaceLayerId, string>>;
  onToggle: (layer: SurfaceLayerId, enabled: boolean) => void;
  onFocusStation: (station: StationPlot) => void;
  selectedStation?: StationPlot | null;
  onClearStation?: () => void;
  favoriteIds?: string[];
  onToggleFavorite?: (station: StationPlot) => void;
  favorites?: Array<{ id: string; stationId: string; name: string | null; icao: string | null; network: string; kind: string }>;
  onFocusFavorite?: (favorite: { id: string; stationId: string; name: string | null; icao: string | null; network: string; kind: string; lat: number; lon: number }) => void;
  observationMode?: boolean;
  observationSubMode?: 'observation' | 'surface-analysis' | 'station-inspection';
  stormReports?: any[];
  onToggleObservationMode?: () => void;
  onSetObservationSubMode?: (mode: 'observation' | 'surface-analysis' | 'station-inspection') => void;
};

const STATUS_TONE: Record<SurfaceLayerStatus, string> = {
  idle: 'text-slate-500',
  loading: 'text-sky-300',
  ready: 'text-emerald-300',
  error: 'text-red-300',
  unavailable: 'text-amber-300',
};

export function SurfaceLayersPanel({ layers, statuses, counts, stations, errors, onToggle, onFocusStation, selectedStation, onClearStation, favoriteIds = [], onToggleFavorite, favorites = [], onFocusFavorite, observationMode = false, observationSubMode = 'observation', onToggleObservationMode = () => {}, onSetObservationSubMode = () => {}, stormReports = [] }: Props): ReactNode {
  const [stationSearch, setStationSearch] = useState('');
  const sorted = useMemo(
    () => [...stations].sort((a, b) => (a.ageMinutes ?? Infinity) - (b.ageMinutes ?? Infinity)),
    [stations]
  );
  const filtered = useMemo(() => {
    const q = stationSearch.trim().toLowerCase();
    if (!q) return sorted;
    return sorted.filter((s) =>
      s.stationId.toLowerCase().includes(q) ||
      (s.icao || '').toLowerCase().includes(q) ||
      (s.iata || '').toLowerCase().includes(q) ||
      (s.name || '').toLowerCase().includes(q) ||
      (s.city || '').toLowerCase().includes(q) ||
      String(s.network).toLowerCase().includes(q)
    );
  }, [sorted, stationSearch]);
  const selectedDetails = useMemo(
    () => (selectedStation ? stationDetailFields(selectedStation) : []),
    [selectedStation]
  );

  const masterEnabled = layers.observations;
  const enabledGranular = OBSERVATION_MASTER_LAYERS.filter((id) => layers[id]);
  const masterStatus: SurfaceLayerStatus = !masterEnabled
    ? 'idle'
    : enabledGranular.some((id) => statuses[id] === 'loading')
      ? 'loading'
      : enabledGranular.some((id) => statuses[id] === 'error')
        ? 'error'
        : enabledGranular.some((id) => statuses[id] === 'ready')
          ? 'ready'
          : 'unavailable';
  const masterCount = enabledGranular.reduce((sum, id) => sum + (counts[id] ?? 0), 0);

  return (
    <div className="space-y-2 text-[10px] text-slate-300">
      <ObservationModeBar
        observationMode={observationMode}
        subMode={observationSubMode}
        onToggle={onToggleObservationMode}
        onSubMode={onSetObservationSubMode}
      />
      <div className="flex items-center justify-between border-b border-slate-700 pb-1.5">
        <span className="font-black uppercase tracking-wider text-sky-300">Surface observations</span>
        <span className="font-mono text-slate-500">{filtered.length}/{sorted.length} plotted</span>
      </div>

      {selectedStation && (
        <div data-station-detail="true" className="rounded border border-sky-700/60 bg-[#0b1220] p-2">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate text-[12px] font-black text-white">
                {selectedStation.stationId}
                {selectedStation.name ? <span className="ml-1 font-semibold text-slate-300">· {selectedStation.name}</span> : null}
              </div>
              <div className="text-[10px] text-slate-500">
                {selectedStation.network.toUpperCase()}{selectedStation.stationType ? ` · ${selectedStation.stationType}` : ''} · {selectedStation.lat.toFixed(4)}, {selectedStation.lon.toFixed(4)}
                {selectedStation.quality === 'stale' ? ' · STALE' : selectedStation.quality === 'unavailable' ? ' · INCOMPLETE' : ''}
              </div>
              <div className="mt-1 flex items-center gap-2 text-[10px] text-slate-500">
                <FlightCategoryBadge category={selectedStation.flightCategory} size="lg" />
                <span>ICAO {selectedStation.icao || 'DATA UNAVAILABLE'} · Elev {selectedStation.elevationM === null ? 'DATA UNAVAILABLE' : `${Math.round(selectedStation.elevationM)} m`} · Age {formatMinutes(selectedStation.ageMinutes)}</span>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button type="button" onClick={() => onFocusStation(selectedStation)} className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-slate-200 hover:bg-slate-700">Recenter</button>
              <button type="button" onClick={onClearStation} className="rounded px-1.5 py-0.5 text-[10px] font-bold text-slate-400 hover:bg-slate-800 hover:text-white" aria-label="Close station detail">✕</button>
            </div>
          </div>
          <div className="mt-1.5 grid grid-cols-2 gap-x-2 gap-y-0.5 font-mono">
            {selectedDetails.map((detail) => (
              <div key={detail.label} className="flex min-w-0 items-baseline justify-between gap-1 border-t border-slate-900 py-0.5">
                <span className="truncate text-slate-500">{detail.label}</span>
                <span className={`truncate text-right ${detail.source === 'unavailable' ? 'text-amber-300/80' : 'text-slate-200'}`} title={detail.value}>{detail.value}</span>
              </div>
            ))}
          </div>
          <div className="mt-1.5 border-t border-slate-800 pt-1.5">
            <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">Station history</div>
            {(() => { const h = stationHistory(selectedStation); const rows = [
              { label: 'Temperature trend', t: h.temperature },
              { label: 'Dewpoint trend', t: h.dewpoint },
              { label: 'Pressure trend', t: h.pressure },
              { label: 'Wind trend', t: h.wind },
            ]; return (
              <div className="mt-1 grid grid-cols-2 gap-x-2 gap-y-0.5 font-mono">
                {rows.map((r) => (
                  <div key={r.label} className="flex justify-between gap-1 border-t border-slate-900 py-0.5">
                    <span className="truncate text-slate-500">{r.label}</span>
                    <span className={`truncate text-right ${r.t.available ? 'text-slate-200' : 'text-amber-300/80'}`}>{r.t.summary}</span>
                  </div>
                ))}
              </div>
            ); })()}
            <div className="mt-1 text-[10px] text-slate-500">No synthetic history; DATA UNAVAILABLE when source lacks a real series.</div>
          </div>
          <div className="mt-1.5 border-t border-slate-800 pt-1.5" data-station-storm-reports="true">
            <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">Storm reports</div>
            {(() => { const reps = stormReportsNearStation(selectedStation, stormReports); if (reps.length === 0) return <div className="text-[10px] text-slate-500">DATA UNAVAILABLE — no nearby Spotter / mPING / LSR.</div>; return (
              <div className="mt-1 space-y-1">
                {reps.slice(0, 5).map((r) => (
                  <div key={r.id} className="rounded border border-slate-800 bg-[#0b1220] px-1.5 py-1 text-[10px]">
                    <span className="font-bold text-amber-300">{r.kind}</span> · {r.hazard || 'Report'}{r.notes ? ` · ${r.notes}` : ''} <span className="text-slate-500">· {r.distanceM !== null ? `${Math.round(r.distanceM)}m` : ''}</span>
                  </div>
                ))}
              </div>
            ); })()}
            <div className="mt-1 text-[10px] text-slate-500">Spotter + mPING + LSR with station; no synthetic reports.</div>
          </div>
        </div>
      )}

      {/* Single OBSERVATIONS master toggle: enables all supported networks at once. */}
      <div className="flex items-center gap-2 rounded border border-slate-800 bg-[#0b1220] px-1.5 py-1">
        <input
          type="checkbox"
          checked={masterEnabled}
          onChange={(e) => onToggle('observations', e.target.checked)}
          aria-label="Toggle OBSERVATIONS"
          className="h-3 w-3 accent-sky-500"
        />
        <span className="w-36 font-bold text-slate-200">OBSERVATIONS</span>
        <span className={`w-14 font-mono ${STATUS_TONE[masterStatus]}`}>
          {masterStatus === 'unavailable' ? 'NO DATA' : masterStatus === 'loading' ? 'LOADING' : masterStatus === 'error' ? 'ERROR' : masterCount}
        </span>
        <span className="truncate text-slate-500">{masterEnabled ? 'All verified networks plot together' : 'Off — no observation networks'}</span>
      </div>

      {/* Advanced users may narrow networks; hidden behind a collapsed control. */}
      <details className="border-t border-slate-800 pt-1.5">
        <summary className="cursor-pointer font-black uppercase tracking-wider text-slate-400">Network-specific controls (advanced)</summary>
        <div className="mt-1 space-y-1">
          {SURFACE_LAYERS.filter((layer) => layer.id !== 'observations').map((layer) => {
            const enabled = masterEnabled || layers[layer.id];
            const status = statuses[layer.id];
            return (
              <div key={layer.id} className="flex items-center gap-2 rounded border border-slate-800 bg-[#0b1220] px-1.5 py-1">
                <input
                  type="checkbox"
                  checked={enabled}
                  disabled={masterEnabled}
                  onChange={(e) => onToggle(layer.id, e.target.checked)}
                  aria-label={`Toggle ${layer.name}`}
                  className="h-3 w-3 accent-sky-500 disabled:opacity-50"
                />
                <span className="w-36 font-bold text-slate-200">{layer.name}</span>
                <span className={`w-14 font-mono ${STATUS_TONE[status]}`}>
                  {status === 'unavailable' ? 'NO DATA' : status === 'loading' ? 'LOADING' : status === 'error' ? 'ERROR' : `${counts[layer.id] ?? 0}`}
                </span>
                <span className="truncate text-slate-500">{layer.note}</span>
              </div>
            );
          })}
        </div>
      </details>

      {Object.entries(errors).map(([layer, message]) => {
        const label = SURFACE_LAYERS.find((l) => l.id === layer)?.name ?? layer.toUpperCase();
        return (
          <div key={layer} className="rounded border border-red-500/30 bg-red-950/20 px-1.5 py-1 text-red-300">
            {label}: {message}
          </div>
        );
      })}

      <div className="border-t border-slate-800 pt-1.5" data-favorite-stations="true">
        <div className="mb-1 font-black uppercase tracking-wider text-slate-400">Favorite stations</div>
        {favorites.length === 0 ? (
          <div className="text-slate-500">No favorites. Star a station, airport, or observation site.</div>
        ) : (
          <div className="flex flex-wrap gap-1">
            {favorites.map((f) => (
              <button key={f.id} type="button" onClick={() => onFocusFavorite?.(f as any)} className="rounded border border-slate-700 bg-[#0b1220] px-1.5 py-1 text-[10px] font-bold text-slate-200 hover:border-amber-500/60 hover:bg-amber-950/20" title={`${f.kind} · ${f.network}`}>
                <span className="text-amber-300">★</span> {f.name || f.icao || f.stationId}
                <span className="ml-1 text-[10px] text-slate-500">{f.kind}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="border-t border-slate-800 pt-1.5">
        <div className="mb-1 font-black uppercase tracking-wider text-slate-400">Station plots</div>
        <input
          value={stationSearch}
          onChange={(e) => setStationSearch(e.target.value)}
          placeholder="Search ICAO, IATA, station name, city…"
          aria-label="Search stations"
          data-station-search="true"
          className="mb-1 w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-[11px] text-slate-200 outline-none placeholder:text-slate-600"
        />
        {filtered.length === 0 ? (
          <div className="rounded border border-slate-800 bg-[#0b1220] px-1.5 py-2 text-slate-500">
            {DATA_UNAVAILABLE} — enable a verified layer or adjust search for the current map area.
          </div>
        ) : (
          <div className="max-h-[42vh] space-y-0.5 overflow-y-auto pr-1 font-mono">
            {filtered.map((station) => {
              const details = stationDetailFields(station);
              return (
                <button
                  type="button"
                  key={station.id}
                  onClick={() => onFocusStation(station)}
                  aria-pressed={selectedStation?.id === station.id}
                  title={details.map((d) => `${d.label}: ${d.value}`).join('\n')}
                  className={`flex w-full items-center gap-1.5 rounded border px-1.5 py-1 text-left hover:border-sky-500/60 hover:bg-sky-950/20 ${
                    selectedStation?.id === station.id ? 'border-sky-500 bg-sky-950/30' : ''
                  } ${
                    station.quality === 'stale' ? 'border-amber-500/40' : station.quality === 'unavailable' ? 'border-slate-800' : 'border-slate-800'
                  }`}
                >
                  <span className={`min-w-0 flex-1 truncate font-black ${station.quality === 'stale' ? 'text-amber-300' : 'text-sky-300'}`} title={station.stationId}>
                    {station.name || station.stationId}
                    <span className="ml-1 text-[10px] font-normal text-slate-500">{station.stationId}</span>
                  </span>
                  <span className="w-10 shrink-0 text-slate-500" title={station.stationType ?? ''}>{station.network.toUpperCase()}</span>
                  <span className={`w-14 ${station.quality === 'stale' ? 'text-amber-300' : 'text-slate-400'}`}>{formatMinutes(station.ageMinutes)}</span>
                  <span className="w-24 text-slate-200">{formatTemp(station.tempC)}</span>
                  <span className="flex-1 truncate text-slate-400">{formatWind(station)}</span>
                  <span className="text-slate-500">{station.pressure.display ?? DATA_UNAVAILABLE}</span>
                  {onToggleFavorite && (
                    <button type="button" onClick={(e) => { e.stopPropagation(); onToggleFavorite(station); }} aria-pressed={favoriteIds.includes(station.id)} title={favoriteIds.includes(station.id) ? 'Remove favorite' : 'Favorite station'} className={`shrink-0 rounded px-1 ${favoriteIds.includes(station.id) ? 'text-amber-300' : 'text-slate-500 hover:text-amber-200'}`}>{favoriteIds.includes(station.id) ? '★' : '☆'}</button>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <details className="border-t border-slate-800 pt-1.5">
        <summary className="cursor-pointer font-black uppercase tracking-wider text-slate-400">Source inventory</summary>
        <div className="mt-1 space-y-0.5 font-mono">
          {SURFACE_NETWORKS.map((network) => (
            <div key={network.id} className="flex gap-1.5 border-b border-slate-900 py-0.5">
              <span className="w-16 text-slate-300">{network.name}</span>
              <span className={`w-20 ${network.implementation === 'VERIFIED' ? 'text-emerald-300' : network.implementation === 'PARTIAL' ? 'text-sky-300' : 'text-amber-300'}`}>
                {network.implementation}
              </span>
              <span className="flex-1 text-slate-500">{network.limitation || network.source || '—'}</span>
            </div>
          ))}
        </div>
      </details>

      <div className="border-t border-slate-800 pt-1.5 font-mono text-[10px] leading-relaxed text-slate-500">
        Station model: temp upper-left · dew point lower-left · pressure upper-right · sky cover center · wind barb · ID lower-center · present weather left.
        Stale observations are amber and dashed. Missing fields are DATA UNAVAILABLE; no value is inferred.
      </div>
    </div>
  );
}
