/**
 * Phase 30 VEXRA foundation (formerly named VTX): deterministic briefings
 * built ONLY from verified inputs already on screen (alert counts, SPC
 * selection). No AI, no generated meteorology: every line restates a supplied
 * value with its source, or says DATA UNAVAILABLE. Future VEXRA summarizers
 * must consume this same input contract.
 *
 * Compatibility note: internal identifiers (VtxInputs, VtxBriefing,
 * buildVerifiedBriefing, this filename, and the data-vtx-briefing hook)
 * intentionally keep the former Vtx* names — they are referenced by tests and
 * call sites; only user-facing branding changed to VEXRA.
 */

export type VtxInputs = {
  alerts: { warnings: number; watches: number; advisories: number; total: number } | null;
  spc: { label: string; day: string; hazard: string } | null;
};

export type VtxBriefing = {
  lines: string[];
  sources: string[];
};

export function buildVerifiedBriefing(input: VtxInputs): VtxBriefing {
  const lines: string[] = [];
  const sources: string[] = [];

  if (input.alerts) {
    const a = input.alerts;
    lines.push(a.total === 0
      ? 'Active alerts: none in current feed.'
      : `Active alerts: ${a.total} total (${a.warnings} warnings, ${a.watches} watches, ${a.advisories} advisories).`);
    sources.push('NWS active alerts (api.weather.gov via app alerts feed)');
  } else {
    lines.push('Active alerts: DATA UNAVAILABLE (no alert feed data supplied).');
  }

  if (input.spc) {
    lines.push(`SPC outlook: ${input.spc.label} · ${input.spc.day} · ${input.spc.hazard}.`);
    sources.push('SPC/WPC outlook GeoJSON (app outlooks feed)');
  } else {
    lines.push('SPC outlook: DATA UNAVAILABLE (no outlook selection supplied).');
  }

  lines.push('Sounding indices: open Point Sounding (◎ Sounding) — briefing does not fabricate indices.');
  return { lines, sources };
}
