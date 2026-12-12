'use client';

import { useEffect, useMemo, useState } from 'react';
import { getRadarCapability } from '../lib/radar/capability-matrix';
import { TILE_PALETTES } from '../lib/radar/tile-palettes';
import { getSatelliteCapability } from '../lib/satellite/capability-matrix';
import { RADAR_SITES } from '../lib/radar-config';
import {
  getCatalogProductViews,
  PRODUCT_DOMAINS,
  categoriesForDomain,
  type ProductDomain,
} from '../lib/radar/product-catalog';

export type ModeTab = 'Radar' | '3D Radar' | 'Composite' | 'Satellite' | 'Models' | 'Outlooks';

export type FrameMetadata = {
  provider?: string;
  product?: string;
  capabilityId?: string;
  tilt?: string;
  network?: string;
  station?: string;
  scanTime?: string | null;
  scanTimeAvailable?: boolean;
  playbackSupport?: string;
  archiveSupport?: string;
  verificationLevel?: string;
  loopAvailable?: boolean;
};

export type Props = {
  mode?: ModeTab | string;
  siteId: string;
  siteName: string;
  product: string;
  tilt: string;
  isPlaying: boolean;
  onSelectProduct: (p: any) => void;
  onSelectTilt: (t: string) => void;
  onTogglePlay: () => void;
  onClose?: () => void;
  showRadarPills?: boolean;
  onToggleRadarPills?: () => void;
  inspectionMode?: boolean;
  onToggleInspection?: () => void;
  maxRefWindow?: number;
  onSelectMaxRefWindow?: (w: number) => void;
  /** True only when the master timeline has more than one verified frame. */
  loopAvailable?: boolean;
  frameMetadata?: FrameMetadata;
  colorTable?: string;
  /** Phase 27A single ownership: palette editing is owned by the Radar
   *  Workspace Color Tables section. The card shows status + deep link. */
  onOpenWorkspaceSection?: (section: string) => void;
  showFastScan?: boolean;
  showRangeRings?: boolean;
  onToggleRangeRings?: () => void;
  satelliteBird?: string;
  satelliteProductId?: string;
  onSelectSatelliteBird?: (bird: string) => void;
  onSelectSatelliteProduct?: (id: string) => void;
  satelliteProducts?: Array<{ id: string; label: string; available: boolean }>;
  modelId?: string;
  modelField?: string;
  modelOptions?: Array<{ id: string; label: string; status: string }>;
  modelFieldOptions?: Array<{ id: string; label: string; status: string }>;
  /** Phase 27A single ownership: model selection is owned by the Models
   *  panel. The card shows current selection status + a deep link. */
  onOpenModelControls?: () => void;
  spcDay?: string;
  onSelectSpcDay?: (day: string) => void;
  /** Live-session fix: SPC hazard breakdown selection (categorical/tornado/wind/hail). */
  spcHazard?: string;
  onSelectSpcHazard?: (hazard: 'categorical' | 'tornado' | 'wind' | 'hail') => void;
  /** Fast Scan quick toggle (storm-time access; workspace Display mirrors same state). */
  onToggleFastScan?: () => void;
  compositeProduct?: string;
  onSelectCompositeProduct?: (id: string) => void;
  expanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
  /** Phase 21: render inside the unified Radar Workspace (in-flow, not floating). */
  embedded?: boolean;
  favorites?: string[];
  onToggleFavorite?: (key: string) => void;
  showStormTracks?: boolean;
  onToggleStormTracks?: () => void;
  [key: string]: any;
};

const CATALOG_PRODUCTS = getCatalogProductViews();
const RADAR_PRODUCTS = CATALOG_PRODUCTS.filter((p) => p.domain === 'RADAR');
const COMPOSITE_PRODUCTS = CATALOG_PRODUCTS.filter((p) => p.domain === 'COMPOSITE');

const FAVORITES_KEY = 'mesovortex_radar_favorites_v1';

export function WeatherWiseRadarCard({
  mode = 'Radar',
  siteId,
  product,
  tilt,
  isPlaying,
  onSelectProduct,
  onSelectTilt,
  onTogglePlay,
  onClose,
  showRadarPills = true,
  onToggleRadarPills,
  inspectionMode = false,
  onToggleInspection,
  maxRefWindow = 10,
  onSelectMaxRefWindow,
  loopAvailable = false,
  frameMetadata,
  colorTable = 'nws',
  onOpenWorkspaceSection,
  /** Phase 18C: radar opacity 0-1, applied as a paint property. */
  radarOpacity = 0.88,
  onChangeRadarOpacity,
  /** Phase 18C: radar smoothing preference. */
  smoothing = false,
  /** Phase 18D: reflectivity dBZ clutter floor. 0 disables the filter. */
  clutterFloorDbz = 0,
  onChangeClutterFloor,
  onToggleSmoothing,
  /** Phase 18C: true when this app renders the tiles and honors the palette. */
  paletteApplies = false,
  /** Phase 18C: palette family of the active product. */
  paletteFamily = 'reflectivity',
  /** Phase 24B: true when the radar lock holds this site against the camera. */
  radarLocked = false,
  showFastScan = false,
  onToggleFastScan,
  showRangeRings = true,
  onToggleRangeRings,
  satelliteBird,
  satelliteProductId,
  onSelectSatelliteBird,
  onSelectSatelliteProduct,
  satelliteProducts = [],
  modelId,
  modelField,
  modelOptions = [],
  modelFieldOptions = [],
  onOpenModelControls,
  spcDay = 'Day 1',
  onSelectSpcDay,
  spcHazard = 'categorical',
  onSelectSpcHazard,
  compositeProduct = 'ref',
  onSelectCompositeProduct,
  expanded: expandedProp,
  embedded,
  onExpandedChange,
  favorites: favoritesProp,
  onToggleFavorite,
  showStormTracks = false,
  onToggleStormTracks,
}: Props) {
  const [expandedLocal, setExpandedLocal] = useState(false);
  const expanded = expandedProp ?? expandedLocal;
  const setExpanded = (next: boolean | ((value: boolean) => boolean)) => {
    const value = typeof next === 'function' ? next(expanded) : next;
    setExpandedLocal(value);
    onExpandedChange?.(value);
  };
  const [favoritesLocal, setFavoritesLocal] = useState<string[]>(() => {
    if (typeof window === 'undefined') return ['ref', 'vel', 'srvel', 'cc'];
    try { const raw = localStorage.getItem(FAVORITES_KEY); const parsed = raw ? JSON.parse(raw) : null; return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : ['ref', 'vel', 'srvel', 'cc']; } catch { return ['ref', 'vel', 'srvel', 'cc']; }
  });
  const favorites = favoritesProp ?? favoritesLocal;
  const isRadarMode = mode === 'Radar' || mode === '3D Radar';
  const isSatellite = mode === 'Satellite';
  const isModels = mode === 'Models';
  const isComposite = mode === 'Composite';
  const isOutlooks = mode === 'Outlooks';

  const toggleFavorite = (key: string) => {
    if (onToggleFavorite) { onToggleFavorite(key); return; }
    setFavoritesLocal((prev) => {
      const next = prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key];
      try { localStorage.setItem(FAVORITES_KEY, JSON.stringify(next)); } catch {}
      return next;
    });
  };

  const activeProduct = useMemo(() => {
    const found = CATALOG_PRODUCTS.find((p) => p.key === product);
    if (found) return found;
    return {
      key: product,
      capId: '',
      short: product.toUpperCase(),
      label: product,
      domain: 'RADAR' as ProductDomain,
      category: 'Unverified / Not Claimed' as const,
      cap: undefined,
      available: false,
      reason: 'DATA UNAVAILABLE - Unknown radar product.',
      warning: undefined,
    };
  }, [product]);

  const siteNetwork = RADAR_SITES.find((s) => s.id === siteId || s.radarId === siteId)?.network;
  // Tilt controls come from the authoritative capability matrix. TDWR uses
  // fixed low-elevation codes and ignores the global tilt in the frames API.
  const capabilityTilts = useMemo(() => {
    if (siteNetwork === 'TDWR') return [] as string[];
    return getRadarCapability(product)?.tiltSupport ?? [] as string[];
  }, [product, siteNetwork]);

  /**
   * Phase 21A: Level II products this app renders itself. Their tiles come
   * from the site's own volume, so every supported tilt is served (verified
   * live: KLZK sr_ref 0.5/0.9/1.3/1.8 all return distinct data), unlike legacy
   * IEM raster products where the upstream currently serves only the 0.5 deg
   * code. Used to offer a tilt upgrade when tilts are struck out.
   */
  const LEVEL_II_PRODUCTS = useMemo(() => {
    const candidates = ['super_res_ref', 'super_res_vel', 'phi'] as const;
    return candidates.filter((candidate) => {
      const cap = getRadarCapability(candidate);
      return cap && cap.tiltSupport.length > 0;
    });
  }, []);

  /**
   * Phase 18C tilt availability validation.
   *
   * The matrix says which tilts a product supports; IEM decides which of them
   * are actually serving today. This asks the server, which probes the real
   * tile for each supported tilt, and splits the list into live and unavailable
   * so the operator is never sent to a tilt that 503s. While the probe is in
   * flight the matrix list is used, so the control never disappears.
   */
  const [tiltProbe, setTiltProbe] = useState<{
    live: string[] | null;
    unavailable: string[];
    probeable: boolean;
    loading: boolean;
  }>({ live: null, unavailable: [], probeable: true, loading: false });

  useEffect(() => {
    if (!siteId || !product || capabilityTilts.length === 0) {
      setTiltProbe({ live: null, unavailable: [], probeable: true, loading: false });
      return;
    }
    let cancelled = false;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    setTiltProbe((prev) => ({ ...prev, loading: true }));
    (async () => {
      try {
        const response = await fetch(
          `/api/radar/tilt-availability?site=${encodeURIComponent(siteId)}&product=${encodeURIComponent(product)}`,
          { cache: 'no-store', signal: controller.signal }
        );
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        if (cancelled) return;
        setTiltProbe({
          live: Array.isArray(data.liveTilts) ? data.liveTilts.map(String) : null,
          unavailable: Array.isArray(data.unavailableTilts) ? data.unavailableTilts.map(String) : [],
          probeable: Boolean(data.probeable),
          loading: false,
        });
      } catch {
        if (cancelled) return;
        // A failed probe must not hide the capability list: fall back to it.
        setTiltProbe({ live: null, unavailable: [], probeable: true, loading: false });
      } finally {
        clearTimeout(timer);
      }
    })();
    return () => { cancelled = true; clearTimeout(timer); controller.abort(); };
  }, [siteId, product, capabilityTilts]);

  // Order the live tilts in the capability matrix's own order.
  const tiltOptions = useMemo(() => {
    if (siteNetwork === 'TDWR') return [] as string[];
    if (!tiltProbe.live || !tiltProbe.probeable) return capabilityTilts;
    const live = tiltProbe.live.filter((tilt) => capabilityTilts.includes(tilt));
    return live.length ? live : capabilityTilts;
  }, [capabilityTilts, tiltProbe, siteNetwork]);
  /** Tilts that are supported on paper but not serving right now. */
  const tiltUnavailable = useMemo(
    () => capabilityTilts.filter((tilt) => !tiltOptions.includes(tilt)),
    [capabilityTilts, tiltOptions]
  );
  const tiltLabel = siteNetwork === 'TDWR' ? 'TDWR FIXED' : tiltOptions.length ? `${tilt}°` : 'NO TILT';
  // Phase 18C: which products this app renders itself, so the palette applies.
  const activeProductLabel = activeProduct?.label || 'product';
  // Palette families: the Level II products this app renders itself accept the
  // tables written for their own moment family.
  const PALETTE_FAMILY: Record<string, string> = {
    super_res_ref: 'reflectivity',
    ref: 'reflectivity',
    max_ref: 'reflectivity',
    super_res_vel: 'velocity',
    vel: 'velocity',
    srvel: 'velocity',
    phi: 'polarimetric',
    cc: 'polarimetric',
    min_cc: 'polarimetric',
    zdr: 'polarimetric',
    kdp: 'polarimetric',
    sw: 'polarimetric',
  };
  const activePaletteFamily = PALETTE_FAMILY[product] ?? 'reflectivity';

  const frameTitle = frameMetadata
    ? [
        'MASTER TIMELINE PROVENANCE',
        frameMetadata.provider || 'Provider unavailable',
        frameMetadata.product ? `${frameMetadata.product}${frameMetadata.tilt ? ` @ ${frameMetadata.tilt}°` : ''}` : 'No verified product code',
        frameMetadata.scanTime ? `VERIFIED SCAN ${frameMetadata.scanTime.replace('T', ' ').replace('Z', ' UTC')}` : 'LIVE ONLY',
        frameMetadata.playbackSupport ? `playback ${frameMetadata.playbackSupport}` : null,
        frameMetadata.archiveSupport ? `archive ${frameMetadata.archiveSupport}` : null,
        frameMetadata.verificationLevel || null,
      ].filter(Boolean).join(' · ')
    : undefined;

  const productStyle = (key: string) => {
    if (key === 'ref' || key === 'max_ref') return { bg: 'bg-gradient-to-br from-emerald-900/60 via-yellow-900/40 to-red-900/50', code: 'text-emerald-200' };
    if (key === 'vel' || key === 'srvel' || key === 'sw') return { bg: 'bg-gradient-to-r from-green-900/50 to-red-900/50', code: 'text-slate-100' };
    if (key === 'cc' || key === 'min_cc' || key === 'zdr' || key === 'kdp') return { bg: 'bg-gradient-to-br from-sky-900/50 via-emerald-900/30 to-amber-900/40', code: 'text-sky-100' };
    if (key === 'azshear' || key === 'rotation_tracks') return { bg: 'bg-gradient-to-r from-fuchsia-900/50 to-indigo-900/50', code: 'text-fuchsia-100' };
    if (key === 'mesh' || key === 'hail_detection') return { bg: 'bg-gradient-to-br from-amber-900/50 to-red-900/50', code: 'text-amber-100' };
    return { bg: 'bg-gradient-to-br from-slate-800 to-slate-900', code: 'text-slate-200' };
  };

  const renderProductGrid = (items: typeof CATALOG_PRODUCTS, domain: ProductDomain, onSelect: (key: string) => void) => (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {items.map((p) => {
        const active = p.key === product;
        const unavailable = !p.available;
        const fav = favorites.includes(p.key);
        const style = productStyle(p.key);
        return (
          <button key={p.key} type="button" disabled={unavailable}
            data-product-domain={domain}
            data-product-category={p.category}
            onClick={() => !unavailable && onSelect(p.key)}
            title={unavailable ? p.reason : p.warning ? `PARTIAL: ${p.warning}` : `${p.label} (${p.short})`}
            className={`relative rounded-md border p-1.5 text-left transition-colors ${active ? 'border-sky-500 bg-[#162033]' : unavailable ? 'border-slate-800 bg-[#0b1220] opacity-55 cursor-not-allowed' : 'border-slate-700 bg-[#101826] hover:border-slate-500 hover:bg-[#162033]'}`}>
            {domain === 'RADAR' && (
              <span onClick={(e) => { e.stopPropagation(); toggleFavorite(p.key); }} role="button" tabIndex={0} title={fav ? 'Remove favorite' : 'Add favorite'} className={`absolute right-1.5 top-1 z-10 text-xs ${fav ? 'text-amber-300' : 'text-slate-500 hover:text-slate-300'}`}>{fav ? '★' : '☆'}</span>
            )}
            <div className={`flex h-16 w-full items-center justify-center rounded border ${active ? 'border-sky-700' : 'border-slate-700'} ${style.bg} mb-1.5`}>
              <span className={`text-2xl font-black tracking-wide ${style.code}`}>{p.short}</span>
            </div>
            <div className="text-[11px] font-bold text-slate-100 leading-tight min-h-[2rem] pr-4">{p.label}</div>
            <div className="mt-1 flex items-center justify-between gap-1">
              <span className={`text-[10px] font-bold uppercase ${unavailable ? 'text-slate-500' : p.warning ? 'text-amber-300' : 'text-emerald-400'}`}>{unavailable ? 'DATA UNAVAILABLE' : p.warning ? 'PARTIAL' : 'AVAILABLE'}</span>
              {active && <span className="text-[10px] font-black text-sky-300">SELECTED</span>}
            </div>
          </button>
        );
      })}
    </div>
  );

  const renderDomainCatalog = (domain: ProductDomain, items: typeof CATALOG_PRODUCTS, onSelect: (key: string) => void) => {
    const definition = PRODUCT_DOMAINS.find((d) => d.id === domain);
    const favItems = domain === 'RADAR' ? items.filter((p) => favorites.includes(p.key)) : [];
    return (
      <div data-product-domain-group={domain}>
        <div className="mb-1">
          <div className="text-[10px] font-black uppercase tracking-wider text-sky-300">{definition?.label || domain}</div>
          <div className="text-[10px] leading-snug text-slate-500">{definition?.description}</div>
        </div>
        <div className="max-h-72 overflow-auto rounded border border-slate-700 bg-[#0f172a] p-2 space-y-2">
          {favItems.length > 0 && (
            <div>
              <div className="mb-1 text-[10px] font-black uppercase tracking-wider text-amber-300">Radar Favorites</div>
              {renderProductGrid(favItems, domain, onSelect)}
            </div>
          )}
          {categoriesForDomain(domain).map((category) => {
            const categoryItems = items.filter((p) => p.category === category);
            if (!categoryItems.length) return null;
            return (
              <div key={category}>
                <div className="mb-1 text-[10px] font-black uppercase tracking-wider text-slate-500">{category}</div>
                {renderProductGrid(categoryItems, domain, onSelect)}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div
      data-radar-controls-card="true"
      data-embedded={embedded ? 'true' : 'false'}
      className="pointer-events-auto absolute bottom-14 left-3 z-30 font-sans text-slate-100 select-none"
    >
      {expanded && (
        <div className="mb-2 w-[min(22rem,calc(100vw-1.5rem))] max-h-[min(60vh,32rem)] overflow-auto rounded-2xl border border-slate-700/80 bg-[#0b1220] shadow-2xl">
          <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2">
            <div className="text-[10px] font-black uppercase tracking-wider text-sky-400">{mode} Controls</div>
            <button type="button" onClick={() => setExpanded(false)} className="rounded px-1.5 py-0.5 text-slate-400 hover:bg-slate-800 hover:text-white" aria-label="Close drawer">✕</button>
          </div>
          <div className="p-3 space-y-3 text-xs">
            {isRadarMode && (
              <>
                {renderDomainCatalog('RADAR', RADAR_PRODUCTS, onSelectProduct)}
                <div>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Elevation / Tilt</span>
                    <span className="text-[10px] text-slate-600">{tiltLabel}</span>
                  </div>
                  {tiltOptions.length > 0 ? (
                    <div className="flex flex-wrap gap-1">
                      {tiltOptions.map((t) => (
                        <button key={t} type="button" onClick={() => onSelectTilt(t)} className={`rounded-full px-2 py-1 text-[11px] font-bold ${tilt === t ? 'bg-cyan-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>{t}°</button>
                      ))}
                      {/* Phase 18C: supported-but-not-serving tilts stay visible,
                          disabled, with the reason, instead of silently
                          disappearing or failing on selection. */}
                      {tiltUnavailable.map((t) => (
                        <span key={`off-${t}`} title="Verified live check: IEM is not serving this tilt right now" className="rounded-full border border-slate-700 px-2 py-1 text-[11px] font-bold text-slate-600 line-through">{t}°</span>
                      ))}
                    </div>
                  ) : (
                    <div className="text-[10px] leading-snug text-slate-500">
                      {siteNetwork === 'TDWR'
                        ? 'TDWR uses fixed low-elevation codes; tilt selection has no effect.'
                        : 'This product is a national grid, derived field, or live volume inventory; it has no per-tilt raster selection.'}
                    </div>
                  )}
                  {tiltUnavailable.length > 0 && (
                    <div className="mt-1 space-y-1">
                      <div className="text-[10px] leading-snug text-amber-300">
                        {tiltUnavailable.length} supported tilt{tiltUnavailable.length === 1 ? '' : 's'} not serving at this site right now ({tiltUnavailable.join(', ')}°).
                      </div>
                      {/* Phase 21A: the crossed-out tilts are an upstream raster
                          limitation, not a radar limitation. The same site's own
                          Level II volume serves every supported tilt, so offer
                          the switch instead of leaving the operator on one. */}
                      {!LEVEL_II_PRODUCTS.includes(product as typeof LEVEL_II_PRODUCTS[number]) && (
                        <button
                          type="button"
                          data-tilt-upgrade-product="true"
                          onClick={() => onSelectProduct(LEVEL_II_PRODUCTS[0])}
                          className="rounded-full border border-sky-600 bg-sky-900/40 px-2 py-1 text-[10px] font-bold text-sky-200 transition hover:bg-sky-800/60"
                        >
                          Use {LEVEL_II_PRODUCTS[0] === 'super_res_ref' ? 'Super-Resolution Reflectivity' : LEVEL_II_PRODUCTS[0]} for all {getRadarCapability(LEVEL_II_PRODUCTS[0])?.tiltSupport.length ?? 4} tilts
                        </button>
                      )}
                    </div>
                  )}
                </div>
                <div>
                  <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">Palette</div>
                  {/* Phase 27A: status + deep link only — Radar Workspace owns palettes. */}
                  <div data-palette-owner-status="true" className="flex items-center justify-between gap-2 rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5">
                    <span className="text-[11px] text-slate-200">{TILE_PALETTES.find((p) => p.id === colorTable)?.label ?? colorTable}</span>
                    <button type="button" onClick={() => onOpenWorkspaceSection?.('color-tables')} className="rounded-full border border-sky-600 bg-sky-900/40 px-2 py-0.5 text-[10px] font-bold text-sky-200 hover:bg-sky-800/60">Palettes…</button>
                  </div>
                  {!paletteApplies && (
                    <div className="pt-1 text-[10px] leading-snug text-amber-300">
                      This product has only the {activePaletteFamily} palette available.
                    </div>
                  )}
                  {/* Phase 18C: the palette is applied by the tile renderer for the
                      Level II products this app renders itself. IEM raster products
                      carry a palette baked in over terrain and cannot be re-colored
                      without inventing dBZ values, so the reason is stated. */}
                  <div className="pl-0.5 pt-1 text-[10px] leading-snug text-slate-500">
                    {paletteApplies
                      ? `Applied by the ${activeProductLabel} renderer.`
                      : 'Not applied: this product renders upstream tiles whose palette is baked in over terrain. Use Super-Resolution Reflectivity/Velocity for selectable palettes.'}
                  </div>
                </div>
                {product === 'max_ref' && onSelectMaxRefWindow && (
                  <div>
                    <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">Max Ref Window</div>
                    <div className="flex gap-1">{[5, 10, 20, 30].map((w) => <button key={w} type="button" onClick={() => onSelectMaxRefWindow(w)} className={`rounded-full px-2 py-1 text-[11px] font-bold ${maxRefWindow === w ? 'bg-purple-600 text-white' : 'bg-slate-800 text-slate-300'}`}>{w}</button>)}</div>
                  </div>
                )}
                {/* Live-session fix: Fast Scan is a storm-time toggle — the card chip
                    toggles it directly (one click from expanded card). Radar
                    Workspace Display mirrors the same state for Expert mode,
                    where this card is absent. */}
                <div data-fastscan-owner-status="true" className="flex items-center justify-between text-[11px] text-slate-300">
                  <button type="button" data-fastscan-quick-toggle="true" aria-pressed={showFastScan} onClick={() => onToggleFastScan?.()} className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${showFastScan ? 'border-emerald-500/60 bg-emerald-950/60 text-emerald-200' : 'border-slate-600 bg-slate-800 text-slate-300'}`}>
                    Fast Scan: {showFastScan ? 'ON' : 'OFF'}
                  </button>
                  <button type="button" onClick={() => onOpenWorkspaceSection?.('display')} className="rounded-full border border-slate-600 bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-slate-200 hover:bg-slate-700">Settings…</button>
                </div>
                <div>
                  <label className="flex items-center gap-2 text-[11px] text-slate-300">
                    <input type="checkbox" checked={showStormTracks} onChange={onToggleStormTracks} />
                    MRMS Rotation Tracks (30-min overlay)
                  </label>
                  <div className="pl-5 text-[10px] leading-snug text-slate-500">Live national raster maximum; no track objects or mesocyclone IDs.</div>
                </div>
                <label className="flex items-center gap-2 text-[11px] text-slate-300"><input type="checkbox" checked={showRangeRings} onChange={onToggleRangeRings} />Range rings</label>
                {/* Phase 18C: the radar-presentation preferences that previously
                    existed only in persisted state are now visible and live. */}
                <div>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Radar opacity</span>
                    <span className="text-[10px] text-slate-600">{Math.round(radarOpacity * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={20}
                    max={100}
                    step={1}
                    value={Math.round(radarOpacity * 100)}
                    onChange={(event) => onChangeRadarOpacity?.(Number(event.target.value) / 100)}
                    className="w-full accent-cyan-500"
                    aria-label="Radar opacity"
                  />
                </div>
                <label className="flex items-center gap-2 text-[11px] text-slate-300">
                  <input type="checkbox" checked={Boolean(smoothing)} onChange={(event) => onToggleSmoothing?.(event.target.checked)} />
                  Smoothing (linear resampling)
                </label>
                <div className="pl-5 text-[10px] leading-snug text-slate-500">Off keeps crisp nearest-neighbour edges; on interpolates tiles. Default off.</div>
                {/* Phase 18D clutter filtering: a display floor for reflectivity.
                    Off by default, so nothing is hidden unless asked for. */}
                <div>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Clutter filter</span>
                    <span className="text-[10px] text-slate-600">{clutterFloorDbz > 0 ? `${clutterFloorDbz} dBZ floor` : 'Off'}</span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {[0, 10, 15, 20, 25].map((floor) => (
                      <button
                        key={floor}
                        type="button"
                        onClick={() => onChangeClutterFloor?.(floor)}
                        className={`rounded-full px-2 py-1 text-[11px] font-bold ${clutterFloorDbz === floor ? 'bg-cyan-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}
                      >
                        {floor === 0 ? 'Off' : `${floor} dBZ`}
                      </button>
                    ))}
                  </div>
                  <div className="pl-0.5 pt-1 text-[10px] leading-snug text-slate-500">
                    Display only: gates below the floor are not drawn for Super-Resolution Reflectivity. The measured gate values are never modified, and the filter does not apply to other moments.
                  </div>
                </div>
              </>
            )}

            {isSatellite && (
              <>
                <div>
                  <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">Satellite Platform</div>
                  <div className="flex flex-wrap gap-1">
                    {['goes-east', 'goes-west'].map((b) => <button key={b} type="button" onClick={() => onSelectSatelliteBird?.(b)} className={`rounded-full px-2 py-1 text-[11px] font-bold ${satelliteBird === b ? 'bg-cyan-600 text-white' : 'bg-slate-800 text-slate-300'}`}>{b === 'goes-east' ? 'GOES-East' : 'GOES-West'}</button>)}
                  </div>
                </div>
                <div>
                  <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">Live Product (verified tile source)</div>
                  <div className="space-y-1">
                    {((satelliteProducts.length ? satelliteProducts : [{ id: 'visible', label: 'Visible', available: true }, { id: 'ir', label: 'Infrared', available: true }, { id: 'wv-mid', label: 'Water Vapor', available: true }]).filter((p) => p.available)).map((p) => (
                      <button key={p.id} type="button" onClick={() => onSelectSatelliteProduct?.(p.id)} className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-[11px] ${satelliteProductId === p.id ? 'bg-sky-900/30 text-cyan-200' : 'text-slate-200 hover:bg-slate-800'}`}>
                        <span>{p.label}</span>{satelliteProductId === p.id && <span className="text-sky-400">●</span>}
                      </button>
                    ))}
                  </div>
                </div>
                <details className="group">
                  <summary className="mb-1 cursor-pointer text-[10px] font-bold uppercase tracking-wider text-slate-500">Advanced products <span className="text-slate-600">(verified only)</span></summary>
                  <div className="mt-1 max-h-56 overflow-auto space-y-1 pr-1">
                    {[
                      { id: 'goes_east', label: 'GOES-East' },
                      { id: 'goes_west', label: 'GOES-West' },
                      { id: 'abi_channels', label: 'GOES ABI Channels' },
                      { id: 'visible', label: 'Visible Satellite Imagery' },
                      { id: 'infrared', label: 'Infrared Satellite Imagery' },
                      { id: 'water_vapor', label: 'Water Vapor Imagery' },
                      { id: 'wv_upper', label: 'Upper-Level Water Vapor' },
                      { id: 'wv_mid', label: 'Mid-Level Water Vapor' },
                      { id: 'wv_lower', label: 'Lower-Level Water Vapor' },
                      { id: 'enhanced_ir', label: 'Enhanced Infrared Imagery' },
                      { id: 'geocolor', label: 'GeoColor' },
                      { id: 'airmass_rgb', label: 'Air Mass RGB' },
                      { id: 'dust_rgb', label: 'Dust RGB' },
                      { id: 'fire_smoke', label: 'Fire and Smoke Imagery' },
                      { id: 'cloud_phase', label: 'Cloud-Phase Products' },
                      { id: 'day_night', label: 'Day/Night Satellite Imagery' },
                      { id: 'glm_lightning', label: 'Satellite Lightning Imagery (GLM)' },
                      { id: 'sector_fulldisk', label: 'Full-Disk Imagery' },
                      { id: 'sector_conus', label: 'CONUS Imagery' },
                      { id: 'sector_mesoscale', label: 'Mesoscale Sector Imagery' },
                      { id: 'rapid_scan', label: 'One-Minute Rapid-Scan Imagery' },
                      { id: 'himawari', label: 'Himawari Coverage' },
                      { id: 'meteosat', label: 'Meteosat Coverage' },
                      { id: 'viirs', label: 'VIIRS Polar-Orbiting Satellite Imagery' },
                      { id: 'sat_history', label: 'Satellite History and Playback' },
                      { id: 'sat_smoothing', label: 'Satellite Smoothing and Enhancement' },
                      { id: 'sat_custom_color', label: 'Custom Satellite Color Enhancements' },
                      { id: 'sat_cross_section', label: 'Satellite Cross Sections' },
                      { id: 'sat_3d', label: 'Three-Dimensional Satellite Visualization' },
                      { id: 'sat_radar_compare', label: 'Satellite and Radar Comparison' },
                      { id: 'sat_atmo_overlays', label: 'Satellite and Atmospheric-Analysis Overlays' },
                    ].map((item) => {
                      const cap = getSatelliteCapability(item.id);
                      const available = cap?.availability === 'WORKING' || cap?.availability === 'PARTIAL';
                      const reason = cap?.availability === 'PARTIAL' ? cap.notes : undefined;
                      return { item, cap, available, reason };
                    }).filter((x) => x.available).map(({ item, cap, reason }) => (
                      <div key={item.id} title={reason} className="flex items-center justify-between rounded-md bg-slate-800/60 px-2.5 py-1.5 text-[11px] text-slate-200">
                        <span>{cap?.availability === 'PARTIAL' ? '⚠ ' : '✓ '}{item.label}</span>
                        <span className="text-[10px] font-bold text-amber-300">{cap?.availability}</span>
                      </div>
                    ))}
                  </div>
                </details>
              </>
            )}

            {isModels && (
              /* Phase 27A: status + deep link only — the Models panel owns selection. */
              <div data-model-owner-status="true" className="rounded border border-slate-700 bg-[#0f172a] px-2.5 py-2">
                <div className="text-[11px] text-slate-200">
                  {modelOptions.find((m) => m.id === modelId)?.label ?? modelId ?? 'No model selected'}
                  {' · '}
                  {modelFieldOptions.find((f) => f.id === modelField)?.label ?? modelField ?? ''}
                </div>
                <button type="button" onClick={() => onOpenModelControls?.()} className="mt-1.5 rounded-full border border-sky-600 bg-sky-900/40 px-2 py-0.5 text-[10px] font-bold text-sky-200 hover:bg-sky-800/60">Change model…</button>
                <div className="mt-1 text-[10px] leading-snug text-slate-500">Model, field, run and forecast hour live in the Models panel (one owner).</div>
              </div>
            )}

            {isComposite && renderDomainCatalog('COMPOSITE', COMPOSITE_PRODUCTS, (key) => onSelectCompositeProduct?.(key))}

            {isOutlooks && (
              <div>
                <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">SPC Outlook Day</div>
                <div className="flex gap-1">{['Day 1', 'Day 2', 'Day 3'].map((d) => <button key={d} type="button" onClick={() => onSelectSpcDay?.(d)} className={`rounded-md px-2.5 py-1.5 text-[11px] font-bold ${spcDay === d ? 'bg-cyan-600 text-white' : 'bg-slate-800 text-slate-200'}`}>{d}</button>)}</div>
                <div className="mb-1 mt-2 text-[10px] font-bold uppercase tracking-wider text-slate-500">SPC Hazard</div>
                <div className="flex flex-wrap gap-1">
                  {([['categorical', 'Categorical'], ['tornado', 'Tornado'], ['wind', 'Wind'], ['hail', 'Hail']] as const).map(([hazard, label]) => (
                    <button key={hazard} type="button" data-spc-hazard={hazard} onClick={() => onSelectSpcHazard?.(hazard)} className={`rounded-md px-2.5 py-1.5 text-[11px] font-bold ${spcHazard === hazard ? 'bg-cyan-600 text-white' : 'bg-slate-800 text-slate-200'}`}>{label}</button>
                  ))}
                </div>
                {spcDay === 'Day 3' && spcHazard !== 'categorical' && (
                  <div className="mt-1 text-[10px] text-amber-300">SPC publishes hazard breakouts for Day 1–2 only; Day 3 will show DATA UNAVAILABLE.</div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      <div
        data-radar-controls="compact"
        data-product-domain={activeProduct.domain}
        data-frame-metadata-scope="master-timeline"
        data-frame-metadata={frameMetadata ? JSON.stringify(frameMetadata) : undefined}
        title={frameTitle}
        className="flex items-center gap-1.5 rounded-2xl border border-slate-700/80 bg-[#0b1220] px-2.5 py-1.5 shadow-2xl"
      >
        <div className="min-w-0 pr-1">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{isRadarMode ? 'Radar Site' : mode}</div>
          <div className="flex items-center gap-1 text-xs font-black leading-tight text-white">
            {isRadarMode ? siteId : (isSatellite ? 'Satellite' : isModels ? 'Models' : isComposite ? 'Composite' : 'Outlooks')}
            {isRadarMode && radarLocked && <span className="rounded bg-amber-500/20 px-1 text-[9px] font-black uppercase text-amber-200" data-radar-lock-badge="true" title="Radar locked: panning will not change the site">Locked</span>}
          </div>
        </div>
        <div className="min-w-0 border-l border-slate-800 pl-2 pr-1">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{isRadarMode ? 'Product' : 'Selection'}</div>
          <div className="max-w-[10rem] truncate text-xs font-bold text-slate-200" title={activeProduct.reason || activeProduct.warning || activeProduct.label}>{isRadarMode ? `${!activeProduct.available ? '⛔ ' : activeProduct.warning ? '⚠ ' : ''}${activeProduct.label}` : isSatellite ? (satelliteProductId || '') : isModels ? (modelField || '') : isOutlooks ? spcDay : activeProduct.label}</div>
          {isRadarMode && <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{activeProduct.domain === 'RADAR' ? 'Single radar' : 'Multi-radar / MRMS'}</div>}
        </div>
        {isRadarMode && (
          <div className="min-w-0 border-l border-slate-800 pl-2 pr-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Elevation</div>
            <div className="max-w-[6rem] truncate text-xs font-bold text-cyan-200" title={tiltLabel}>{tiltLabel}</div>
          </div>
        )}

        {isRadarMode && (
          <button type="button" onClick={onToggleInspection} title="Inspection / Sampling Tool" className={`rounded-lg px-2 py-1.5 text-[11px] font-bold border ${inspectionMode ? 'border-cyan-500 bg-sky-900/30 text-cyan-200' : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'}`}>◎</button>
        )}

        <button type="button" onClick={onTogglePlay} disabled={!loopAvailable} title={loopAvailable ? (isPlaying ? 'Pause' : 'Play') : 'LIVE ONLY - no verified archive loop'} className={`rounded-lg px-2.5 py-1.5 text-[11px] font-black ${loopAvailable ? 'bg-cyan-600 text-white hover:bg-cyan-500' : 'cursor-not-allowed bg-slate-800 text-slate-500'}`}>{isPlaying ? '❚❚' : '▶'}</button>
        <button type="button" onClick={onTogglePlay} disabled={!loopAvailable} title={loopAvailable ? 'Loop' : 'LIVE ONLY - no verified archive loop'} className={`rounded-lg border px-2 py-1.5 text-[11px] font-bold ${!loopAvailable ? 'cursor-not-allowed border-slate-800 bg-slate-900 text-slate-600' : isPlaying ? 'border-sky-600 bg-sky-900/25 text-cyan-200' : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'}`}>↻</button>

        {isRadarMode && (
          <button type="button" onClick={onToggleRadarPills} title="Radar Tower Pills Toggle" className={`rounded-lg border px-2 py-1.5 text-[11px] font-bold ${showRadarPills ? 'border-emerald-500/60 bg-emerald-500/10 text-emerald-300' : 'border-slate-700 bg-slate-900 text-slate-400 hover:bg-slate-800'}`}>⌖</button>
        )}

        <button type="button" onClick={() => setExpanded((v) => !v)} title={expanded ? 'Collapse' : 'Expand'} className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px] font-bold text-slate-200 hover:bg-slate-800">{expanded ? '▾' : '▴'}</button>
        {onClose && <button type="button" onClick={onClose} className="rounded-lg px-1.5 py-1.5 text-slate-400 hover:bg-slate-800 hover:text-white" aria-label="Close controls">✕</button>}
      </div>
    </div>
  );
}

export default WeatherWiseRadarCard;
