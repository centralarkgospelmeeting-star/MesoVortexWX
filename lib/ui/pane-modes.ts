/**
 * Phase 21 — one source of truth for pane modes.
 *
 * Before Phase 21 `PaneMode` was declared twice (`app/page.tsx` and
 * `components/RadarWorkspace.tsx`) with the same four strings, and neither
 * declaration could express the two analyses an operator actually wants side
 * by side: Lightning and Outlooks. Both declarations are gone; every surface
 * imports these values.
 *
 * Expert panes and quad panes are independent: choosing one of these modes for
 * a pane changes that pane only.
 */
export type PaneMode = 'Radar' | 'Satellite' | 'Composite' | 'Models' | 'Lightning' | 'Outlooks';

/** Every analysis a pane can hold, in the order the pane mode switcher shows. */
export const PANE_MODES: readonly PaneMode[] = [
  'Radar',
  'Satellite',
  'Composite',
  'Models',
  'Lightning',
  'Outlooks',
] as const;

/**
 * Modes that draw a radar/satellite raster underneath. Lightning and Outlooks
 * are data panes: the basemap is the only underlay, so a raster load is never
 * started for them (and therefore no radar frames are requested).
 */
export function paneModeHasRaster(mode: PaneMode | string): boolean {
  return mode !== 'Lightning' && mode !== 'Outlooks';
}

/** Honest short labels used for pane badges and the workspace scope line. */
export const PANE_MODE_LABELS: Record<PaneMode, string> = {
  Radar: 'Radar',
  Satellite: 'Satellite',
  Composite: 'Composite',
  Models: 'Models',
  Lightning: 'Lightning',
  Outlooks: 'Outlooks',
};
/**
 * Phase 21 pane identity. Expert panes are labelled A–D on screen; the stored
 * ids keep their original names so an operator's saved 3-pane layout still
 * loads after the 4-pane release.
 */
export type ExpertPaneId = 'left' | 'right' | 'third' | 'fourth';

export const EXPERT_PANE_IDS: readonly ExpertPaneId[] = ['left', 'right', 'third', 'fourth'] as const;

export const EXPERT_PANE_LABELS: Record<ExpertPaneId, string> = {
  left: 'A',
  right: 'B',
  third: 'C',
  fourth: 'D',
};
