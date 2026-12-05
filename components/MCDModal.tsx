'use client';

import { useEffect, useState } from 'react';

type Discussion = {
  ok: boolean;
  available?: boolean;
  number?: string;
  title?: string;
  office?: string | null;
  issuedText?: string | null;
  valid?: string | null;
  areas?: string | null;
  concerning?: string | null;
  watchProbability?: number | null;
  summary?: string | null;
  discussion?: string | null;
  forecaster?: string | null;
  peakWind?: string | null;
  peakHail?: string | null;
  text?: string;
  source?: string;
  sourcePage?: string;
  fetchedAt?: string;
  error?: string;
};

type Props = {
  number: string;
  issueTime?: string | null;
  url?: string | null;
  onClose: () => void;
};

function formatUtc(value: string | null | undefined): string {
  if (!value) return 'DATA UNAVAILABLE';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  return `${date.toISOString().replace('T', ' ').slice(0, 16)}Z`;
}

/** Official SPC Mesoscale Discussion reader. No generated or estimated content. */
export function MCDModal({ number, issueTime, url, onClose }: Props) {
  const [data, setData] = useState<Discussion | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    setError(null);
    setData(null);
    const digits = String(number || '').replace(/\D/g, '');
    fetch(`/api/spc/mcd/discussion?number=${encodeURIComponent(digits)}`, { cache: 'no-store' })
      .then((res) => res.json())
      .then((payload: Discussion) => {
        if (cancelled) return;
        setData(payload);
        if (!payload?.ok || !payload?.text) {
          setStatus('unavailable');
          setError(payload?.error || 'DATA UNAVAILABLE');
          return;
        }
        setStatus('ready');
      })
      .catch((err) => {
        if (cancelled) return;
        setStatus('unavailable');
        setError(String(err?.message || err));
      });
    return () => { cancelled = true; };
  }, [number]);

  const digits = String(number || '').replace(/\D/g, '');
  const officialUrl = data?.source || url || `https://www.spc.noaa.gov/products/md/md${digits.padStart(4, '0')}.html`;
  const watchProbability = data?.watchProbability;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#050a12]/80 p-3 sm:p-5 animate-fade-in select-none" role="dialog" aria-modal="true" aria-label={`SPC Mesoscale Discussion ${digits}`}>
      <div className="flex h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-violet-500/40 bg-slate-950 font-mono shadow-2xl">
        <div className="flex items-start justify-between border-b border-white/10 bg-[#111827] px-3 py-2 sm:px-4 sm:py-3">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl border border-violet-500/30 bg-violet-500/20 text-lg text-violet-300">MD</span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-sm font-extrabold text-white sm:text-base">SPC Mesoscale Discussion {digits || number}</h2>
                <span className="rounded bg-violet-500/20 px-2 py-0.5 text-[10px] font-black uppercase tracking-wide text-violet-300">Official NWS product</span>
              </div>
              <p className="truncate text-[11px] font-sans text-slate-400">
                {data?.title || 'Storm Prediction Center'} {data?.office ? `· ${data.office}` : ''}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="rounded-full bg-white/5 p-2 text-slate-400 transition hover:bg-white/10 hover:text-white" aria-label="Close discussion">✕</button>
        </div>

        <div className="border-b border-white/10 bg-[#0b1220] px-3 py-2 sm:px-4">
          <div className="grid gap-x-4 gap-y-1 text-[10px] sm:grid-cols-2">
            <div><span className="text-slate-500">Issued:</span> <span className="text-slate-200">{data?.issuedText || formatUtc(issueTime)}</span></div>
            <div><span className="text-slate-500">Valid:</span> <span className="text-slate-200">{data?.valid || 'DATA UNAVAILABLE'}</span></div>
            <div><span className="text-slate-500">Watch probability:</span> <span className={watchProbability != null ? 'font-bold text-amber-300' : 'text-slate-500'}>{watchProbability != null ? `${watchProbability}%` : 'DATA UNAVAILABLE'}</span></div>
            <div><span className="text-slate-500">Forecaster:</span> <span className="text-slate-200">{data?.forecaster || 'DATA UNAVAILABLE'}</span></div>
            <div className="sm:col-span-2"><span className="text-slate-500">Areas affected:</span> <span className="text-slate-200">{data?.areas || 'DATA UNAVAILABLE'}</span></div>
            <div className="sm:col-span-2"><span className="text-slate-500">Concerning:</span> <span className="text-slate-200">{data?.concerning || 'DATA UNAVAILABLE'}</span></div>
            {(data?.peakWind || data?.peakHail) && (
              <div className="sm:col-span-2 text-slate-300">
                {data?.peakWind ? `Peak wind gust: ${data.peakWind}` : ''}
                {data?.peakWind && data?.peakHail ? ' · ' : ''}
                {data?.peakHail ? `Peak hail: ${data.peakHail}` : ''}
              </div>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto bg-[#030611] p-3 sm:p-4">
          {status === 'loading' ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-slate-400">
              <span className="h-6 w-6 animate-spin rounded-full border-2 border-violet-400 border-t-transparent" />
              <p className="text-xs font-sans">Retrieving the official SPC discussion text…</p>
            </div>
          ) : status === 'unavailable' ? (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-200">
              <div className="font-bold">DATA UNAVAILABLE</div>
              <div className="mt-1 font-sans">{error}</div>
              <a href={officialUrl} target="_blank" rel="noopener noreferrer" className="mt-3 inline-block font-bold text-violet-300 hover:underline">Open official SPC discussion ↗</a>
            </div>
          ) : (
            <pre className="whitespace-pre-wrap break-words rounded-2xl border border-white/10 bg-slate-950/80 p-4 font-mono text-[11px] leading-relaxed text-slate-200 shadow-inner">{data?.text}</pre>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-white/10 bg-[#111827] p-3">
          <span className="min-w-0 truncate text-[10px] font-sans text-slate-500">
            Source: NOAA/NWS Storm Prediction Center{data?.fetchedAt ? ` · fetched ${formatUtc(data.fetchedAt)}` : ''}
          </span>
          <div className="flex shrink-0 items-center gap-2">
            <a href={officialUrl} target="_blank" rel="noopener noreferrer" className="rounded-lg border border-violet-500/40 bg-violet-500/10 px-3 py-1.5 text-[10px] font-bold text-violet-200 hover:bg-violet-500/20">SPC discussion ↗</a>
            <button type="button" onClick={onClose} className="rounded-lg bg-slate-700 px-3 py-1.5 text-[10px] font-bold text-white hover:bg-slate-600">Close</button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default MCDModal;
