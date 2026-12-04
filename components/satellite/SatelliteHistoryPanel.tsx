'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { GoesArchiveInventory, GoesFrame, GoesBird, GoesHistoryProduct } from '../../lib/satellite/satellite-history';

type Props = { bird?: GoesBird; onClose: () => void };

export function SatelliteHistoryPanel({ bird: birdProp = 'goes-east', onClose }: Props) {
  const [bird, setBird] = useState<GoesBird>(birdProp);
  const [product, setProduct] = useState<GoesHistoryProduct>('CMIPC');
  const [inventory, setInventory] = useState<GoesArchiveInventory | null>(null);
  const [loading, setLoading] = useState(false);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [loop, setLoop] = useState(true);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const frames = inventory?.frames || [];
  const current: GoesFrame | null = frames[index] || null;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/satellite/history?bird=${bird}&product=${encodeURIComponent(product)}&limit=48`, { cache: 'no-store' });
      const data = await res.json();
      setInventory(data); setIndex(0); setPlaying(false);
    } catch (err) {
      setInventory({ available: false, bird, bucket: '', product, prefix: '', frames: [], totalListed: 0, start: null, end: null, error: `DATA UNAVAILABLE - ${String(err)}` });
    } finally { setLoading(false); }
  }, [bird, product]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (timer.current) clearInterval(timer.current);
    if (!playing || frames.length < 2) return;
    timer.current = setInterval(() => {
      setIndex((i) => {
        const next = i + 1;
        if (next >= frames.length) return loop ? 0 : frames.length - 1;
        return next;
      });
    }, 1000 / speed);
    return () => { if (timer.current) clearInterval(timer.current); };
  }, [playing, speed, loop, frames.length]);

  const step = useCallback((delta: number) => {
    if (!frames.length) return;
    setIndex((i) => {
      const next = i + delta;
      if (next < 0) return loop ? frames.length - 1 : 0;
      if (next >= frames.length) return loop ? 0 : frames.length - 1;
      return next;
    });
  }, [frames.length, loop]);

  const sorted = useMemo(() => [...frames].sort((a, b) => (Date.parse(a.timestamp || '') - Date.parse(b.timestamp || '')) || a.key.localeCompare(b.key)), [frames]);

  return (
    <div data-satellite-history="true" className="space-y-2 text-[11px] text-slate-200">
      <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
        <div className="font-black uppercase tracking-wider text-sky-300">GOES History & Playback</div>
        <button type="button" onClick={onClose} className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white" aria-label="Close satellite history">✕</button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="block"><div className="text-[10px] text-slate-500">Satellite</div>
          <select value={bird} onChange={(e) => setBird(e.target.value as GoesBird)} className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1">
            <option value="goes-east">GOES-East</option><option value="goes-west">GOES-West</option>
          </select></label>
        <label className="block"><div className="text-[10px] text-slate-500">Product</div>
          <select value={product} onChange={(e) => setProduct(e.target.value as GoesHistoryProduct)} className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1">
            <option value="GeoColor">GeoColor from CMIPC source</option><option value="CMIPC">CMIPC</option><option value="CMIPF">CMIPF</option><option value="CMIPM">CMIPM</option><option value="ABI-L1b-RadC">ABI-L1b-RadC</option><option value="ABI-L1b-RadF">ABI-L1b-RadF</option><option value="GLM-L2-LCFA">GLM-L2-LCFA</option>
          </select></label>
      </div>

      <div className="rounded border border-slate-800 bg-[#0b1220] p-1.5 text-[10px] text-slate-500">
        <div><span className="text-slate-500">Archive inventory:</span> {loading ? 'Loading…' : inventory?.available ? `${inventory.totalListed} frames` : 'DATA UNAVAILABLE'}</div>
        <div><span className="text-slate-500">Source:</span> NOAA GOES AWS S3 {inventory?.bucket || ''}</div>
        <div><span className="text-slate-500">Prefix:</span> {inventory?.prefix || ''}</div>
        {inventory?.note && <div><span className="text-slate-500">Selection:</span> {inventory.note}</div>}
        <div><span className="text-slate-500">Range:</span> {inventory?.start || '—'} → {inventory?.end || '—'}</div>
        {inventory?.error && <div className="text-amber-300">{inventory.error}</div>}
      </div>

      <div className="rounded border border-slate-800 bg-[#0b1220] p-1.5">
        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Timeline</div>
        <input type="range" min={0} max={Math.max(0, frames.length - 1)} value={index} onChange={(e) => setIndex(Number(e.target.value))} className="w-full" disabled={frames.length < 2} />
        <div className="flex items-center justify-between text-[10px] text-slate-500">
          <span>{frames.length ? `${index + 1}/${frames.length}` : '0/0'}</span>
          <span>{current?.timestamp || 'DATA UNAVAILABLE'}</span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1">
        <button type="button" onClick={() => step(-1)} className="rounded border border-slate-700 px-2 py-1 font-bold hover:bg-slate-800" disabled={!frames.length} aria-label="Previous frame">⏮</button>
        <button type="button" onClick={() => setPlaying((v) => !v)} className="rounded border border-slate-700 px-2 py-1 font-bold hover:bg-slate-800" disabled={frames.length < 2} aria-label={playing ? 'Pause' : 'Play'}>{playing ? '⏸' : '▶'}</button>
        <button type="button" onClick={() => step(1)} className="rounded border border-slate-700 px-2 py-1 font-bold hover:bg-slate-800" disabled={!frames.length} aria-label="Next frame">⏭</button>
        <button type="button" onClick={() => setIndex(0)} className="rounded border border-slate-700 px-2 py-1 hover:bg-slate-800" disabled={!frames.length} aria-label="First frame">⏮</button>
        <button type="button" onClick={() => setIndex(frames.length - 1)} className="rounded border border-slate-700 px-2 py-1 hover:bg-slate-800" disabled={!frames.length} aria-label="Last frame">⏭</button>
        <label className="ml-1 text-[10px] text-slate-500">Speed
          <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} className="ml-1 rounded border border-slate-700 bg-slate-900 px-1 py-0.5"><option value={0.5}>0.5×</option><option value={1}>1×</option><option value={2}>2×</option><option value={4}>4×</option></select></label>
        <label className="text-[10px] text-slate-500"><input type="checkbox" checked={loop} onChange={(e) => setLoop(e.target.checked)} className="mr-1" />Loop</label>
      </div>

      <div className="max-h-40 overflow-auto rounded border border-slate-800" data-frame-inventory="true">
        {sorted.length === 0 ? <div className="p-2 text-[10px] text-slate-500">DATA UNAVAILABLE — no verified frames listed.</div> : sorted.map((f, i) => (
          <button key={f.key} type="button" onClick={() => setIndex(i)} className={`block w-full border-b border-slate-900 px-1.5 py-1 text-left text-[10px] hover:bg-slate-800 ${i === index ? 'bg-sky-900/30 text-sky-200' : ''}`}>
            <div className="truncate font-mono">{f.timestamp || 'time unavailable'} · {f.sizeBytes ?? '—'}B</div>
            <div className="truncate text-slate-500">{f.key}</div>
          </button>
        ))}
      </div>
      <div className="text-[10px] text-slate-500">NOAA GOES AWS S3 verified raw inventory. No synthetic frames. `PARTIAL`. `DATA UNAVAILABLE` if source empty.</div>
    </div>
  );
}

export default SatelliteHistoryPanel;
