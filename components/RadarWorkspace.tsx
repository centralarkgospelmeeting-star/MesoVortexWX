'use client';

/**
 * Phase 21 — unified Radar Workspace.
 *
 * Radar controls were split across the radar control card, Settings sections
 * and the sidebar. This panel puts them in one workflow-ordered surface:
 *
 *   Site · Products · Tilts · Playback · Overlays · Display · Color Tables
 *
 * Products / Tilts / Playback remain the already-verified
 * `WeatherWiseRadarCard` — it is rendered as a child section so its tested
 * behavior (capability-driven tilt filtering, loop fail-closed, structured
 * palette family) is preserved rather than reimplemented.
 *
 * Everything here is a view over existing state. This component computes no
 * weather values and invents no settings.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PANEL_Z } from '../lib/ui/panel-layers';
import { parsePal, exportPal, type PalTable } from '../lib/pal';
import { TILE_PALETTES, DEFAULT_TILE_PALETTE } from '../lib/radar/tile-palettes';

/** Workstation surfaces the control bar can address. Phase 21: shared with app/page.tsx. */
import type { PaneMode } from '../lib/ui/pane-modes';
export type { PaneMode } from '../lib/ui/pane-modes';
export { PANE_MODES, PANE_MODE_LABELS } from '../lib/ui/pane-modes';

type Level2FeedHealth = {
  successRate: number | null;
  successes: number;
  failures: number;
  retries: number;
  timeouts: number;
  avgLatencyMs: number | null;
  negativeCacheHits: number;
  generatedAt: string;
  sites: Array<{ id: string; lastError: string | null; lastFailureAt: string | null; avgLatencyMs: number | null }>;
};

import type { RadarNetwork } from '@/lib/radar-config';

export type RadarWorkspaceProps = {  open: boolean;
  onClose: () => void;
  /** Section to reveal when the workspace opens (Settings deep-links). */
  section?: string | null;
  /** Which surface the control bar addresses (single view or the focused pane). */
  mode: PaneMode;
  site: { id: string; radarId: string; name: string; network: RadarNetwork };
  /* Site */
  autoRadar: boolean;
  /** Phase 24B: explicit lock; when true the addressed site never follows the camera. */
  radarLocked: boolean;
  onLockRadar: (locked: boolean) => void;
  onAutoRadar: (value: boolean) => void;
  /** Radar tower pills on the map. */
  showRadarPills: boolean;
  onShowRadarPills: (value: boolean) => void;
  /* Overlays */
  overlays: Record<RadarOverlayKey, boolean>;
  onOverlay: (key: RadarOverlayKey, value: boolean) => void;
  /* Display */
  radarFade: boolean;
  onRadarFade: (value: boolean) => void;
  /** Phase 25B: Fast Scan toggle lives here too (was only on the main card,
   *  so it vanished in Forecaster/Expert mode). Optional for other callers. */
  showFastScan?: boolean;
  onShowFastScan?: (value: boolean) => void;
  /** Phase 29E layered analysis overlays (single-map expert mode). */
  showSatelliteOverlay?: boolean;
  onShowSatelliteOverlay?: (value: boolean) => void;
  satelliteOverlayOpacityPct?: number;
  onSatelliteOverlayOpacityPct?: (value: number) => void;
  showModelOverlay?: boolean;
  onShowModelOverlay?: (value: boolean) => void;
  modelOverlayOpacityPct?: number;
  onModelOverlayOpacityPct?: (value: number) => void;
  /* Color tables */
  colorTable: string;
  onColorTable: (table: string) => void;
  /** Products this app renders itself, so the palette is honored. */
  paletteApplies: boolean;
  paletteFamily: string;
  importedPal: PalTable | null;
  /** Phase 24B: imported color tables the operator has added this session. */
  customPalettes: Array<{ id: string; name: string; family: string; stops: Array<{ value: number; r: number; g: number; b: number; a: number }> }>;
  onForgetPalette: (id: string) => void;
  importedPalStatus: string | null;
  onImportPal: (file: File) => void;
  /* RadAR sub-surfaces rendered as children (products, tilts, playback) */
  children?: React.ReactNode;
};

export type RadarOverlayKey =
  | 'warnings' | 'watches' | 'mcd' | 'lightning' | 'rangeRings' | 'counties' | 'spotters' | 'cameras';

export const RADAR_OVERLAY_LABELS: Record<RadarOverlayKey, string> = {
  warnings: 'Warnings',
  watches: 'Watches',
  mcd: 'SPC MDs',
  lightning: 'Lightning',
  rangeRings: 'Range Rings',
  counties: 'Counties',
  spotters: 'Spotters',
  cameras: 'DOT Cameras',
};

const PALETTE_ORDER = ['nws', 'br', 'vel', 'cc'] as const;

function Swatch({ color }: { color: string }) {
  return <span className="inline-block h-3 w-6 rounded-sm border border-slate-700" style={{ backgroundColor: color }} />;
}

function Toggle({
  label, checked, onChange, hint, ...rest
}: {
  label: string; checked: boolean; onChange: (value: boolean) => void; hint?: string;
  disabled?: boolean;
  /** Observability hooks for the source-level contract tests. */
  'data-auto-radar'?: string;
  'data-radar-lock'?: string;
  'data-testid'?: string;
}) {
  return (
    <label className="flex items-start gap-2 text-[11px] text-slate-300" title={hint}>
      <input type="checkbox" className="mt-0.5 shrink-0" {...rest} checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span>
        <span className="font-bold">{label}</span>
        {hint && <span className="block text-[10px] leading-snug text-slate-500">{hint}</span>}
      </span>
    </label>
  );
}

export function RadarWorkspace({
  open,
  onClose,
  section = null,
  mode,
  site,
  autoRadar,
  radarLocked,
  onLockRadar,
  onAutoRadar,
  showRadarPills,
  onShowRadarPills,
  overlays,
  onOverlay,
  radarFade,
  onRadarFade,
  showFastScan,
  onShowFastScan,
  showSatelliteOverlay,
  onShowSatelliteOverlay,
  satelliteOverlayOpacityPct,
  onSatelliteOverlayOpacityPct,
  showModelOverlay,
  onShowModelOverlay,
  modelOverlayOpacityPct,
  onModelOverlayOpacityPct,
  colorTable,
  onColorTable,
  paletteApplies,
  paletteFamily,
  importedPal,
  customPalettes,
  onForgetPalette,
  importedPalStatus,
  onImportPal,
  children,
}: RadarWorkspaceProps) {
  const [openSection, setOpenSection] = useState<string | null>(null);
  const [feedHealth, setFeedHealth] = useState<Level2FeedHealth | null>(null);
  const [feedHealthError, setFeedHealthError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  // Phase 30B: show whether a blank pane is the upstream feed or this client.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch('/api/radar/level2/metrics', { cache: 'no-store' });
        if (!res.ok) throw new Error(`metrics route ${res.status}`);
        const data = (await res.json()) as Level2FeedHealth;
        if (!cancelled) {
          setFeedHealth(data);
          setFeedHealthError(null);
        }
      } catch (error) {
        if (!cancelled) setFeedHealthError(String((error as Error)?.message ?? error).slice(0, 160));
      }
    };
    void load();
    const timer = setInterval(load, 20_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [open]);

  // Settings deep-links ("QPE products" jumps to Color Tables) reveal one
  // section instead of leaving the operator to hunt for it.
  useEffect(() => {
    if (!section) return;
    setOpenSection(section);
    const node = document.querySelector(`[data-radar-workspace-section="${section}"]`);
    if (node) node.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [section]);

  const paletteFamilies = useMemo(() => {
    const map: Record<string, string> = {};
    for (const palette of TILE_PALETTES) map[palette.id] = palette.id;
    return map;
  }, []);

  const exportText = useCallback(() => {
    const table: PalTable = importedPal ?? {
      name: (TILE_PALETTES.find((p) => p.id === colorTable)?.label ?? 'MesoVortexWX'),
      colors: (TILE_PALETTES.find((p) => p.id === colorTable) ?? TILE_PALETTES.find((p) => p.id === DEFAULT_TILE_PALETTE)!)
        .stops.map((stop) => ({ value: stop.value, r: stop.r, g: stop.g, b: stop.b, a: stop.a })),
    };
    return exportPal(table);
  }, [colorTable, importedPal]);

  if (!open) return null;

  const sectionStyle = (id: string) =>
    `rounded-lg border p-2.5 ${openSection === id ? 'border-sky-500 bg-sky-950/40' : 'border-slate-700 bg-slate-900/60'}`;

  const feedAttempts = feedHealth ? feedHealth.successes + feedHealth.failures : 0;
  const feedTone = !feedHealth || feedAttempts === 0
    ? 'text-slate-400'
    : (feedHealth.successRate ?? 0) >= 95
      ? 'text-emerald-300'
      : (feedHealth.successRate ?? 0) >= 80
        ? 'text-amber-300'
        : 'text-rose-300';
  const failedSite = feedHealth?.sites.find((site) => site.lastFailureAt && site.lastError) ?? null;

  return (
    <div
      data-radar-workspace="true"
      className={`pointer-events-auto absolute inset-y-0 right-0 ${PANEL_Z.menu} flex max-h-[100dvh] w-[min(22rem,calc(100vw-0.5rem))] flex-col overflow-hidden border-l border-slate-700 bg-[#0b1220] text-slate-100 shadow-2xl sm:w-[min(24rem,calc(48vw-1rem))] lg:w-[min(26rem,calc(42vw-1rem))]`}
    >
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-800 px-3 py-2">
        <div className="min-w-0">
          <div className="text-[11px] font-black uppercase tracking-[0.14em] text-sky-300">Radar Workspace</div>
          <div className="truncate text-[10px] text-slate-500">
            One surface for site, products, tilts, playback, overlays, display and color tables.
          </div>
        </div>
        <button type="button" onClick={onClose} className="rounded p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white" aria-label="Close Radar Workspace">
          ✕
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {/* SITE ---------------------------------------------------------- */}
        <section className={sectionStyle('site')} data-radar-workspace-section="site">
          <div className="text-[10px] font-black uppercase tracking-wider text-sky-300">Site</div>
          <dl className="mt-2 grid grid-cols-2 gap-2">
            <div>
              <dt className="text-[10px] uppercase tracking-wider text-slate-500">Radar ID</dt>
              <dd className="text-sm font-black text-slate-100">{site.radarId}</dd>
            </div>
            <div>
              <dt className="text-[10px] uppercase tracking-wider text-slate-500">Radar Name</dt>
              <dd className="truncate text-sm font-bold text-slate-100" title={site.name}>{site.name}</dd>
            </div>
          </dl>
          <div className="mt-2 space-y-1.5">
            <Toggle
              label="Tower visibility"
              checked={showRadarPills}
              onChange={onShowRadarPills}
              hint="Radar tower pills on the map."
            />
            <Toggle
              label="Auto radar selection"
              data-testid="radar-workspace-auto-radar"
              data-auto-radar="true"
              checked={autoRadar && !radarLocked}
              onChange={onAutoRadar}
              disabled={radarLocked}
              hint={radarLocked ? 'Held by the radar lock below — unlock to follow the map center again.' : 'Follow the radar nearest the map center while you pan.'}
            />
            <Toggle
              label="Radar site lock"
              data-testid="radar-workspace-lock"
              data-radar-lock="true"
              checked={radarLocked}
              onChange={onLockRadar}
              hint="Never change the addressed radar while you pan. Warnings, searches and tower pills still switch it."
            />
            {radarLocked && (
              <div className="rounded border border-amber-600/50 bg-amber-950/30 px-2 py-1 text-[10px] leading-snug text-amber-200" data-radar-lock-note="true">
                Radar locked on {site.radarId}. The map will keep this radar while you pan; a warning or search still jumps to the radar nearest that event.
              </div>
            )}
          </div>
          {/* Phase 30B: feed health, so "no radar" is diagnosable. */}
          <div className="mt-2 rounded border border-slate-700 bg-slate-950/60 px-2 py-1.5" data-level2-feed-health="true">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">Level II feed</span>
              <span className={`font-mono text-[10px] font-bold ${feedTone}`}>
                {!feedHealth
                  ? (feedHealthError ? 'health unavailable' : 'checking…')
                  : feedAttempts === 0
                    ? 'no loads yet'
                    : `${feedHealth.successRate ?? 0}% success`}
              </span>
            </div>
            {feedHealth && feedAttempts > 0 && (
              <div className="mt-0.5 text-[10px] leading-snug text-slate-400">
                {feedHealth.successes}/{feedAttempts} loads · avg {feedHealth.avgLatencyMs === null ? '—' : `${(feedHealth.avgLatencyMs / 1000).toFixed(1)}s`}
                {feedHealth.retries > 0 ? ` · ${feedHealth.retries} retr${feedHealth.retries === 1 ? 'y' : 'ies'}` : ''}
                {feedHealth.timeouts > 0 ? ` · ${feedHealth.timeouts} timeout${feedHealth.timeouts === 1 ? '' : 's'}` : ''}
                {feedHealth.negativeCacheHits > 0 ? ` · ${feedHealth.negativeCacheHits} cached fail` : ''}
              </div>
            )}
            {failedSite && (
              <div className="mt-0.5 truncate text-[10px] text-amber-300" title={failedSite.lastError ?? undefined}>
                Last error {failedSite.id}: {failedSite.lastError}
              </div>
            )}
            {feedHealthError && <div className="mt-0.5 text-[10px] text-rose-300">{feedHealthError}</div>}
            {!feedHealthError && (
              <div className="mt-0.5 text-[10px] leading-snug text-slate-600">
                Counts reset when the server restarts. Source: NOAA Level II S3.
              </div>
            )}
          </div>
        </section>

        {/* PRODUCTS / TILTS / PLAYBACK --------------------------------
            Phase 34: weather decisions come first. Products, tilts and
            playback sit directly under the site identity, ahead of layer
            and display controls, so the operator never scrolls past
            chrome to change what the radar is showing. */}
        <section className={`mt-2 ${sectionStyle('products')}`} data-radar-workspace-section="products">
          <div className="text-[10px] font-black uppercase tracking-wider text-sky-300">Products · Tilts · Playback</div>
          <div className="mt-2">{children}</div>
        </section>

        {/* OVERLAYS ------------------------------------------------------ */}
        <section className={`mt-2 ${sectionStyle('overlays')}`} data-radar-workspace-section="overlays">
          <div className="text-[10px] font-black uppercase tracking-wider text-sky-300">Overlays</div>
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            {(Object.keys(RADAR_OVERLAY_LABELS) as RadarOverlayKey[]).map((key) => (
              <Toggle
                key={key}
                label={RADAR_OVERLAY_LABELS[key]}
                checked={Boolean(overlays[key])}
                onChange={(value) => onOverlay(key, value)}
              />
            ))}
          </div>
          <p className="mt-2 text-[10px] leading-snug text-slate-500">
            SPC Outlooks and ERO live in the Outlooks workspace — they are outlook products, not
            radar-map overlays, so they are not duplicated here as misleading toggles.
          </p>
        </section>

        {/* DISPLAY ------------------------------------------------------- */}
        <section className={`mt-2 ${sectionStyle('display')}`} data-radar-workspace-section="display">
          <div className="text-[10px] font-black uppercase tracking-wider text-sky-300">Display</div>
          <div className="mt-2 space-y-1.5">
            <Toggle
              label="Radar fade"
              checked={radarFade}
              onChange={onRadarFade}
              hint="Cross-fade tiles when a new scan arrives. Off makes each update hard."
            />
            {typeof showFastScan === 'boolean' && onShowFastScan && (
              <Toggle
                label="Fast Scan"
                checked={showFastScan}
                onChange={onShowFastScan}
                hint="Polls verified scans every 10 s and reveals each new volume as it arrives. Same toggle as the main radar card."
              />
            )}
            {typeof showSatelliteOverlay === 'boolean' && onShowSatelliteOverlay && (
              <>
                <Toggle
                  label="Satellite overlay"
                  checked={showSatelliteOverlay}
                  onChange={onShowSatelliteOverlay}
                  hint="Satellite imagery layered over radar (Expert layering). Opacity slider below."
                />
                {showSatelliteOverlay && typeof satelliteOverlayOpacityPct === 'number' && onSatelliteOverlayOpacityPct && (
                  <label className="flex items-center gap-2 text-[11px] text-slate-300">
                    <span className="w-24 shrink-0">Satellite opacity</span>
                    <input type="range" min={5} max={90} step={5} value={satelliteOverlayOpacityPct} onChange={(e) => onSatelliteOverlayOpacityPct(Number(e.target.value))} className="w-full accent-cyan-400" aria-label="Satellite overlay opacity" />
                    <span className="w-8 font-mono text-[10px] text-sky-300">{satelliteOverlayOpacityPct}%</span>
                  </label>
                )}
              </>
            )}
            {typeof showModelOverlay === 'boolean' && onShowModelOverlay && (
              <>
                <Toggle
                  label="Model overlay (CAPE/dewpoint…)"
                  checked={showModelOverlay}
                  onChange={onShowModelOverlay}
                  hint="Current Models-panel field (model + field chosen there) layered over radar. Latest run only — forecast hour is not wired for verified WMS layers."
                />
                {showModelOverlay && typeof modelOverlayOpacityPct === 'number' && onModelOverlayOpacityPct && (
                  <label className="flex items-center gap-2 text-[11px] text-slate-300">
                    <span className="w-24 shrink-0">Model opacity</span>
                    <input type="range" min={5} max={90} step={5} value={modelOverlayOpacityPct} onChange={(e) => onModelOverlayOpacityPct(Number(e.target.value))} className="w-full accent-cyan-400" aria-label="Model overlay opacity" />
                    <span className="w-8 font-mono text-[10px] text-sky-300">{modelOverlayOpacityPct}%</span>
                  </label>
                )}
              </>
            )}
          </div>
          <p className="mt-2 text-[10px] leading-snug text-slate-500">
            Opacity, smoothing and the clutter filter live with the products and display controls
            below, next to the products they affect.
          </p>
        </section>

        {/* COLOR TABLES -------------------------------------------------- */}
        <section className={`mt-2 ${sectionStyle('color-tables')}`} data-radar-workspace-section="color-tables">
          <div className="text-[10px] font-black uppercase tracking-wider text-sky-300">Color Tables</div>
          <div className="mt-2 space-y-1">
            {PALETTE_ORDER.map((id) => {
              const palette = TILE_PALETTES.find((p) => p.id === id);
              if (!palette) return null;
              const applies = paletteApplies && palette.id === colorTable && paletteFamilies[palette.id] === paletteFamily;
              return (
                <div key={id} className={`rounded border px-2 py-1.5 ${colorTable === id ? 'border-sky-600 bg-sky-900/30' : 'border-slate-700 bg-slate-900'}`}>
                  <label className="flex items-center gap-2 text-[11px]">
                    <input type="radio" name="radar-workspace-palette" checked={colorTable === id} onChange={() => onColorTable(id)} />
                    <span className="font-bold text-slate-200">{palette.label}</span>
                    <span className="text-[10px] text-slate-500">{palette.appliesTo}</span>
                  </label>
                  <div className="mt-1 flex items-center gap-1">
                    {palette.stops.slice().reverse().map((stop, index) => (
                      <Swatch key={`${id}-${index}`} color={`rgb(${stop.r},${stop.g},${stop.b})`} />
                    ))}
                  </div>
                  {!paletteApplies && (
                    <div className="mt-1 text-[10px] leading-snug text-amber-300">
                      Legacy raster palette: the upstream tiles carry their own colors, so this table is not applied to the current product.
                    </div>
                  )}
                  {paletteApplies && palette.id === colorTable && applies && (
                    <div className="mt-1 text-[10px] leading-snug text-emerald-300">Applied by the Level II renderer for this product.</div>
                  )}
                </div>
              );
            })}
            {/* Phase 24B: imported tables are first-class entries in the same
                list, restricted to the moment family they were imported for. */}
            {customPalettes.map((entry) => {
              const familyMatches = entry.family === paletteFamily;
              return (
                <div key={entry.id} className={`rounded border px-2 py-1.5 ${colorTable === entry.id ? 'border-sky-600 bg-sky-900/30' : 'border-slate-700 bg-slate-900'}`}>
                  <label className="flex items-center gap-2 text-[11px]">
                    <input type="radio" name="radar-workspace-palette" checked={colorTable === entry.id} onChange={() => onColorTable(entry.id)} />
                    <span className="font-bold text-slate-200">{entry.name}</span>
                    <span className="text-[10px] text-slate-500">{entry.family} · imported</span>
                  </label>
                  <div className="mt-1 flex items-center gap-1">
                    {entry.stops.slice().reverse().map((stop, index) => (
                      <Swatch key={`${entry.id}-${index}`} color={`rgb(${stop.r},${stop.g},${stop.b})`} />
                    ))}
                  </div>
                  {familyMatches && paletteApplies ? (
                    <div className="mt-1 text-[10px] leading-snug text-emerald-300">Applied by the Level II renderer for this product.</div>
                  ) : (
                    <div className="mt-1 text-[10px] leading-snug text-amber-300">
                      {familyMatches
                        ? 'Legacy raster product: the upstream tiles carry their own colors, so this table is not applied to the current product.'
                        : `Imported for ${entry.family}; the current product renders ${paletteFamily}. Choose a ${entry.family} product, or import a ${paletteFamily} table.`}
                    </div>
                  )}
                  <button type="button" onClick={() => onForgetPalette(entry.id)}
                    className="mt-1 rounded border border-slate-700 px-1.5 py-0.5 text-[10px] font-bold text-slate-300 hover:bg-slate-800">
                    Remove
                  </button>
                </div>
              );
            })}
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => fileRef.current?.click()}
              className="rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] font-bold text-slate-200 hover:bg-slate-700">
              Import .pal
            </button>
            <button
              type="button"
              onClick={() => {
                const blob = new Blob([exportText()], { type: 'text/plain' });
                const url = URL.createObjectURL(blob);
                const anchor = document.createElement('a');
                anchor.href = url;
                anchor.download = `mesovortexwx-${colorTable}.pal`;
                anchor.click();
                URL.revokeObjectURL(url);
              }}
              className="rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] font-bold text-slate-200 hover:bg-slate-700">
              Export .pal
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".pal,.txt,text/plain"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) onImportPal(file);
                event.target.value = '';
              }}
            />
          </div>
          {importedPalStatus && (
            <div className="mt-1 text-[10px] leading-snug text-amber-200">{importedPalStatus}</div>
          )}
          {importedPal && (
            <div className="mt-1 flex items-center gap-1">
              {importedPal.colors.map((color, index) => (
                <Swatch key={`imp-${index}`} color={`rgb(${color.r},${color.g},${color.b})`} />
              ))}
              <span className="ml-1 text-[10px] text-slate-400">{importedPal.name}</span>
            </div>
          )}
        </section>

        <section className={sectionStyle('scope')} data-radar-workspace-section="scope">
          <div className="text-[10px] font-black uppercase tracking-wider text-slate-500">Scope</div>
          <div className="mt-1 text-[10px] leading-snug text-slate-500">
            Addressing {mode} · {site.radarId} ({site.network}). Layer toggles are global; product,
            tilt, opacity and model are per pane in Expert Mode.
          </div>
        </section>
      </div>
    </div>
  );
}

export default RadarWorkspace;