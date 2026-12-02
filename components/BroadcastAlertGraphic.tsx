'use client';

import type { WeatherAlert } from '../lib/alerts/model';
import { placesAffected } from '../lib/alerts/places';

type Props = {
  alert: WeatherAlert | null;
  open: boolean;
  onClose: () => void;
};

/** Full-screen alert graphic for broadcast/streaming. Real content; honest unavailable. */
export function BroadcastAlertGraphic({ alert, open, onClose }: Props) {
  if (!open || !alert) return null;
  const emergency = /tornado emergency/i.test(alert.event);
  const warning = alert.category === 'warning';
  const places = placesAffected(alert);
  return (
    <div
      data-broadcast-alert="true"
      role="alertdialog"
      aria-modal="true"
      aria-label={`${alert.event} full-screen alert graphic`}
      className="fixed inset-0 z-[70] flex flex-col bg-[#0b1220] text-white"
    >
      <div className={`h-3 w-full ${emergency ? 'bg-red-600' : warning ? 'bg-amber-500' : 'bg-sky-600'}`} />
      <div className="flex items-center justify-between border-b border-slate-800 px-6 py-3">
        <div className="text-[clamp(1.5rem,3vw,3rem)] font-black uppercase tracking-wider">
          {emergency ? 'TORNADO EMERGENCY' : alert.event}
        </div>
        <button type="button" onClick={onClose} className="rounded border border-slate-600 px-3 py-1.5 text-sm font-bold hover:bg-slate-800" aria-label="Close full-screen alert graphic">Close ✕</button>
      </div>
      <div className="flex-1 overflow-auto px-6 py-4 space-y-4">
        <div className="text-[clamp(1rem,1.8vw,2rem)] font-semibold text-slate-100">{alert.headline || 'DATA UNAVAILABLE'}</div>
        <div className="grid gap-3 md:grid-cols-3 text-[clamp(0.9rem,1.2vw,1.4rem)]">
          <div className="rounded-lg border border-slate-700 bg-[#111827] p-3"><div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Source</div><div className="font-bold">{alert.wfo || 'Office unavailable'} · NWS</div></div>
          <div className="rounded-lg border border-slate-700 bg-[#111827] p-3"><div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Severity / Urgency</div><div className="font-bold">{alert.severity} · {alert.urgency}</div></div>
          <div className="rounded-lg border border-slate-700 bg-[#111827] p-3"><div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">VTEC</div><div className="break-all font-mono text-sm">{(alert.parameters?.VTEC || []).join(', ') || 'DATA UNAVAILABLE'}</div></div>
        </div>
        <div className="rounded-lg border border-slate-700 bg-[#111827] p-3">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Places affected</div>
          <div className="mt-1 text-[clamp(0.9rem,1.2vw,1.4rem)]">{places.length ? places.join(', ') : (alert.areaDesc || 'DATA UNAVAILABLE')}</div>
        </div>
        <div className="rounded-lg border border-slate-700 bg-[#111827] p-3">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Full warning text</div>
          <div className="mt-1 whitespace-pre-wrap text-[clamp(0.9rem,1.1vw,1.25rem)] leading-relaxed">{alert.description || 'DATA UNAVAILABLE'}</div>
        </div>
        <div className="rounded-lg border border-slate-700 bg-[#111827] p-3">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Instructions</div>
          <div className="mt-1 whitespace-pre-wrap text-[clamp(0.9rem,1.1vw,1.25rem)] leading-relaxed">{alert.instruction || 'DATA UNAVAILABLE'}</div>
        </div>
      </div>
      <div className="border-t border-slate-800 px-6 py-2 text-[11px] text-slate-400">Source-scoped, real NWS content. Not official. Population/facilities DATA UNAVAILABLE unless sourced.</div>
    </div>
  );
}

export default BroadcastAlertGraphic;
