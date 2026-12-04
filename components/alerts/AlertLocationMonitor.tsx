'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { WeatherAlert } from '../../lib/alerts/model';
import {
  type SavedLocation,
  type CustomPolygon,
  loadSavedLocations,
  saveSavedLocations,
  alertsForSavedLocation,
  alertsForPoint,
  alertsForPolygon,
} from '../../lib/alerts/locations';

type Props = {
  alerts: WeatherAlert[];
  customPolygons?: CustomPolygon[];
  onSelectAlert?: (alert: WeatherAlert) => void;
};

export function AlertLocationMonitor({ alerts, customPolygons = [], onSelectAlert }: Props) {
  const [saved, setSaved] = useState<SavedLocation[]>([]);
  const [current, setCurrent] = useState<SavedLocation | null>(null);
  const [currentError, setCurrentError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [lat, setLat] = useState('');
  const [lon, setLon] = useState('');

  useEffect(() => { setSaved(loadSavedLocations()); }, []);

  const persist = useCallback((next: SavedLocation[]) => { setSaved(next); saveSavedLocations(next); }, []);

  const addSaved = useCallback(() => {
    const latN = Number(lat), lonN = Number(lon);
    if (!name.trim() || !Number.isFinite(latN) || !Number.isFinite(lonN)) return;
    const loc: SavedLocation = { id: `loc-${Date.now()}`, name: name.trim(), lat: latN, lon: lonN };
    persist([...saved, loc]);
    setName(''); setLat(''); setLon('');
  }, [name, lat, lon, saved, persist]);

  const removeSaved = useCallback((id: string) => persist(saved.filter((l) => l.id !== id)), [saved, persist]);

  const useCurrentLocation = useCallback(() => {
    setCurrentError(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) { setCurrentError('Current location unavailable in this browser'); return; }
    navigator.geolocation.getCurrentPosition(
      (pos) => setCurrent({ id: 'current', name: 'Current location', lat: pos.coords.latitude, lon: pos.coords.longitude }),
      () => setCurrentError('Current location permission denied or unavailable'),
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 }
    );
  }, []);

  const savedWithCounts = useMemo(() => saved.map((l) => ({ loc: l, hits: alertsForSavedLocation(alerts, l) })), [saved, alerts]);
  const currentHits = useMemo(() => (current ? alertsForPoint(alerts, [current.lon, current.lat]) : []), [current, alerts]);
  const polygonHits = useMemo(
    () => customPolygons.map((p) => ({ polygon: p, hits: alertsForPolygon(alerts, p) })).filter((x) => x.hits.length > 0),
    [customPolygons, alerts]
  );

  return (
    <div data-alert-location-monitor="true" aria-label="Alert monitoring" className="rounded-md border border-slate-800 bg-[#0b1220] p-2 text-[11px] text-slate-200 space-y-2">
      <div className="text-[10px] font-black uppercase tracking-wider text-sky-300">Monitoring</div>
      <div className="text-[10px] text-slate-500">Configuration only. This is not part of the primary alert display.</div>

      {/* Saved locations */}
      <div className="space-y-1">
        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Saved locations</div>
        {savedWithCounts.length === 0 && <div className="text-slate-500">No saved locations. Add one below.</div>}
        {savedWithCounts.map(({ loc, hits }) => (
          <div key={loc.id} className="flex items-center justify-between gap-2 rounded border border-slate-800 bg-[#111827] px-1.5 py-1">
            <button type="button" className="min-w-0 flex-1 text-left" onClick={() => hits[0] && onSelectAlert?.(hits[0])} title={`${loc.lat}, ${loc.lon}`}>
              <div className="truncate font-bold">{loc.name}</div>
              <div className="truncate text-[10px] text-slate-500">{loc.lat.toFixed(3)}, {loc.lon.toFixed(3)} · {hits.length} alert{hits.length === 1 ? '' : 's'}</div>
            </button>
            <button type="button" onClick={() => removeSaved(loc.id)} className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white" aria-label={`Remove ${loc.name}`}>✕</button>
          </div>
        ))}
        <div className="grid grid-cols-2 gap-1">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" className="rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-[11px]" />
          <input value={lat} onChange={(e) => setLat(e.target.value)} placeholder="Lat" inputMode="decimal" className="rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-[11px]" />
          <input value={lon} onChange={(e) => setLon(e.target.value)} placeholder="Lon" inputMode="decimal" className="rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-[11px]" />
          <button type="button" onClick={addSaved} className="rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-[11px] font-bold hover:bg-slate-800">Save location</button>
        </div>
      </div>

      {/* Current location */}
      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Current Location Monitoring</div>
          <button type="button" onClick={useCurrentLocation} className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold hover:bg-slate-800">Use current location</button>
        </div>
        <div className="text-[10px] text-slate-500">Geolocation Permissions: browser permission is requested only when you click “Use current location”. Location stays in this browser session.</div>
        {currentError && <div className="text-amber-300" data-current-location-error="true">{currentError}</div>}
        {current ? (
          <div className="rounded border border-slate-800 bg-[#111827] px-1.5 py-1">
            <div className="font-bold">{current.name}</div>
            <div className="text-[10px] text-slate-500">{current.lat.toFixed(4)}, {current.lon.toFixed(4)} · {currentHits.length} alert{currentHits.length === 1 ? '' : 's'}</div>
            {currentHits[0] && <button type="button" onClick={() => onSelectAlert?.(currentHits[0])} className="mt-1 text-[10px] font-bold text-sky-300 hover:text-sky-200">Open nearest alert →</button>}
          </div>
        ) : <div className="text-slate-500">Not requested.</div>}
      </div>

      {/* Custom polygons */}
      <div className="space-y-1">
        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Custom Polygon Monitoring</div>
        {customPolygons.length === 0 ? (
          <div className="text-slate-500">Draw a polygon on the map to monitor a custom area. No polygons drawn.</div>
        ) : (
          <div className="text-[10px] text-slate-500">{customPolygons.length} polygon{customPolygons.length === 1 ? '' : 's'} monitored.</div>
        )}
        {polygonHits.map(({ polygon, hits }) => (
          <div key={polygon.id} className="rounded border border-amber-500/40 bg-amber-950/20 px-1.5 py-1">
            <div className="font-bold">{polygon.label || 'Custom polygon'} · {hits.length} alert{hits.length === 1 ? '' : 's'}</div>
            <button type="button" onClick={() => onSelectAlert?.(hits[0])} className="text-[10px] font-bold text-sky-300 hover:text-sky-200">Open alert →</button>
          </div>
        ))}
      </div>
    </div>
  );
}

export default AlertLocationMonitor;
