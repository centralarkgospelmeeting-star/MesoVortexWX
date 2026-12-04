import { MODEL_CATALOG, type ModelDef, type ModelStatus, getModelById } from './model-registry';

export type ModelCapability = 'IMPLEMENTED' | 'PARTIAL' | 'UNAVAILABLE';
export type ModelCapabilityRow = {
  model: string;
  id: string;
  provider: string;
  status: ModelCapability;
  /** Underlying registry status. */
  rawStatus: ModelStatus;
  implementedFields: number;
  totalFields: number;
  source: string;
  forecastRange?: string;
  updateFrequency?: string;
  note?: string;
};

function capOf(status: ModelStatus, readyFields: number): ModelCapability {
  if (status === 'READY_NOW') return 'IMPLEMENTED';
  if ((status === 'NEEDS_SOURCE' || status === 'RESTRICTED') && readyFields > 0) return 'PARTIAL';
  return 'UNAVAILABLE';
}

function rowFor(model: ModelDef): ModelCapabilityRow {
  const total = model.fields.length;
  const ready = model.fields.filter((f) => f.status === 'READY_NOW').length;
  const status = capOf(model.status, ready);
  // Partial when the model has verified fields but not the complete field set.
  const finalStatus = status === 'IMPLEMENTED' && ready < total ? 'PARTIAL' : status;
  return {
    model: model.name,
    id: model.id,
    provider: model.provider,
    status: finalStatus,
    rawStatus: model.status,
    implementedFields: ready,
    totalFields: total,
    source: model.source,
    forecastRange: model.forecastRange,
    updateFrequency: model.updateFrequency,
    note: model.notes,
  };
}

/** Release Track D: Model Capability Matrix. Honest implemented/partial/unavailable. */
export function modelCapabilityMatrix(): ModelCapabilityRow[] {
  return MODEL_CATALOG.map(rowFor);
}

export const RELEASE_TRACK_D_MODELS = ['hrrr', 'rap', 'gfs', 'nam3km', 'href', 'ndfd'] as const;

export function releaseTrackDModelMatrix(): ModelCapabilityRow[] {
  return RELEASE_TRACK_D_MODELS.map((id) => {
    const m = getModelById(id);
    if (m) return rowFor(m);
    // Honest placeholder row for a requested model with no verified source.
    return {
      model: id.toUpperCase(),
      id,
      provider: 'DATA UNAVAILABLE',
      status: 'UNAVAILABLE',
      rawStatus: 'NOT_FEASIBLE',
      implementedFields: 0,
      totalFields: 0,
      source: 'DATA UNAVAILABLE',
      note: 'No verified model source integrated.',
    };
  });
}
