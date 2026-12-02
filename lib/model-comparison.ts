import { getModelById } from './model-registry';

export type ComparisonPair = { a: string; b: string; label: string };

export const MODEL_COMPARISONS: ComparisonPair[] = [
  { a: 'hrrr', b: 'rap', label: 'HRRR vs RAP' },
  { a: 'hrrr', b: 'gfs', label: 'HRRR vs GFS' },
];

export type ModelComparison = {
  label: string;
  a: { id: string; name: string; status: string; source: string };
  b: { id: string; name: string; status: string; source: string };
  /** Run-to-run requires run selection + verified runs; honest unavailable. */
  runToRunAvailable: boolean;
  note: string;
};

/** Compare two models (or runs). No fabricated values; missing -> DATA UNAVAILABLE. */
export function compareModels(aId: string, bId: string, label?: string, runA = 'latest', runB = 'latest'): ModelComparison {
  const a = getModelById(aId);
  const b = getModelById(bId);
  const runToRun = aId === bId && runA !== runB;
  return {
    label: label || `${a?.name || aId} vs ${b?.name || bId}`,
    a: { id: aId, name: a?.name || aId, status: a?.status || 'DATA UNAVAILABLE', source: a?.source || 'DATA UNAVAILABLE' },
    b: { id: bId, name: b?.name || bId, status: b?.status || 'DATA UNAVAILABLE', source: b?.source || 'DATA UNAVAILABLE' },
    runToRunAvailable: runToRun && Boolean(a) && a!.status === 'READY_NOW',
    note: runToRun ? 'Run-to-run comparison; verified runs only; DATA UNAVAILABLE otherwise.' : 'Cross-model comparison; verified sources only.',
  };
}

export function hrrrVsRap() { return compareModels('hrrr', 'rap', 'HRRR vs RAP'); }
export function hrrrVsGfs() { return compareModels('hrrr', 'gfs', 'HRRR vs GFS'); }
export function runToRun(modelId: string, runA = 'latest', runB = 'latest') { return compareModels(modelId, modelId, `${modelId} run-to-run`, runA, runB); }
