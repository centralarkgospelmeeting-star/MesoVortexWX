'use client';

type Props = {
  observationMode: boolean;
  subMode: 'observation' | 'surface-analysis' | 'station-inspection';
  onToggle: () => void;
  onSubMode: (mode: 'observation' | 'surface-analysis' | 'station-inspection') => void;
};

const SUBS = [
  { id: 'observation' as const, label: 'Observation Mode' },
  { id: 'surface-analysis' as const, label: 'Surface Analysis' },
  { id: 'station-inspection' as const, label: 'Station Inspection' },
];

export function ObservationModeBar({ observationMode, subMode, onToggle, onSubMode }: Props) {
  return (
    <div data-observation-mode={observationMode ? 'true' : 'false'} data-observation-submode={subMode} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-1.5">
      <span className="font-black uppercase tracking-wider text-sky-300">Observation workspace</span>
      <div className="flex flex-wrap items-center gap-1">
        <button type="button" onClick={onToggle} aria-pressed={observationMode} className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${observationMode ? 'border-emerald-500 bg-emerald-950/40 text-emerald-200' : 'border-slate-700 text-slate-400 hover:bg-slate-800'}`}>{observationMode ? 'Exit Observation Mode' : 'Observation Mode'}</button>
        {SUBS.map((sub) => (
          <button key={sub.id} type="button" onClick={() => onSubMode(sub.id)} aria-pressed={subMode === sub.id} className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${subMode === sub.id ? 'border-sky-500 bg-sky-900/40 text-sky-200' : 'border-slate-700 text-slate-400 hover:bg-slate-800'}`}>{sub.label}</button>
        ))}
      </div>
    </div>
  );
}

export default ObservationModeBar;
