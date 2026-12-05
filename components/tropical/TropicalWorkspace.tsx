'use client';

import { useEffect, useState } from 'react';

type JtwcProductLink = {
  label: string;
  href: string | null;
};

type JtwcItem = {
  title: string;
  link: string;
  description: string;
  published: string | null;
  category: string | null;
  guid: string | null;
  products: {
    warningText: string | null;
    prognosticReasoning: string | null;
    warningGraphic: string | null;
    satelliteImagery: string[];
    jmvData: string | null;
    googleEarth: string | null;
  };
  storm: string | null;
  warningNumber: string | null;
  issuedAt: string | null;
};

type Storm = {
  id: string;
  name: string;
  basin: string;
  intensity: string;
  maxWindKt: number | null;
  pressureMb: number | null;
  position: { lat: number; lon: number } | null;
  movement: string;
  forecastPoints?: any;
  forecastTrack?: any;
  forecastCone?: any;
  windRadii?: any;
  watchesWarnings?: any;
  advisory?: { number?: string; date?: string; headline?: string; url?: string; source?: string; text?: string | null };
};

/** Official JTWC .txt reader. */
function JtwcProductReader({ href, title, onClose }: { href: string; title: string; onClose: () => void }) {
  const [text, setText] = useState<string | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    setError(null);
    fetch(`/api/tropical/jtwc/product?url=${encodeURIComponent(href)}`, { cache: 'no-store' })
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        if (!data?.ok || !data?.text) {
          setStatus('unavailable');
          setError(data?.error || 'DATA UNAVAILABLE');
          return;
        }
        setText(data.text);
        setStatus('ready');
      })
      .catch((err) => {
        if (cancelled) return;
        setStatus('unavailable');
        setError(String(err?.message || err));
      });
    return () => { cancelled = true; };
  }, [href]);

  return (
    <div className="mt-1 rounded border border-slate-800 bg-[#030611]">
      <div className="flex items-center justify-between border-b border-slate-800 px-2 py-1 text-[10px]">
        <span className="font-bold text-sky-300">{title}</span>
        <div className="flex items-center gap-2">
          <a href={href} target="_blank" rel="noreferrer" className="font-bold text-sky-400 hover:underline">Official ↗</a>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white">✕</button>
        </div>
      </div>
      {status === 'loading' ? (
        <div className="px-2 py-2 text-slate-500">Retrieving official JTWC text…</div>
      ) : status === 'unavailable' ? (
        <div className="px-2 py-2 text-amber-300">DATA UNAVAILABLE — {error}</div>
      ) : (
        <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words px-2 py-1 font-mono text-[10px] leading-relaxed text-slate-200">{text}</pre>
      )}
    </div>
  );
}

/** Release Track E Tropical Workspace. Real verified sources only. */
export function TropicalWorkspace({ showHurricanes, onToggle, jtwcProducts }: { showHurricanes: boolean; onToggle: (v: boolean) => void; jtwcProducts: JtwcItem[] }) {
  const [storms, setStorms] = useState<Storm[]>([]);
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'unavailable'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [outlookCount, setOutlookCount] = useState<number | null>(null);
  const [openAdvisory, setOpenAdvisory] = useState<string | null>(null);
  const [openJtwc, setOpenJtwc] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    fetch('/api/tropical/cyclones', { cache: 'no-store' })
      .then((res) => res.json())
      .then((d) => {
        if (cancelled) return;
        if (!d?.available) { setStatus('unavailable'); setError(d?.error || 'DATA UNAVAILABLE'); setStorms([]); return; }
        setStorms(d.storms || []);
        setStatus('ready');
      })
      .catch((e) => { if (!cancelled) { setStatus('unavailable'); setError(String(e?.message || e)); } });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/nhc/outlook', { cache: 'no-store' })
      .then((res) => res.json())
      .then((d) => {
        if (cancelled) return;
        if (d?.meta?.available === false) { setOutlookCount(null); return; }
        setOutlookCount(Number(d?.features?.length || 0));
      })
      .catch(() => { if (!cancelled) setOutlookCount(null); });
    return () => { cancelled = true; };
  }, []);

  const activeJtwc = (jtwcProducts || []).filter((item) => item?.storm || item?.products?.warningText || item?.products?.prognosticReasoning);
  const openJtwcKey = openJtwc || '';

  return (
    <div data-tropical-workspace="true" className="space-y-2 text-[11px] text-slate-300">
      <div className="text-[10px] font-black uppercase tracking-wider text-sky-400">Tropical Workspace</div>
      <label className="flex items-center gap-2 font-bold"><input type="checkbox" checked={showHurricanes} onChange={(e) => onToggle(e.target.checked)} />Active Tropical Cyclones</label>
      <div className="rounded-lg border border-slate-800 bg-[#111827] p-2 text-[10px] space-y-1">
        <div><span className="text-slate-500">Status:</span> {status}</div>
        <div><span className="text-slate-500">Source:</span> NOAA NHC/CPHC + JTWC official products</div>
        {error && <div className="text-amber-300">DATA UNAVAILABLE — {error}</div>}
        <div className="text-slate-500">Tropical cyclones, cones, tracks and wind radii come from the official NHC tropical weather service. No synthetic tracks or fabricated cones.</div>
      </div>

      <div className="rounded-lg border border-slate-800 bg-[#111827] p-2 text-[10px] space-y-1">
        <div className="font-black uppercase tracking-wider text-sky-300">NHC Tropical Weather Outlook</div>
        <div><span className="text-slate-500">Source:</span> https://www.nhc.noaa.gov/gtwo.php (NOAA MapServer layer 3/398)</div>
        <div><span className="text-slate-500">Active development areas:</span> {outlookCount === null ? 'DATA UNAVAILABLE' : outlookCount === 0 ? '0 (quiet period)' : outlookCount}</div>
        {outlookCount === 0 && <div className="text-slate-500">No NHC outlook areas are active; this is a real quiet period, not a failure.</div>}
      </div>

      {storms.length === 0 ? (
        <div className="rounded border border-slate-800 bg-[#0b1220] px-1.5 py-2 text-[10px] text-slate-500">DATA UNAVAILABLE — no active verified storms.</div>
      ) : (
        <div className="space-y-2">
          {storms.map((s) => (
            <div key={s.id} className="rounded border border-slate-800 bg-[#0b1220] px-1.5 py-1 text-[10px]">
              <div className="font-bold text-white">{s.name}</div>
              <div>Intensity: {s.intensity}</div>
              <div>Current position: {s.position ? `${s.position.lat.toFixed(2)}, ${s.position.lon.toFixed(2)}` : 'DATA UNAVAILABLE'}</div>
              <div>Forecast positions: {s.forecastPoints?.features?.length ? `${s.forecastPoints.features.length} points` : 'DATA UNAVAILABLE'}</div>
              <div>Forecast track: {s.forecastTrack?.features?.length ? 'available' : 'DATA UNAVAILABLE'} · Cone: {s.forecastCone?.features?.length ? 'available' : 'DATA UNAVAILABLE'}</div>
              <div>Wind radii: {s.windRadii?.features?.length ? 'available' : 'DATA UNAVAILABLE'} · Watches/warnings: {s.watchesWarnings?.features?.length ? 'available' : 'DATA UNAVAILABLE'}</div>
              <div>Max wind: {s.maxWindKt ?? 'DATA UNAVAILABLE'} kt · Pressure: {s.pressureMb ?? 'DATA UNAVAILABLE'} mb · Movement {s.movement || 'DATA UNAVAILABLE'}</div>
              <div>Advisory: {s.advisory?.number || 'DATA UNAVAILABLE'} · {s.advisory?.source || ''}</div>
              {s.advisory?.headline && <div className="text-slate-400">{s.advisory.headline}</div>}
              {s.advisory?.url && (
                <div className="mt-1 flex items-center gap-2">
                  <a href={s.advisory.url} target="_blank" rel="noreferrer" className="font-bold text-sky-400 hover:underline">Official advisory ↗</a>
                  <button
                    type="button"
                    onClick={() => setOpenAdvisory(openAdvisory === s.id ? null : s.id)}
                    className="rounded border border-slate-700 px-1.5 py-0.5 font-bold text-slate-300 hover:bg-slate-800"
                  >
                    {openAdvisory === s.id ? 'Hide text' : 'Read text'}
                  </button>
                </div>
              )}
              {openAdvisory === s.id && (
                s.advisory?.text ? (
                  <pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded border border-slate-800 bg-[#030611] p-2 font-mono text-[10px] leading-relaxed text-slate-200">{s.advisory.text}</pre>
                ) : (
                  <div className="mt-1 text-amber-300">DATA UNAVAILABLE — official advisory text is not retrievable from this upstream product page.</div>
                )
              )}
            </div>
          ))}
        </div>
      )}

      <div className="rounded-lg border border-slate-800 bg-[#111827] p-2 space-y-1 text-[10px]">
        <div className="font-black uppercase tracking-wider text-sky-300">JTWC products</div>
        <div className="text-slate-500">Joint Typhoon Warning Center · official public RSS (the only official public JTWC source)</div>
        {activeJtwc.length === 0 ? (
          <div className="text-slate-500">JTWC: no active tropical cyclone warnings in the WPAC/IO/EPAC/CPAC/SH basins. Public RSS is available.</div>
        ) : (
          activeJtwc.map((product, index) => {
            const key = `${product.guid || product.storm || product.title}-${index}`;
            const links: Array<JtwcProductLink> = [
              { label: 'Warning text', href: product.products.warningText },
              { label: 'Prognostic Reasoning', href: product.products.prognosticReasoning },
              { label: 'Warning graphic', href: product.products.warningGraphic },
            ].filter((item) => item.href);
            return (
              <div key={key} className="border-t border-slate-800 pt-1">
                <div className="font-bold text-slate-200">{product.title}</div>
                <div className="text-slate-500">
                  {product.storm ? `Storm: ${product.storm}` : 'Storm metadata unavailable'}
                  {product.warningNumber ? ` · Warning ${product.warningNumber}` : ''}
                  {product.issuedAt ? ` · Issued ${product.issuedAt}` : ` · ${product.published || 'Time unavailable from source'}`}
                </div>
                <div className="text-slate-500">Category: {product.category || 'Unavailable'}</div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  {product.link && <a href={product.link} target="_blank" rel="noreferrer" className="font-bold text-sky-400 hover:underline">Source ↗</a>}
                  {links.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => setOpenJtwc(openJtwc === `${key}-${item.label}` ? null : `${key}-${item.label}`)}
                      className="rounded border border-slate-700 px-1.5 py-0.5 font-bold text-slate-300 hover:bg-slate-800"
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                {openJtwcKey.startsWith(`${key}-`) && links.map((item) => (
                  openJtwc === `${key}-${item.label}` && item.href ? (
                    <JtwcProductReader key={item.href} href={item.href} title={`${product.storm || 'JTWC'} · ${item.label}`} onClose={() => setOpenJtwc(null)} />
                  ) : null
                ))}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

export default TropicalWorkspace;