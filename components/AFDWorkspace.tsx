'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export type AfdProduct = {
  ok: boolean;
  office?: string;
  wfo?: string;
  resolvingOffice?: string;
  productId?: string;
  productName?: string;
  wmoCollectiveId?: string | null;
  issuanceTime?: string | null;
  text?: string;
  source?: string;
  sourcePage?: string;
  fetchedAt?: string;
  error?: string;
};

type LoadTarget = { office?: string; lat?: number; lon?: number };

function formatIssued(value: string | null | undefined): string {
  if (!value) return 'DATA UNAVAILABLE';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  return `${date.toISOString().replace('T', ' ').slice(0, 16)}Z`;
}

/** Official NWS Area Forecast Discussion reader. Source text is never edited. */
export function AFDWorkspace({ lat, lon }: { lat?: number; lon?: number }) {
  const [locations, setLocations] = useState<Record<string, string>>({});
  const [locationsError, setLocationsError] = useState<string | null>(null);
  const [office, setOffice] = useState('');
  const [product, setProduct] = useState<AfdProduct | null>(null);
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'unavailable'>('idle');
  const [error, setError] = useState<string | null>(null);
  const requestRef = useRef(0);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/afd?list=1', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        setLocations(data?.locations && typeof data.locations === 'object' ? data.locations : {});
        if (!data?.ok) setLocationsError(data?.error || 'AFD office list unavailable');
      })
      .catch((err) => { if (!cancelled) setLocationsError(String(err?.message || err)); });
    return () => { cancelled = true; };
  }, []);

  const load = useCallback(async (target: LoadTarget) => {
    const requestId = ++requestRef.current;
    setStatus('loading');
    setError(null);
    const query = new URLSearchParams();
    if (target.office) query.set('office', target.office);
    else {
      if (Number.isFinite(target.lat)) query.set('lat', String(target.lat));
      if (Number.isFinite(target.lon)) query.set('lon', String(target.lon));
    }
    try {
      const res = await fetch(`/api/afd?${query.toString()}`, { cache: 'no-store' });
      const data = (await res.json()) as AfdProduct;
      if (requestRef.current !== requestId) return;
      setProduct(data);
      if (data?.office) setOffice(data.office);
      if (!data?.ok || !data?.text) {
        setStatus('unavailable');
        setError(data?.error || 'DATA UNAVAILABLE');
        return;
      }
      setStatus('ready');
    } catch (err: any) {
      if (requestRef.current !== requestId) return;
      setStatus('unavailable');
      setError(String(err?.message || err));
    }
  }, []);

  useEffect(() => {
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
    void load({ lat: lat as number, lon: lon as number });
  }, [lat, lon, load]);

  const officeOptions = useMemo(
    () => Object.entries(locations).sort((a, b) => a[1].localeCompare(b[1])),
    [locations]
  );

  return (
    <div data-afd-workspace="true" className="space-y-3 text-[11px] text-slate-300">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="text-[10px] font-black uppercase tracking-wider text-sky-400">Area Forecast Discussion</div>
          <div className="text-[10px] text-slate-500">Official NWS product text, unmodified.</div>
        </div>
        <button
          type="button"
          onClick={() => void load(office ? { office } : { lat, lon })}
          disabled={status === 'loading'}
          className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] font-bold text-slate-200 hover:bg-slate-800 disabled:opacity-40"
        >
          {status === 'loading' ? 'Loading…' : 'Refresh'}
        </button>
      </div>

      <label className="block">
        <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">Weather Forecast Office</div>
        <select
          data-afd-office="true"
          value={office}
          onChange={(e) => {
            const next = e.target.value;
            setOffice(next);
            if (next) void load({ office: next });
          }}
          className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px] font-semibold text-slate-200 outline-none"
        >
          {!office && <option value="">Resolve from map point…</option>}
          {office && !locations[office] && <option value={office}>{office}</option>}
          {officeOptions.map(([id, name]) => <option key={id} value={id}>{id} — {name}</option>)}
        </select>
        {locationsError && <div className="mt-1 text-[10px] text-amber-300">Office list DATA UNAVAILABLE — {locationsError}</div>}
      </label>

      <div className="rounded-lg border border-slate-800 bg-[#111827] p-2 space-y-1 text-[10px]">
        <div><span className="text-slate-500">Status:</span> {status === 'ready' ? 'AVAILABLE' : status === 'loading' ? 'LOADING' : status === 'unavailable' ? 'DATA UNAVAILABLE' : 'IDLE'}</div>
        <div><span className="text-slate-500">WFO:</span> {product?.wfo || product?.office || office || 'DATA UNAVAILABLE'}{locations[product?.office || office] ? ` · ${locations[product?.office || office]}` : ''}</div>
        <div><span className="text-slate-500">Issued:</span> {formatIssued(product?.issuanceTime)}</div>
        <div><span className="text-slate-500">Product:</span> {product?.productName || 'Area Forecast Discussion'}{product?.wmoCollectiveId ? ` · ${product.wmoCollectiveId}` : ''}</div>
        <div><span className="text-slate-500">Source:</span> NWS product API</div>
      </div>

      {error && (
        <div className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-1.5 text-[10px] font-semibold text-amber-200">
          DATA UNAVAILABLE — {error}
        </div>
      )}

      {status === 'loading' && !product?.text && (
        <div className="rounded border border-slate-800 bg-[#0b1220] px-2 py-3 text-center text-[10px] text-slate-500">Retrieving official AFD text…</div>
      )}

      {product?.text ? (
        <div className="rounded-lg border border-slate-800 bg-[#030611]">
          <pre data-afd-text="true" className="max-h-[52vh] overflow-auto whitespace-pre-wrap break-words p-3 font-mono text-[10px] leading-relaxed text-slate-200">{product.text}</pre>
          <div className="flex items-center justify-between gap-2 border-t border-slate-800 px-2 py-1.5 text-[10px]">
            <span className="text-slate-500">Fetched {formatIssued(product.fetchedAt)}</span>
            {product.sourcePage && (
              <a href={product.sourcePage} target="_blank" rel="noreferrer" className="font-bold text-sky-400 hover:underline">Open NWS AFD ↗</a>
            )}
          </div>
        </div>
      ) : status === 'unavailable' && !error ? (
        <div className="rounded border border-slate-800 bg-[#0b1220] px-2 py-3 text-center text-[10px] text-slate-500">DATA UNAVAILABLE</div>
      ) : null}
    </div>
  );
}

export default AFDWorkspace;
