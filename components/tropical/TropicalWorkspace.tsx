'use client';

import { useEffect, useState } from 'react';

type Storm = {
  id: string; name: string; basin: string; intensity: string;
  maxWindKt: number | null; pressureMb: number | null;
  position: { lat: number; lon: number } | null; movement: string;
  forecastPoints?: any; forecastTrack?: any; forecastCone?: any; windRadii?: any;
  watchesWarnings?: any;
  advisory?: { number?: string; date?: string; headline?: string; url?: string; source?: string };
};

/** Release Track E Tropical Workspace. Real verified sources only. */
export function TropicalWorkspace({ showHurricanes, onToggle, jtwcProducts }: { showHurricanes: boolean; onToggle: (v: boolean) => void; jtwcProducts: Array<{ title: string; link: string; published: string | null }> }) {
  const [storms, setStorms] = useState<Storm[]>([]);
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'unavailable'>('idle');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    fetch('/api/tropical/cyclones', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => { if (cancelled) return; if (!d?.available) { setStatus('unavailable'); setError(d?.error || 'DATA UNAVAILABLE'); setStorms([]); return; } setStorms(d.storms || []); setStatus('ready'); })
      .catch((e) => { if (!cancelled) { setStatus('unavailable'); setError(String(e)); } });
    return () => { cancelled = true; };
  }, []);

  return (
    <div data-tropical-workspace="true" className="space-y-2 text-[11px] text-slate-300">
      <div className="text-[10px] font-black uppercase tracking-wider text-sky-400">Tropical Workspace</div>
      <label className="flex items-center gap-2 font-bold"><input type="checkbox" checked={showHurricanes} onChange={(e) => onToggle(e.target.checked)} />Active Tropical Cyclones</label>
      <div className="rounded-lg border border-slate-800 bg-[#111827] p-2 text-[10px] space-y-1">
        <div><span className="text-slate-500">Status:</span> {status}</div>
        <div><span className="text-slate-500">Source:</span> NOAA NHC/CPHC + JTWC verified</div>
        {error && <div className="text-amber-300">DATA UNAVAILABLE — {error}</div>}
        <div className="text-slate-500">Tropical cyclones · hurricanes · typhoons · cyclones. No placeholder storms. No synthetic tracks.</div>
      </div>

      {storms.length === 0 ? (
        <div className="rounded border border-slate-800 bg-[#0b1220] px-1.5 py-2 text-[10px] text-slate-500">DATA UNAVAILABLE — no active verified storms.</div>
      ) : (
        <div className="space-y-1">
          {storms.map((s) => (
            <div key={s.id} className="rounded border border-slate-800 bg-[#0b1220] px-1.5 py-1 text-[10px]">
              <div className="font-bold text-white">{s.name}</div>
              <div>Intensity: {s.intensity}</div>
              <div>Current position: {s.position ? `${s.position.lat.toFixed(2)}, ${s.position.lon.toFixed(2)}` : 'DATA UNAVAILABLE'}</div>
              <div>Track / forecast position: {s.forecastPoints?.features?.length ? 'available' : 'DATA UNAVAILABLE'} · {s.forecastTrack?.features?.length ? 'track available' : 'no track'}</div>
              <div>Max wind: {s.maxWindKt ?? 'DATA UNAVAILABLE'} kt · Pressure: {s.pressureMb ?? 'DATA UNAVAILABLE'} mb</div>
              <div>Watches/warnings: {(s.watchesWarnings?.features?.length || s.windRadii?.features?.length) ? 'available' : 'DATA UNAVAILABLE'} · Movement {s.movement || 'DATA UNAVAILABLE'}</div>
              <div>Advisory: {s.advisory?.number || 'DATA UNAVAILABLE'} · {s.advisory?.source || ''}</div>
            </div>
          ))}
        </div>
      )}

      <div className="rounded-lg border border-slate-800 bg-[#111827] p-2 space-y-1 text-[10px]">
        <div className="font-black uppercase tracking-wider text-sky-300">JTWC products</div>
        <div className="text-slate-500">Joint Typhoon Warning Center · public RSS</div>
        {jtwcProducts.length ? jtwcProducts.slice(0, 6).map((product, index) => (
          <div key={`${product.title}-${index}`} className="border-t border-slate-800 pt-1">
            <a href={product.link} target="_blank" rel="noreferrer" className="font-bold text-slate-200 hover:text-sky-300">{product.title}</a>
            <div className="text-slate-500">{product.published || 'Time unavailable from source'}</div>
          </div>
        )) : <div className="text-slate-500">JTWC products DATA UNAVAILABLE.</div>}
      </div>
    </div>
  );
}

export default TropicalWorkspace;
