'use client';

import { useEffect, useState } from 'react';

type FeedHealth = {
  overall: string;
  feeds: Array<{
    name: string;
    status: string | null;
    statusCode: number | null;
    ms: number | null;
    error: string | null;
  }>;
};

function feedStatusClass(status: string | null): string {
  if (status === 'ok') return 'rounded bg-emerald-950 px-1.5 py-0.5 text-[10px] font-black text-emerald-300';
  if (status === 'degraded') return 'rounded bg-sky-950 px-1.5 py-0.5 text-[10px] font-black text-sky-300';
  return 'rounded bg-amber-950 px-1.5 py-0.5 text-[10px] font-black text-amber-300';
}

export default function FeedHealthDisplay() {
  const [feedHealth, setFeedHealth] = useState<FeedHealth | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    fetch('/api/build-info', {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => setFeedHealth(data as FeedHealth | null))
      .catch(() => setFeedHealth(null))
      .finally(() => clearTimeout(timer));
  }, []);

  if (!feedHealth) return null;

  return (
    <div className="mt-4">
      <h3 className="text-[11px] font-black uppercase tracking-wider text-slate-400">Data feed health</h3>
      <div className="mt-1 space-y-1 text-[11px]">
        <div className="flex items-center gap-2">
          <span
            className={`w-8 rounded px-1 py-0.5 text-[10px] font-bold ${
              feedHealth.overall === 'ok'
                ? 'bg-emerald-900 text-emerald-300'
                : feedHealth.overall === 'degraded'
                  ? 'bg-sky-900 text-sky-300'
                  : 'bg-amber-900 text-amber-300'
            }`}
          >
            {feedHealth.overall}
          </span>
          <span className="text-slate-300">overall</span>
        </div>
        {feedHealth.feeds.map((f) => (
          <div key={f.name} className="flex items-center justify-between gap-2">
            <span className="text-slate-200">{f.name}</span>
            <div className="flex items-center gap-2">
              <span className={`rounded px-1 py-0.5 text-[10px] font-bold ${feedStatusClass(f.status)}`}>
                {f.status ?? '—'}
              </span>
              {f.statusCode != null && (
                <span className="text-slate-400">{f.statusCode} · {f.ms} ms</span>
              )}
              {f.error && <span className="text-amber-300">{f.error}</span>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
