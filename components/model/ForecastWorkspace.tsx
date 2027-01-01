'use client';

import { releaseTrackDModelMatrix, type ModelCapabilityRow } from '../../lib/model-capability-matrix';
import { hrrrVsRap, hrrrVsGfs, runToRun } from '../../lib/model-comparison';
import { buildVerifiedBriefing, type VtxInputs } from '../../lib/vtx-summary';

const STATUS_TONE: Record<string, string> = {
  IMPLEMENTED: 'border-emerald-500 text-emerald-300',
  PARTIAL: 'border-amber-500 text-amber-300',
  UNAVAILABLE: 'border-slate-700 text-slate-500',
};

/** Release Track D Forecast Workspace header + Model Capability Matrix. */
export function ForecastWorkspace({ vtxInputs }: { vtxInputs?: VtxInputs | null } = {}) {
  const matrix: ModelCapabilityRow[] = releaseTrackDModelMatrix();
  const briefing = buildVerifiedBriefing(vtxInputs ?? { alerts: null, spc: null });
  return (
    <div data-forecast-workspace="true" className="space-y-2">
      <div className="text-[10px] font-black uppercase tracking-wider text-sky-400">Forecast Workspace</div>
      {/* Phase 26: removed four dead label-only boxes that looked like
          controls but did nothing (AI-generated-layout smell). The real
          model/run/hour/product selectors live in the panel below. */}
      <div data-vtx-briefing="true" className="rounded border border-cyan-900 bg-cyan-950/20 px-2 py-1.5">
        <div className="text-[10px] font-black uppercase tracking-wider text-cyan-300">Verified-data briefing (VEXRA foundation)</div>
        {briefing.lines.map((line) => (
          <div key={line} className="mt-0.5 text-[10px] leading-snug text-slate-200">{line}</div>
        ))}
        <div className="mt-1 text-[9px] text-slate-500">Sources: {briefing.sources.join(' · ') || 'none supplied'} · Deterministic restatement of supplied verified data; no generated meteorology.</div>
      </div>
      <div className="overflow-x-auto rounded border border-slate-800" data-model-capability-matrix="true">
        <table className="w-full text-[10px]">
          <thead><tr className="border-b border-slate-800 text-slate-500"><th className="px-1.5 py-1 text-left">Model</th><th className="px-1.5 py-1">Status</th><th className="px-1.5 py-1">Fields</th></tr></thead>
          <tbody>
            {matrix.map((r) => (
              <tr key={r.id} className="border-b border-slate-900">
                <td className="px-1.5 py-1"><div className="font-bold text-slate-200">{r.model}</div><div className="text-slate-500">{r.id}</div></td>
                <td className="px-1.5 py-1"><span className={`rounded border px-1 py-0.5 font-bold ${STATUS_TONE[r.status]}`}>{r.status}</span></td>
                <td className="px-1.5 py-1 text-slate-400">{r.implementedFields}/{r.totalFields}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="text-[10px] text-slate-500">IMPLEMENTED/PARTIAL/UNAVAILABLE from verified sources. No fabricated meteorology. DATA UNAVAILABLE.</div>
      <div className="space-y-1" data-model-comparison="true">
        <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">Model comparison</div>
        {[hrrrVsRap(), hrrrVsGfs(), runToRun('hrrr')].map((c, i) => (
          <div key={i} className="rounded border border-slate-800 bg-[#0b1220] px-1.5 py-1 text-[10px]">
            <div className="font-bold text-slate-200">{c.label}</div>
            <div className="text-slate-500">{c.a.name} ({c.a.status}) vs {c.b.name} ({c.b.status})</div>
            <div className="text-slate-500">{c.runToRunAvailable ? 'Run-to-run available' : 'Run-to-run DATA UNAVAILABLE'} · {c.note}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default ForecastWorkspace;
