'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { buildBasemapStyle } from '@/lib/map/basemap-styles';
import { AtmosphericAnalysisPanel } from './AtmosphericAnalysisPanel';

// Same worker arrangement as RadarMap: Next/webpack bundles maplibre-gl, so
// serve the pinned version's worker from /public (copied on install by
// scripts/copy-maplibre-worker.mjs). Idempotent when RadarMap already set it.
maplibregl.setWorkerUrl('/maplibre/maplibre-gl-worker.mjs');

/**
 * Observed Soundings map — MapLibre edition (Phase: repair/stabilization).
 *
 * Migrated from the Leaflet overlay onto the workstation's existing MapLibre
 * architecture (same library, same basemap builder, same worker) so the app
 * does not run two independent mapping systems.
 *
 * Data contract: /api/sounding/raob/stations?window=… returns ONLY stations
 * that reported a real radiosonde profile in the selected window (IEM RAOB),
 * enriched with roster name/coordinates. Nothing is fabricated: when the feed
 * is down an honest error is shown; when a window has no soundings the map is
 * empty with a matching label.
 */

const SOUNDING_WINDOWS = [
  { key: 'latest', label: 'Latest Available', hours: 0 },
  { key: '00z', label: '00Z', hours: 30 },
  { key: '12z', label: '12Z', hours: 30 },
  { key: '24h', label: 'Last 24 Hours', hours: 24 },
  { key: '48h', label: 'Last 48 Hours', hours: 48 },
  { key: '4d', label: 'Last 4 Days', hours: 96 },
  { key: '7d', label: 'Last 7 Days', hours: 168 },
] as const;

type WindowKey = typeof SOUNDING_WINDOWS[number]['key'];

type RosterStation = {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  elevationM: number;
  state: string;
  country: string;
  valid: string;
  levels: number;
  times: string[];
};

type RosterResponse = {
  stations?: RosterStation[];
  cycles?: string[];
  activeCycles?: string[];
  failedCycles?: string[];
  generatedAt?: string;
  error?: string;
};

const MARKER_BASE =
  'width:26px;height:26px;border-radius:9999px;border:2px solid #38bdf8;background:rgba(12,74,110,0.9);' +
  'color:#e0f2fe;font-size:7px;font-weight:800;letter-spacing:-0.02em;display:flex;align-items:center;' +
  'justify-content:center;cursor:pointer;box-shadow:0 1px 4px rgba(0,0,0,0.55);padding:0;font-family:ui-monospace,monospace;';
const MARKER_SELECTED =
  'width:26px;height:26px;border-radius:9999px;border:2px solid #fbbf24;background:rgba(120,53,15,0.92);' +
  'color:#fef3c7;font-size:7px;font-weight:800;letter-spacing:-0.02em;display:flex;align-items:center;' +
  'justify-content:center;cursor:pointer;box-shadow:0 0 0 3px rgba(251,191,36,0.35),0 1px 4px rgba(0,0,0,0.55);padding:0;font-family:ui-monospace,monospace;';

function formatValidUtc(iso: string): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return 'time unavailable';
  return new Date(t).toISOString().replace('T', ' ').slice(0, 16) + 'Z';
}

export function ObservedSoundingsMap() {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const markerElsRef = useRef<Map<string, HTMLElement>>(new Map());
  const selectedIdRef = useRef<string | null>(null);

  const [stations, setStations] = useState<RosterStation[]>([]);
  const [activeCycles, setActiveCycles] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [windowKey, setWindowKey] = useState<WindowKey>('latest');
  const [selected, setSelected] = useState<RosterStation | null>(null);
  const [panelSize, setPanelSize] = useState({ w: 560, h: 680 });
  const [collapsed, setCollapsed] = useState(false);
  const resizeRef = useRef<{ x: number; y: number; w: number; h: number } | null>(null);

  // --- Map lifecycle (created once, StrictMode-safe) ------------------------
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: buildBasemapStyle(undefined, 'mercator'),
      center: [-98.5795, 39.8283],
      zoom: 3.4,
      attributionControl: { compact: true },
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false, visualizePitch: false }), 'top-right');
    mapRef.current = map;
    return () => {
      for (const m of markersRef.current) m.remove();
      markersRef.current = [];
      markerElsRef.current.clear();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // --- Roster load on mount / window change ---------------------------------
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        const res = await fetch(`/api/sounding/raob/stations?window=${windowKey}`, { cache: 'no-store' });
        const data: RosterResponse = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok) {
          setStations([]);
          setActiveCycles([]);
          setError(data?.error || `Sounding station feed unavailable (HTTP ${res.status})`);
          return;
        }
        setStations(Array.isArray(data?.stations) ? data.stations : []);
        setActiveCycles(Array.isArray(data?.activeCycles) ? data.activeCycles : []);
      } catch (err) {
        if (!cancelled) {
          setStations([]);
          setActiveCycles([]);
          setError(`Sounding station feed unreachable (${(err as Error)?.message || 'network error'})`);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [windowKey]);

  // --- 00Z / 12Z filters select the most recent cycle of that hour ----------
  const visibleStations = useMemo(() => {
    if (windowKey !== '00z' && windowKey !== '12z') return stations;
    const hour = windowKey === '00z' ? '00' : '12';
    const latestCycle = activeCycles.find((c) => c.slice(8, 10) === hour);
    if (!latestCycle) return [];
    return stations.filter((s) => s.times.includes(latestCycle));
  }, [stations, activeCycles, windowKey]);

  // --- Selection highlighting ------------------------------------------------
  useEffect(() => {
    selectedIdRef.current = selected?.id ?? null;
    markerElsRef.current.forEach((el, id) => {
      el.style.cssText = id === selectedIdRef.current ? MARKER_SELECTED : MARKER_BASE;
    });
  }, [selected, visibleStations]);

  // --- Station markers -------------------------------------------------------
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    for (const m of markersRef.current) m.remove();
    markersRef.current = [];
    markerElsRef.current.clear();

    for (const st of visibleStations) {
      const el = document.createElement('button');
      el.type = 'button';
      el.style.cssText = selectedIdRef.current === st.id ? MARKER_SELECTED : MARKER_BASE;
      el.textContent = st.id;
      el.title = `${st.name || st.id}\nLatest sounding: ${formatValidUtc(st.valid)} (${st.levels} levels)\n${st.latitude.toFixed(3)}, ${st.longitude.toFixed(3)} · ${st.elevationM} m`;
      el.setAttribute('aria-label', `${st.id} ${st.name || ''} — open observed sounding`);
      el.addEventListener('click', (event) => {
        event.stopPropagation();
        setSelected(st);
      });
      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([st.longitude, st.latitude])
        .addTo(map);
      markersRef.current.push(marker);
      markerElsRef.current.set(st.id, el);
    }
  }, [visibleStations]);

  const handleClosePanel = () => {
    setSelected(null);
  };

  const windowLabel = SOUNDING_WINDOWS.find((w) => w.key === windowKey)?.label ?? windowKey;

  return (
    <div className="fixed inset-0 z-30 flex flex-col bg-[#050a12] text-slate-100">
      {/* Header */}
      <header className="flex items-center justify-between gap-3 border-b border-slate-800 px-4 py-3 bg-[#0b1220]/95 backdrop-blur-sm">
        <div className="flex items-center gap-3 min-w-0">
          <div className="text-[11px] font-black uppercase tracking-wider text-sky-300 whitespace-nowrap">Observed Soundings</div>
          <div className="text-[10px] text-slate-500 truncate">
            {loading ? 'Loading stations…' : error ? 'Feed unavailable' : `${visibleStations.length} stations · ${windowLabel}`}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <select
            value={windowKey}
            onChange={(e) => { setWindowKey(e.target.value as WindowKey); setSelected(null); }}
            className="rounded border border-slate-700 bg-slate-900/50 px-2 py-1 text-[11px] font-mono text-slate-200 focus:outline-none focus:ring-1 focus:ring-sky-500"
            aria-label="Sounding time window"
          >
            {SOUNDING_WINDOWS.map((w) => (
              <option key={w.key} value={w.key}>{w.label}</option>
            ))}
          </select>
          <button
            onClick={handleClosePanel}
            className="rounded px-2 py-1 text-[10px] font-bold text-slate-400 hover:text-white hover:bg-slate-800"
            aria-label="Close observed soundings map"
          >
            ✕
          </button>
        </div>
      </header>

      {/* Honest error state */}
      {error && (
        <div className="border-b border-amber-900/60 bg-amber-950/40 px-4 py-2 text-[11px] text-amber-200" role="alert">
          DATA UNAVAILABLE — {error}. No stations are shown; nothing is substituted for missing data.
        </div>
      )}

      {/* Map + Panel */}
      <div className="flex-1 flex overflow-hidden relative">
        <div ref={containerRef} className="flex-1 relative w-full h-full" data-testid="soundings-map" />

        {/* Empty-window honest state */}
        {!loading && !error && visibleStations.length === 0 && (
          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded border border-slate-700 bg-[#0b1220]/95 px-4 py-3 text-center text-[11px] text-slate-300 z-10">
            <div className="font-black uppercase tracking-wider text-amber-300 mb-1">No observed soundings</div>
            <div className="text-slate-400">No station reported a radiosonde profile for {windowLabel}.</div>
          </div>
        )}

        {/* Legend */}
        <div className="absolute bottom-4 left-4 z-10 rounded border border-slate-700 bg-[#0b1220]/95 p-2 text-[10px] text-slate-300 max-w-[260px]">
          <div className="flex items-center gap-2 mb-1">
            <div className="w-4 h-4 rounded-full border-2 border-sky-400 bg-sky-900/80"></div>
            <span>RAOB station — click for sounding analysis</span>
          </div>
          <div className="text-[9px] text-slate-500 leading-snug">
            Only stations with a real radiosonde profile in this window are shown.
            Sounding data: Iowa Environmental Mesonet (public domain).
          </div>
        </div>

        {/* Sounding Panel */}
        {selected && (
          <div
            className="fixed right-4 bottom-4 z-40 flex flex-col overflow-hidden rounded-xl border border-slate-700 bg-[#0b1220] shadow-2xl"
            style={{ width: panelSize.w, height: collapsed ? undefined : panelSize.h, maxWidth: 'calc(100vw - 2rem)', maxHeight: 'calc(100vh - 5rem)' }}
          >
            <div className="flex items-center justify-between border-b border-slate-700 px-3 py-2 gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="text-[11px] font-black uppercase tracking-wider text-sky-300 shrink-0">Sounding</div>
                <div className="text-[10px] text-emerald-300 truncate" title={selected.name}>
                  {selected.id} · {selected.name || 'name unavailable'}
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button onClick={() => setCollapsed((v) => !v)} className="rounded px-1 text-slate-400 hover:text-white" aria-label={collapsed ? 'Expand' : 'Collapse'}>
                  {collapsed ? '▸' : '▾'}
                </button>
                <button onClick={handleClosePanel} className="rounded px-1 text-slate-400 hover:text-white" aria-label="Close sounding panel">
                  ✕
                </button>
              </div>
            </div>

            <div className="border-b border-slate-800 px-3 py-1.5 text-[9px] text-slate-400 font-mono">
              Latest: {formatValidUtc(selected.valid)} · {selected.levels} levels · {selected.latitude.toFixed(3)}, {selected.longitude.toFixed(3)} · {selected.elevationM} m
            </div>

            {!collapsed && (
              <div className="flex-1 overflow-auto p-3">
                <AtmosphericAnalysisPanel
                  open={true}
                  lat={selected.latitude}
                  lon={selected.longitude}
                  onClose={handleClosePanel}
                  soundingType="observed"
                />
              </div>
            )}

            <div
              className="h-3 shrink-0 cursor-nwse-resize border-t border-slate-800 bg-slate-800/60"
              onPointerDown={(e) => { resizeRef.current = { x: e.clientX, y: e.clientY, w: panelSize.w, h: panelSize.h }; e.currentTarget.setPointerCapture(e.pointerId); }}
              onPointerMove={(e) => {
                if (!resizeRef.current) return;
                const s = resizeRef.current;
                setPanelSize({
                  w: Math.max(400, Math.min(window.innerWidth - 32, s.w + e.clientX - s.x)),
                  h: Math.max(360, Math.min(window.innerHeight - 80, s.h + e.clientY - s.y)),
                });
              }}
              onPointerUp={() => { resizeRef.current = null; }}
              title="Drag to resize"
            />
          </div>
        )}
      </div>
    </div>
  );
}

export default ObservedSoundingsMap;