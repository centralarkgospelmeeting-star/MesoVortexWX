'use client';

const TONE: Record<string, string> = {
  VFR: 'border-emerald-500 bg-emerald-950/40 text-emerald-200',
  MVFR: 'border-blue-500 bg-blue-950/40 text-blue-200',
  IFR: 'border-red-500 bg-red-950/40 text-red-200',
  LIFR: 'border-fuchsia-500 bg-fuchsia-950/40 text-fuchsia-200',
};

/** Prominent aviation flight-category badge. */
export function FlightCategoryBadge({ category, size = 'sm' }: { category: string | null; size?: 'sm' | 'lg' }) {
  const key = category || '';
  const known = key === 'VFR' || key === 'MVFR' || key === 'IFR' || key === 'LIFR';
  return (
    <span
      data-flight-category={key || 'unavailable'}
      className={`inline-flex items-center rounded border font-black uppercase tracking-wider ${size === 'lg' ? 'px-2 py-1 text-[11px]' : 'px-1.5 py-0.5 text-[10px]'} ${known ? TONE[key] : 'border-slate-700 bg-slate-900 text-slate-400'}`}
    >
      {known ? key : 'DATA UNAVAILABLE'}
    </span>
  );
}

export default FlightCategoryBadge;
