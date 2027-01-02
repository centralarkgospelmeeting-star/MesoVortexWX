/**
 * Radar Capability Matrix - SINGLE SOURCE OF TRUTH
 *
 * All radar product availability, source mapping, archive/playback behavior,
 * and UI gating MUST read from this module. No hidden fallback chains.
 * No silent substitutions. No fake playback.
 */

export type RadarCapabilityStatus = 'WORKING' | 'PARTIAL' | 'UNAVAILABLE' | 'RESTRICTED';
export type RadarSourceType = 'IEM_RIDGE' | 'IEM_MRMS_TMS' | 'NOAA_AWS_MRMS' | 'NOAA_NEXRAD_LEVEL2' | 'NOAA_NCEP_WMS' | 'ECCC_GEOMET_WMS' | 'SMN_CONAGUA' | 'DERIVED' | 'NONE';
export type ArchiveSupport = 'FULL' | 'PARTIAL' | 'PARTIAL_ARCHIVE' | 'NONE' | 'UNKNOWN';
export type SuperResolutionSupport = 'YES' | 'NO' | 'N/A' | 'UNKNOWN';
export type PlaybackSupport = 'REAL_ARCHIVE' | 'PARTIAL_ARCHIVE' | 'LIVE_ONLY' | 'NONE' | 'UNKNOWN';
export type VerificationLevel = 'VERIFIED' | 'PARTIALLY_VERIFIED' | 'UNVERIFIED' | 'TESTED_LIVE' | 'TESTED_ARCHIVE';

export interface RadarProductCapability {
  id: string;
  name: string;
  shortLabel: string;
  source: {
    type: RadarSourceType;
    provider: string;
    endpointTemplate?: string;
    productCode?: string;
    notes: string;
  };
  availability: RadarCapabilityStatus;
  archiveSupport: ArchiveSupport;
  superResolutionSupport: SuperResolutionSupport;
  playbackSupport: PlaybackSupport;
  networks: Array<'NEXRAD' | 'TDWR' | 'CANADA' | 'MEXICO'>;
  tiltSupport: string[];
  dataHonesty: {
    realData: boolean;
    substitute: boolean;
    synthetic: boolean;
    reason?: string;
  };
  verification: {
    level: VerificationLevel;
    lastCheckedAt: string;
    evidence: string[];
  };
  unavailableReason?: string;
}

const CHECKED_AT = '2026-11-22';

export const RADAR_CAPABILITY_MATRIX: readonly RadarProductCapability[] = [
  {
    id: 'ref',
    name: 'Reflectivity',
    shortLabel: 'BR',
    source: {
      type: 'IEM_RIDGE',
      provider: 'Iowa Environmental Mesonet (IEM) / NOAA NEXRAD',
      endpointTemplate: 'https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/ridge::{{SECTOR}}-{{CODE}}-{{STAMP}}/{z}/{x}/{y}.png',
      productCode: 'N0B/N1B/N2B/N3B (NEXRAD), TZL (TDWR)',
      notes: 'Current production path uses N0B-family digital reflectivity. N0Q live sampled 200 on IEM; N1Q-N3Q/archive not verified. Do not silently switch to N0Q.',
    },
    availability: 'PARTIAL',
    archiveSupport: 'PARTIAL_ARCHIVE',
    superResolutionSupport: 'UNKNOWN',
    playbackSupport: 'PARTIAL_ARCHIVE',
    networks: ['NEXRAD', 'TDWR'],
    tiltSupport: ['0.5', '0.9', '1.3', '1.8'],
    dataHonesty: { realData: true, substitute: false, synthetic: false },
    verification: {
      level: 'PARTIALLY_VERIFIED',
      lastCheckedAt: CHECKED_AT,
      evidence: ['app/api/nexrad/frames/route.ts', 'Sprint 2 sampled 19 NEXRAD sites: N0B/N0Q mostly 200 PNG; N1Q/N2Q/N3Q 503; KPSR/KSGX 503 for N0B/N0Q in sample', 'Sprint 3 archive probe: N0B 14/90 hits (10 sites, 9 offsets 15m-2d) - PARTIAL_ARCHIVE', 'Sprint 3 archive probe: TZL 0/90 hits (10 TDWR sites, 9 offsets) - LIVE_ONLY for TDWR archive', 'TDWR TZL live verified 44/44 200 PNG'],
    },
  },
  {
    id: 'max_ref',
    name: 'Maximum Reflectivity',
    shortLabel: 'MAX',
    source: {
      type: 'DERIVED',
      provider: 'Derived from IEM / NOAA NEXRAD reflectivity',
      notes: 'Client-composited per-pixel maximum dBZ from recent real reflectivity frames. No synthetic data; availability depends on verified reflectivity source frames.',
    },
    availability: 'PARTIAL',
    archiveSupport: 'PARTIAL_ARCHIVE',
    superResolutionSupport: 'UNKNOWN',
    playbackSupport: 'PARTIAL_ARCHIVE',
    networks: ['NEXRAD'],
    tiltSupport: [],
    dataHonesty: {
      realData: true,
      substitute: false,
      synthetic: false,
      reason: 'Derived only from real reflectivity frames; no synthetic/fabricated values.',
    },
    verification: {
      level: 'PARTIALLY_VERIFIED',
      lastCheckedAt: CHECKED_AT,
      evidence: ['lib/max-reflectivity.ts computes per-pixel max dBZ from loaded reflectivity frames', 'depends on ref capability/source availability; no independent source/archive endpoint'],
    },
  },
  {
    id: 'ref_x',
    name: 'Reflectivity X',
    shortLabel: 'REF-X',
    source: {
      type: 'DERIVED',
      provider: 'Derived from IEM / NOAA NEXRAD reflectivity',
      notes: 'Sub-frame linear interpolation (morph) between two consecutive real reflectivity scans (t0 and t1). Produces an intermediate frame at the user-selected playback position. No synthetic data; availability depends on verified reflectivity source frames having at least two frames.',
    },
    availability: 'PARTIAL',
    archiveSupport: 'NONE',
    superResolutionSupport: 'UNKNOWN',
    playbackSupport: 'LIVE_ONLY',
    networks: ['NEXRAD'],
    tiltSupport: [],
    dataHonesty: {
      realData: true,
      substitute: false,
      synthetic: false,
      reason: 'Interpolates between two real reflectivity frames; no synthetic/fabricated values. Requires at least two frames to interpolate.',
    },
    verification: {
      level: 'PARTIALLY_VERIFIED',
      lastCheckedAt: CHECKED_AT,
      evidence: ['lib/max-reflectivity.ts interpolateReflectivityFrames performs linear morph between two real REF frames', 'RadarMap.tsx product === ref_x path fetches REF frames and interpolates', 'depends on ref capability/source availability; no independent source/archive endpoint'],
    },
  },
  {
    id: 'vel',
    name: 'Base Velocity',
    shortLabel: 'BV',
    source: {
      type: 'IEM_RIDGE',
      provider: 'IEM / NOAA NEXRAD',
      endpointTemplate: 'ridge::{{SECTOR}}-{{CODE}}-{{STAMP}}',
      productCode: 'N0U/N1U/N2U/N3U (NEXRAD), TV0 (TDWR)',
      notes: 'Base velocity. TDWR uses TV0. N0U live sampled 200; automated archive probe found 0/90 archive hits across 10 sites x 9 timestamps (15m-2d). TDWR TV0 0/90.',
    },
    availability: 'PARTIAL',
    archiveSupport: 'NONE',
    superResolutionSupport: 'N/A',
    playbackSupport: 'LIVE_ONLY',
    networks: ['NEXRAD', 'TDWR'],
    tiltSupport: ['0.5', '0.9', '1.3', '1.8'],
    dataHonesty: { realData: true, substitute: false, synthetic: false },
    verification: {
      level: 'PARTIALLY_VERIFIED',
      lastCheckedAt: CHECKED_AT,
      evidence: ['nexrad/frames mapping', 'Sprint 2: N0U live 200 on sampled sites', 'Sprint 3 archive probe: N0U 0/90 hits (10 sites, 9 offsets 15m-2d)', 'Sprint 3 archive probe: TV0 0/90 hits (10 TDWR sites, 9 offsets)', 'TDWR TV0 live verified 44/44 200 PNG'],
    },
  },
  {
    id: 'srvel',
    name: 'Storm Relative Velocity',
    shortLabel: 'SRV',
    source: {
      type: 'IEM_RIDGE',
      provider: 'IEM / NOAA NEXRAD',
      endpointTemplate: 'ridge::{{SECTOR}}-N0S-{{STAMP}}',
      productCode: 'N0S',
      notes: 'NEXRAD SRV. Not verified as TDWR SRV; TDWR base velocity is TV0. Automated archive probe found 12/90 hits - sparse partial archive.',
    },
    availability: 'PARTIAL',
    archiveSupport: 'PARTIAL_ARCHIVE',
    superResolutionSupport: 'N/A',
    playbackSupport: 'PARTIAL_ARCHIVE',
    networks: ['NEXRAD'],
    tiltSupport: ['0.5'],
    dataHonesty: { realData: true, substitute: false, synthetic: false },
    verification: {
      level: 'PARTIALLY_VERIFIED',
      lastCheckedAt: CHECKED_AT,
      evidence: ['nexrad/frames mapping', 'Sprint 2: N0S live 200 on sampled sites', 'Sprint 3 archive probe: N0S 12/90 hits (10 sites, 9 offsets 15m-2d) - PARTIAL_ARCHIVE'],
    },
  },
  {
    id: 'cc',
    name: 'Correlation Coefficient',
    shortLabel: 'CC',
    source: {
      type: 'NOAA_NEXRAD_LEVEL2',
      provider: 'NOAA NEXRAD Level II (single-radar RHO)',
      endpointTemplate: '/api/radar/level2-tile?site={{SITE}}&product=cc&tilt={{TILT}}&z={z}&x={x}&y={y}',
      productCode: 'RHO',
      notes: 'Live per-radar Level II correlation coefficient moment decoded from current volume scans and rendered as XYZ tiles. No merged-radar substitute.',
    },
    availability: 'WORKING',
    archiveSupport: 'NONE',
    superResolutionSupport: 'N/A',
    playbackSupport: 'LIVE_ONLY',
    networks: ['NEXRAD'],
    tiltSupport: ['0.5', '0.9', '1.3', '1.8'],
    dataHonesty: { realData: true, substitute: false, synthetic: false },
    verification: {
      level: 'TESTED_LIVE',
      lastCheckedAt: '2026-11-24',
      evidence: [
        'Live NOAA Level II volume for KLZK parsed; 720 lowest-elevation radials contained RHO moment data',
        'Single-radar RHO moment rendered in XYZ tile route; no merged-data alias',
        'Live-only route; archive playback remains unavailable',
      ],
    },
  },
  {
    id: 'min_cc',
    name: 'Volume-Minimum Correlation Coefficient (Derived)',
    shortLabel: 'mCC',
    source: { type: 'DERIVED', provider: 'NOAA NEXRAD Level II volume scan', endpointTemplate: '/api/radar/level2-tile?site={{SITE}}&product=min_cc&z={z}&x={x}&y={y}', productCode: 'minimum valid RHOHV sampled across available elevation cuts', notes: 'App-derived live map: samples each scan elevation at the map location with a 4/3-earth beam-range correction. This is not a separate official Level III product.' },
    availability: 'PARTIAL',
    archiveSupport: 'UNKNOWN',
    superResolutionSupport: 'N/A',
    playbackSupport: 'LIVE_ONLY',
    networks: ['NEXRAD'],
    tiltSupport: [],
    dataHonesty: { realData: true, substitute: false, synthetic: false, reason: 'Derived from real CC gates in the current live volume; the app does not claim equivalence to a vendor Level III product.' },
    verification: { level: 'PARTIALLY_VERIFIED', lastCheckedAt: CHECKED_AT, evidence: ['Uses real Level II RHOHV gates across the live scan elevation cuts.', 'Volume minimum is an app-derived map; archive playback and exact official Level III equivalence are not claimed.'] },
  },
  {
    id: 'zdr',
    name: 'Differential Reflectivity',
    shortLabel: 'ZDR',
    source: {
      type: 'NOAA_NEXRAD_LEVEL2',
      provider: 'NOAA NEXRAD Level II (single-radar ZDR)',
      endpointTemplate: '/api/radar/level2-tile?site={{SITE}}&product=zdr&tilt={{TILT}}&z={z}&x={x}&y={y}',
      productCode: 'ZDR',
      notes: 'Live per-radar Level II differential reflectivity moment decoded from current volume scans and rendered as XYZ tiles. No merged-radar substitute.',
    },
    availability: 'WORKING',
    archiveSupport: 'NONE',
    superResolutionSupport: 'N/A',
    playbackSupport: 'LIVE_ONLY',
    networks: ['NEXRAD'],
    tiltSupport: ['0.5', '0.9', '1.3', '1.8'],
    dataHonesty: { realData: true, substitute: false, synthetic: false },
    verification: {
      level: 'TESTED_LIVE',
      lastCheckedAt: '2026-11-24',
      evidence: [
        'Live NOAA Level II volume for KLZK parsed; 720 lowest-elevation radials contained ZDR moment data',
        'Single-radar ZDR moment rendered in XYZ tile route; no merged-data alias',
        'Live-only route; archive playback remains unavailable',
      ],
    },
  },
  {
    id: 'kdp',
    name: 'Specific Differential Phase',
    shortLabel: 'KDP',
    source: {
      type: 'NOAA_NEXRAD_LEVEL2',
      provider: 'NOAA NEXRAD Level II PHI (derived KDP)',
      endpointTemplate: '/api/radar/level2-tile?site={{SITE}}&product=kdp&tilt={{TILT}}&z={z}&x={x}&y={y}',
      productCode: 'KDP = one-half range derivative of PHI',
      notes: 'KDP is calculated from real per-radar Level II differential phase by unwrapping phase and applying a centered seven-gate linear fit, masked where RHO is below 0.80. It is not substituted with QPE.',
    },
    availability: 'WORKING',
    archiveSupport: 'UNKNOWN',
    superResolutionSupport: 'N/A',
    playbackSupport: 'NONE',
    networks: ['NEXRAD'],
    tiltSupport: ['0.5', '0.9', '1.3', '1.8'],
    dataHonesty: { realData: true, substitute: false, synthetic: false },
    verification: { level: 'TESTED_LIVE', lastCheckedAt: '2026-11-24', evidence: ['Live NOAA Level II volume for KLZK parsed; 720 lowest-elevation radials contained differential PHI data', 'KDP derived from real PHI moment using a centered seven-gate linear fit', 'Live-only route; archive playback remains unavailable'] },
  },
  {
    id: 'sw',
    name: 'Spectrum Width',
    shortLabel: 'SW',
    source: { type: 'NOAA_NEXRAD_LEVEL2', provider: 'NOAA NEXRAD Level II spectrum-width moment', endpointTemplate: '/api/radar/level2-tile?site={{SITE}}&product=sw&tilt={{TILT}}&z={z}&x={x}&y={y}', productCode: 'SW', notes: 'Per-radar spectrum-width moment decoded from the latest Level II volume. Live only; no archive loop.' },
    availability: 'WORKING',
    archiveSupport: 'UNKNOWN',
    superResolutionSupport: 'N/A',
    playbackSupport: 'NONE',
    networks: ['NEXRAD'],
    tiltSupport: ['0.5', '0.9', '1.3', '1.8'],
    dataHonesty: { realData: true, substitute: false, synthetic: false },
    verification: { level: 'TESTED_LIVE', lastCheckedAt: '2026-11-24', evidence: ['Live NOAA Level II volume for KLZK returned a PNG tile for the 0.5° spectrum-width moment through /api/radar/level2-tile.', 'Live only; archive playback is not claimed.'] },
  },
  {
    id: 'hhc',
    name: 'Hydrometeor Classification',
    shortLabel: 'HHC',
    source: {
      type: 'NOAA_NCEP_WMS',
      provider: 'NOAA NCEP opengeo WMS (RIDGEII BDHC)',
      endpointTemplate: '/api/radar/ncep-wms?product=hhc&site={{SITE}}&bbox={bbox-epsg-3857}&width=256&height=256',
      productCode: 'BDHC',
      notes: 'NCEP opengeo per-radar WMS layer k<SITE>_bdhc (Digital Hydrometeor Classification). Live verified; TIME dimension advertised but archive/playback not yet end-to-end verified in MesoVortexWX.',
    },
    availability: 'PARTIAL',
    archiveSupport: 'UNKNOWN',
    superResolutionSupport: 'N/A',
    playbackSupport: 'LIVE_ONLY',
    networks: ['NEXRAD'],
    tiltSupport: ['0.5'],
    dataHonesty: { realData: true, substitute: false, synthetic: false },
    verification: {
      level: 'TESTED_LIVE',
      lastCheckedAt: '2026-11-23',
      evidence: [
        'NCEP opengeo GetCapabilities lists klzk_bdhc with time dimension and default recent timestamp',
        'GetMap returns image/png for klzk/ktlx/kdmx/kfws BDHC layers',
        'IEM RIDGE N0H/HHC 503 on sampled sites; unidata L3 N0H files exist but not yet decoded/rendered in-app',
        'Archive TIME advertised by NCEP but not yet wired into MesoVortexWX playback - LIVE_ONLY until verified',
      ],
    },
  },
  {
    id: 'qpe',
    name: 'Precipitation / QPE',
    shortLabel: 'QPE',
    source: { type: 'NOAA_AWS_MRMS', provider: 'NOAA MRMS MultiSensor QPE 1-hour Pass 1', endpointTemplate: '/api/radar/mrms-tile?product=qpe&z={z}&x={x}&y={y}', productCode: 'MultiSensor_QPE_01H_Pass1', notes: 'National 1-hour accumulation estimate; grid is not a single-site radar product.' },
    availability: 'WORKING',
    archiveSupport: 'UNKNOWN',
    superResolutionSupport: 'N/A',
    playbackSupport: 'NONE',
    networks: ['NEXRAD'],
    tiltSupport: [],
    dataHonesty: { realData: true, substitute: false, synthetic: false },
    verification: { level: 'TESTED_LIVE', lastCheckedAt: '2026-11-24', evidence: ['Live NOAA MRMS MultiSensor_QPE_01H_Pass1 decoded and returned an image/png tile; the route enforces a three-hour staleness limit.', 'This is the one-hour Pass 1 national accumulation, not a per-site radar image.'] },
  },
  {
    id: 'nrot',
    name: 'Normalized Rotation (NROT)',
    shortLabel: 'NROT',
    source: { type: 'NONE', provider: 'Unverified', notes: 'Prior implementation duplicated velocity (N0U) - data lie. Disabled until verified distinct source exists.' },
    availability: 'UNAVAILABLE',
    archiveSupport: 'UNKNOWN',
    superResolutionSupport: 'N/A',
    playbackSupport: 'NONE',
    networks: ['NEXRAD'],
    tiltSupport: [],
    dataHonesty: { realData: false, substitute: false, synthetic: false, reason: 'No verified distinct source; prior mapping was unsafe.' },
    unavailableReason: 'DATA UNAVAILABLE - No verified NROT source. Prior velocity-duplicate mapping disabled.',
    verification: { level: 'UNVERIFIED', lastCheckedAt: CHECKED_AT, evidence: ['prior audit: norm_vel mapped to N0U', 'nexrad/frames returns 404', 'Sprint 2: no verified distinct NROT source found'] },
  },
  {
    id: 'azshear',
    name: 'AzShear / Rotation Tracks',
    shortLabel: 'AZ',
    source: { type: 'NOAA_AWS_MRMS', provider: 'NOAA MRMS merged low-level azimuthal shear', endpointTemplate: '/api/radar/mrms-tile?product=azshear&z={z}&x={x}&y={y}', productCode: 'MergedAzShear_0-2kmAGL', notes: 'National 0–2 km AGL merged azimuthal shear field. This is not per-site N0S storm-relative velocity.' },
    availability: 'WORKING',
    archiveSupport: 'UNKNOWN',
    superResolutionSupport: 'N/A',
    playbackSupport: 'NONE',
    networks: ['NEXRAD'],
    tiltSupport: [],
    dataHonesty: { realData: true, substitute: false, synthetic: false },
    verification: { level: 'TESTED_LIVE', lastCheckedAt: '2026-11-24', evidence: ['Live NOAA MRMS MergedAzShear_0-2kmAGL decoded and returned an image/png tile.', 'This is the national 0–2 km AGL AzShear grid; no N0S fallback is used.'] },
  },
  {
    id: 'mesh',
    name: 'MESH',
    shortLabel: 'MESH',
    source: { type: 'NOAA_AWS_MRMS', provider: 'NOAA MRMS Maximum Expected Size of Hail', endpointTemplate: '/api/radar/mrms-tile?product=mesh&z={z}&x={x}&y={y}', productCode: 'MESH', notes: 'National MRMS MESH estimate; the tile is the current 2D grid, not a time-maximum swath.' },
    availability: 'WORKING',
    archiveSupport: 'UNKNOWN',
    superResolutionSupport: 'N/A',
    playbackSupport: 'NONE',
    networks: ['NEXRAD'],
    tiltSupport: [],
    dataHonesty: { realData: true, substitute: false, synthetic: false },
    verification: { level: 'TESTED_LIVE', lastCheckedAt: '2026-11-24', evidence: ['Live NOAA MRMS MESH decoded and returned an image/png tile; NSSL defines this grid in millimeters.', 'The route selects current MESH, not a time-maximum hail swath.'] },
  },
  {
    id: 'tops',
    name: 'Echo Tops',
    shortLabel: 'ET',
    source: { type: 'NOAA_AWS_MRMS', provider: 'NOAA MRMS 18-dBZ echo-top grid', endpointTemplate: '/api/radar/mrms-tile?product=tops&z={z}&x={x}&y={y}', productCode: 'EchoTop_18', notes: '18 dBZ echo-top height in km MSL; national MRMS grid, not per-site enhanced echo tops.' },
    availability: 'WORKING',
    archiveSupport: 'UNKNOWN',
    superResolutionSupport: 'N/A',
    playbackSupport: 'NONE',
    networks: ['NEXRAD'],
    tiltSupport: [],
    dataHonesty: { realData: true, substitute: false, synthetic: false },
    verification: { level: 'TESTED_LIVE', lastCheckedAt: '2026-11-24', evidence: ['Live NOAA MRMS EchoTop_18 decoded and returned an image/png tile.', 'NSSL defines this field as 18 dBZ echo-top height in km MSL.'] },
  },
  {
    id: 'vil',
    name: 'Vertically Integrated Liquid',
    shortLabel: 'VIL',
    source: { type: 'NOAA_AWS_MRMS', provider: 'NOAA MRMS Vertically Integrated Liquid', endpointTemplate: '/api/radar/mrms-tile?product=vil&z={z}&x={x}&y={y}', productCode: 'VIL', notes: 'National MRMS vertically integrated liquid grid (kg/m²); not a per-site NEXRAD Level III field.' },
    availability: 'WORKING',
    archiveSupport: 'UNKNOWN',
    superResolutionSupport: 'N/A',
    playbackSupport: 'NONE',
    networks: ['NEXRAD'],
    tiltSupport: [],
    dataHonesty: { realData: true, substitute: false, synthetic: false },
    verification: { level: 'TESTED_LIVE', lastCheckedAt: '2026-11-24', evidence: ['Live NOAA MRMS VIL decoded and returned an image/png tile; the route uses the exact current VIL grid.'] },
  },
  {
    id: 'vil_density',
    name: 'VIL Density',
    shortLabel: 'VILD',
    source: { type: 'NOAA_AWS_MRMS', provider: 'NOAA MRMS VIL Density', endpointTemplate: '/api/radar/mrms-tile?product=vil_density&z={z}&x={x}&y={y}', productCode: 'VIL_Density', notes: 'National VIL density grid in g/m³; NOAA defines it as VIL divided by 18-dBZ echo-top height.' },
    availability: 'WORKING',
    archiveSupport: 'UNKNOWN',
    superResolutionSupport: 'N/A',
    playbackSupport: 'NONE',
    networks: ['NEXRAD'],
    tiltSupport: [],
    dataHonesty: { realData: true, substitute: false, synthetic: false },
    verification: { level: 'TESTED_LIVE', lastCheckedAt: '2026-11-24', evidence: ['Live NOAA MRMS VIL_Density decoded and returned an image/png tile.', 'NSSL defines VIL_Density in g/m³ from VIL divided by the 18 dBZ echo-top height.'] },
  },
  {
    id: 'hail_detection',
    name: 'Hail Severity Index (SHI)',
    shortLabel: 'HAIL',
    source: { type: 'NOAA_AWS_MRMS', provider: 'NOAA MRMS Severe Hail Index', endpointTemplate: '/api/radar/mrms-tile?product=hail_detection&z={z}&x={x}&y={y}', productCode: 'SHI', notes: 'Displays MRMS SHI, a hail-severity index. It is not a probability product or a tracked hail swath.' },
    availability: 'WORKING',
    archiveSupport: 'UNKNOWN',
    superResolutionSupport: 'N/A',
    playbackSupport: 'NONE',
    networks: ['NEXRAD'],
    tiltSupport: [],
    dataHonesty: { realData: true, substitute: false, synthetic: false },
    verification: { level: 'TESTED_LIVE', lastCheckedAt: '2026-11-24', evidence: ['Live NOAA MRMS SHI decoded and returned an image/png tile.', 'UI identifies SHI as a severity index, not as hail probability or a tracked swath.'] },
  },
  {
    id: 'rotation_tracks',
    name: 'Rotation Tracks',
    shortLabel: 'ROTTRK',
    source: { type: 'NOAA_AWS_MRMS', provider: 'NOAA MRMS 30-minute rotation track', endpointTemplate: '/api/radar/mrms-tile?product=rotation_tracks&z={z}&x={x}&y={y}', productCode: 'RotationTrack30min', notes: 'National MRMS 30-minute rotation-track field; this is a time-window product, with no app playback loop.' },
    availability: 'WORKING',
    archiveSupport: 'UNKNOWN',
    superResolutionSupport: 'N/A',
    playbackSupport: 'NONE',
    networks: ['NEXRAD'],
    tiltSupport: [],
    dataHonesty: { realData: true, substitute: false, synthetic: false },
    verification: { level: 'TESTED_LIVE', lastCheckedAt: '2026-11-24', evidence: ['Live NOAA MRMS RotationTrack30min decoded and returned an image/png tile.', 'No archive playback is claimed; product represents the rolling 30-minute period.'] },
  },
  {
    id: 'cross_section',
    name: 'Reflectivity Cross Sections',
    shortLabel: 'XSEC',
    source: { type: 'NOAA_NEXRAD_LEVEL2', provider: 'NOAA NEXRAD Level II on AWS', notes: 'Live single-radar transect extraction from measured reflectivity gates across decoded elevation sweeps. The viewer plots gate samples at approximate 4/3-earth beam heights; it is not a Cartesian volume reconstruction.' },
    availability: 'PARTIAL',
    archiveSupport: 'NONE',
    superResolutionSupport: 'UNKNOWN',
    playbackSupport: 'LIVE_ONLY',
    networks: ['NEXRAD'],
    tiltSupport: [],
    dataHonesty: { realData: true, substitute: false, synthetic: false, reason: 'Measured Level II reflectivity gates are plotted at approximate heights above radar level. Terrain-corrected AGL, Cartesian 3-D interpolation, multi-radar composites, and archive playback are not implemented.' },
    verification: { level: 'TESTED_LIVE', lastCheckedAt: '2026-11-24', evidence: ['POST /api/radar/cross-section reads NOAA Level II and returns measured reflectivity samples by elevation sweep.', 'Map-to-viewer XSEC workflow is implemented; transect columns use equal great-circle distance sampling.', 'GitHub Actions production build, TypeScript check, and live KLZK smoke test passed; CI confirmed 12 sweeps and 135 measured gates.'] },
  },
  {
    id: 'gate_filter',
    name: 'Reflectivity Gate Filtering',
    shortLabel: 'GATE',
    source: { type: 'NONE', provider: 'Unverified', notes: 'No verified gate-filtering processing pipeline exposed as a user product.' },
    availability: 'UNAVAILABLE',
    archiveSupport: 'UNKNOWN',
    superResolutionSupport: 'N/A',
    playbackSupport: 'NONE',
    networks: ['NEXRAD'],
    tiltSupport: [],
    dataHonesty: { realData: false, substitute: false, synthetic: false, reason: 'Not implemented/verified.' },
    unavailableReason: 'DATA UNAVAILABLE - Reflectivity gate filtering is not implemented/verified.',
    verification: { level: 'UNVERIFIED', lastCheckedAt: CHECKED_AT, evidence: ['Phase 3A catalog addition: feature requested but no verified implementation'] },
  },
  {
    id: 'precip_rate',
    name: 'Precipitation Rate',
    shortLabel: 'RATE',
    source: { type: 'NOAA_AWS_MRMS', provider: 'NOAA MRMS PrecipRate', endpointTemplate: '/api/radar/mrms-tile?product=precip_rate&z={z}&x={x}&y={y}', productCode: 'PrecipRate', notes: 'National MRMS radar precipitation rate in mm/hr; separate from accumulated QPE.' },
    availability: 'WORKING',
    archiveSupport: 'UNKNOWN',
    superResolutionSupport: 'N/A',
    playbackSupport: 'NONE',
    networks: ['NEXRAD'],
    tiltSupport: [],
    dataHonesty: { realData: true, substitute: false, synthetic: false },
    verification: { level: 'TESTED_LIVE', lastCheckedAt: '2026-11-24', evidence: ['Live NOAA MRMS PrecipRate decoded and returned an image/png tile; product units are mm/hr.'] },
  },
  {
    id: 'rain_mix_snow',
    name: 'Surface Precipitation Type',
    shortLabel: 'RMS',
    source: { type: 'NOAA_AWS_MRMS', provider: 'NOAA MRMS PrecipFlag', endpointTemplate: '/api/radar/mrms-tile?product=rain_mix_snow&z={z}&x={x}&y={y}', productCode: 'PrecipFlag', notes: 'Surface precipitation type: warm/cold stratiform rain, snow, convective rain, hail-mixed rain, and tropical rain classes. It is categorical, not an intensity field.' },
    availability: 'WORKING',
    archiveSupport: 'UNKNOWN',
    superResolutionSupport: 'N/A',
    playbackSupport: 'NONE',
    networks: ['NEXRAD'],
    tiltSupport: [],
    dataHonesty: { realData: true, substitute: false, synthetic: false },
    verification: { level: 'TESTED_LIVE', lastCheckedAt: '2026-11-24', evidence: ['NOAA NSSL PrecipFlag flag table defines values 0, 1, 3, 6, 7, 10, 91, and 96; app maps the precipitation categories to distinct colors.', 'The acronym RMS is retained in the UI, but the product is precipitation type rather than intensity.'] },
  },
  {
    id: 'storm_analysis',
    name: 'Radar-Derived Storm Analysis',
    shortLabel: 'ANLZ',
    source: { type: 'NOAA_NEXRAD_LEVEL2', provider: 'NOAA NEXRAD Level II on AWS (single radar)', endpointTemplate: '/api/radar/storm-analysis?site={{SITE}}', productCode: 'REF, VEL, RHOHV, ZDR, PHI (KDP derived only where PHI is present)', notes: 'Live per-radar scan analysis. Rotation is a transparent adjacent-radial velocity-shear proxy, not proprietary NROT or a tornado detector. Reflectivity and dual-pol statistics are computed only from measured Level II gates. Outputs are scan snapshots, not tracked storm objects.' },
    availability: 'PARTIAL',
    archiveSupport: 'UNKNOWN',
    superResolutionSupport: 'N/A',
    playbackSupport: 'NONE',
    networks: ['NEXRAD'],
    tiltSupport: [],
    dataHonesty: { realData: true, substitute: false, synthetic: false, reason: 'Live single-radar Level II measurements. Rotation is an app-derived azimuthal-shear/couplet proxy; it is not official NROT, mesocyclone detection, or a tornado warning. Missing moments are reported as unavailable.' },
    verification: { level: 'PARTIALLY_VERIFIED', lastCheckedAt: '2026-11-24', evidence: ['New /api/radar/storm-analysis endpoint computes per-sweep measured reflectivity statistics, adjacent-radial velocity couplets/azimuthal-shear proxy, and available RHOHV/ZDR/PHI-derived KDP summaries.', 'lib/radar/rotation-detection.ts turns those measured diagnostics into deterministic explainable markers with strength, confidence, trend, disabled outputs, and no tornado probability or EF estimate.', 'scripts/test-rotation-detection.mjs verifies deterministic classification, confidence, trend, ring geometry, and failure to flag below screening thresholds.', 'Live only; one radar and one scan snapshot. No archive tracking or multi-radar object association.'] },
  },
  {
    id: 'volume_scan',
    name: 'Radar Volume Scans and Elevation-Angle Selection',
    shortLabel: 'VOL',
    source: { type: 'NOAA_NEXRAD_LEVEL2', provider: 'NOAA NEXRAD Level II on AWS', notes: 'Current live volume scan is decoded into measured elevation sweeps and moment availability; archive volume playback and 3D rendering are not provided.' },
    availability: 'PARTIAL',
    archiveSupport: 'UNKNOWN',
    superResolutionSupport: 'N/A',
    playbackSupport: 'LIVE_ONLY',
    networks: ['NEXRAD'],
    tiltSupport: [],
    dataHonesty: { realData: true, substitute: false, synthetic: false, reason: 'Live Level II scan inventory is real; archive, 3D rendering, and every moment/elevation combination are not claimed.' },
    verification: { level: 'PARTIALLY_VERIFIED', lastCheckedAt: CHECKED_AT, evidence: ['Live NOAA Level II scan decoder exposes elevation sweeps and per-sweep moments; inventory and live sweep navigation supported'] },
  },
  {
    id: 'tilt_selection',
    name: 'Individual Radar Tilt Selection',
    shortLabel: 'TILT',
    source: { type: 'IEM_RIDGE', provider: 'IEM / NOAA NEXRAD (partial)', notes: 'Tilt selection is available for verified/partial reflectivity and velocity products; not all requested tilts/products verified.' },
    availability: 'PARTIAL',
    archiveSupport: 'PARTIAL_ARCHIVE',
    superResolutionSupport: 'UNKNOWN',
    playbackSupport: 'PARTIAL_ARCHIVE',
    networks: ['NEXRAD', 'TDWR'],
    tiltSupport: ['0.5', '0.9', '1.3', '1.8'],
    dataHonesty: { realData: true, substitute: false, synthetic: false, reason: 'Available only for verified/partial supported products and tilts.' },
    verification: { level: 'PARTIALLY_VERIFIED', lastCheckedAt: CHECKED_AT, evidence: ['ref/vel support tilt selection in capability matrix; srvel 0.5 only; many products unavailable'] },
  },
  {
    id: 'gate_to_gate_shear',
    name: 'Gate-to-Gate Shear',
    shortLabel: 'GATE',
    source: { type: 'NOAA_NEXRAD_LEVEL2', provider: 'NOAA NEXRAD Level II velocity moment (derived)', endpointTemplate: '/api/radar/level2-tile?site={{SITE}}&product=gate_to_gate_shear&tilt={{TILT}}&z={z}&x={x}&y={y}', productCode: 'absolute difference between adjacent range gates, converted to knots', notes: 'Per-radial adjacent-range-gate velocity difference from real Level II velocity. This is a simple gate-pair shear display, not a storm-relative or multi-gate mesocyclone algorithm.' },
    availability: 'WORKING',
    archiveSupport: 'UNKNOWN',
    superResolutionSupport: 'N/A',
    playbackSupport: 'NONE',
    networks: ['NEXRAD'],
    tiltSupport: ['0.5', '0.9', '1.3', '1.8'],
    dataHonesty: { realData: true, substitute: false, synthetic: false },
    verification: { level: 'TESTED_LIVE', lastCheckedAt: '2026-11-24', evidence: ['Algorithm samples adjacent range gates in the real NOAA Level II velocity moment, reports absolute difference in knots, and returns transparent pixels below 10 kt.', 'This intentionally does not claim normalized rotation or mesocyclone detection.'] },
  },
  {
    // Phase 18A: this is the verified super-resolution reflectivity path. It
    // renders the raw Level II DB_DH REFH gates (0.5° azimuth, 250 m gate
    // spacing) rather than the down-sampled IEM N0B-family Level III raster.
    id: 'super_res_ref',
    name: 'Super-Resolution Reflectivity',
    shortLabel: 'SR-REF',
    source: {
      type: 'NOAA_NEXRAD_LEVEL2',
      provider: 'NOAA NEXRAD Level II reflectivity moment',
      endpointTemplate: '/api/radar/level2-tile?site={{SITE}}&product=sr_ref&tilt={{TILT}}&z={z}&x={x}&y={y}',
      productCode: 'DB_DH REFH (Level II)',
      notes: 'Raw Level II reflectivity is the super-resolution feed: 0.5° azimuth and 250 m gates. Values are the decoded dBZ as transmitted; no resampling, no legacy Level III raster.',
    },
    availability: 'WORKING',
    archiveSupport: 'NONE',
    superResolutionSupport: 'YES',
    playbackSupport: 'LIVE_ONLY',
    networks: ['NEXRAD'],
    tiltSupport: ['0.5', '0.9', '1.3', '1.8'],
    dataHonesty: { realData: true, substitute: false, synthetic: false, reason: 'Decoded Level II gates; this is why it supersedes the legacy N0B raster as the preferred reflectivity default.' },
    verification: { level: 'TESTED_LIVE', lastCheckedAt: CHECKED_AT, evidence: ['components/RadarMap requests /api/radar/level2-tile?product=sr_ref for the super-resolution reflectivity product', 'level2RgbaTile renders the decoded Level II reflectivity moment per gate', 'Live only; no archive loop is claimed'] },
  },
  {
    // Phase 18A: verified super-resolution velocity path (see super_res_ref).
    id: 'super_res_vel',
    name: 'Super-Resolution Velocity',
    shortLabel: 'SR-VEL',
    source: {
      type: 'NOAA_NEXRAD_LEVEL2',
      provider: 'NOAA NEXRAD Level II velocity moment',
      endpointTemplate: '/api/radar/level2-tile?site={{SITE}}&product=sr_vel&tilt={{TILT}}&z={z}&x={x}&y={y}',
      productCode: 'DB_DH VEL (Level II radial velocity)',
      notes: 'Raw Level II radial velocity, m/s, folded to the per-radial Nyquist interval from the Level II RAD block. Displayed by direction; this is not storm-relative motion and is not dealiased for display.',
    },
    availability: 'WORKING',
    archiveSupport: 'NONE',
    superResolutionSupport: 'YES',
    playbackSupport: 'LIVE_ONLY',
    networks: ['NEXRAD'],
    tiltSupport: ['0.5', '0.9', '1.3', '1.8'],
    dataHonesty: { realData: true, substitute: false, synthetic: false, reason: 'Decoded Level II velocity gates; this is why it supersedes the legacy N0U raster as the preferred velocity default.' },
    verification: { level: 'TESTED_LIVE', lastCheckedAt: CHECKED_AT, evidence: ['components/RadarMap requests /api/radar/level2-tile?product=sr_vel for the super-resolution velocity product', 'Per-radial Nyquist is read from the Level II RAD block', 'Live only; no archive loop is claimed'] },
  },
  {
    // Phase 18A: raw differential phase was previously only exposed indirectly
    // through KDP. The Level II decoder already decodes PHI, so the moment is
    // now its own verified product.
    id: 'phi',
    name: 'Differential Phase',
    shortLabel: 'PHI',
    source: {
      type: 'NOAA_NEXRAD_LEVEL2',
      provider: 'NOAA NEXRAD Level II differential phase moment',
      endpointTemplate: '/api/radar/level2-tile?site={{SITE}}&product=phi&tilt={{TILT}}&z={z}&x={x}&y={y}',
      productCode: 'PS (differential phase)',
      notes: 'Degrees as decoded. Masked below 10° because clear-air phase is noise, not signal. KDP remains a separate derived product.',
    },
    availability: 'WORKING',
    archiveSupport: 'NONE',
    superResolutionSupport: 'YES',
    playbackSupport: 'LIVE_ONLY',
    networks: ['NEXRAD'],
    tiltSupport: ['0.5', '0.9', '1.3', '1.8'],
    dataHonesty: { realData: true, substitute: false, synthetic: false, reason: 'Decoded Level II PHI gates; not substituted with KDP or QPE.' },
    verification: { level: 'TESTED_LIVE', lastCheckedAt: CHECKED_AT, evidence: ['level2RgbaTile renders the decoded Level II PHI moment per gate', 'KDP continues to be derived from PHI by a documented 7-gate fit'] },
  },
  {
    // Phase 18A: three-hour accumulations were missing from the catalog.
    id: 'qpe_3h',
    name: 'Three-Hour MultiSensor QPE',
    shortLabel: 'QPE3H',
    source: {
      type: 'NOAA_AWS_MRMS',
      provider: 'NOAA MRMS MultiSensor_QPE_03H_Pass1',
      productCode: 'MultiSensor_QPE_03H_Pass1',
      notes: 'Live grib2 grid from mrms.ncep.noaa.gov. Same staleness rule as the 1-hour QPE product.',
    },
    availability: 'WORKING',
    archiveSupport: 'NONE',
    superResolutionSupport: 'N/A',
    playbackSupport: 'NONE',
    networks: ['NEXRAD'],
    tiltSupport: [],
    dataHonesty: { realData: true, substitute: false, synthetic: false, reason: 'Real MRMS three-hour accumulation grid; not a rescale of the 1-hour product.' },
    verification: { level: 'TESTED_LIVE', lastCheckedAt: CHECKED_AT, evidence: ['MRMS_GRID_PRODUCTS includes MultiSensor_QPE_03H_Pass1', 'Rendered through the existing verified /api/radar/mrms-tile grib2 pipeline'] },
  },
  {
    // Phase 18A: requested in the audit, no verified upstream source exists.
    id: 'storm_total_qpe',
    name: 'Storm Total Accumulation',
    shortLabel: 'QPE-STP',
    source: { type: 'NONE', provider: 'No verified MRMS storm-total accumulation grid', notes: 'No storm-total QPE product was found on the MRMS 2D grib2 endpoint; the 1-hour, 3-hour, 6-hour, 12-hour, 24-hour and 72-hour accumulations are verified.' },
    availability: 'UNAVAILABLE',
    archiveSupport: 'UNKNOWN',
    superResolutionSupport: 'N/A',
    playbackSupport: 'NONE',
    networks: ['NEXRAD'],
    tiltSupport: [],
    dataHonesty: { realData: false, substitute: false, synthetic: false, reason: 'Listed for catalog completeness only; no verified source to render.' },
    unavailableReason: 'DATA UNAVAILABLE - No verified storm-total QPE source. The app does not estimate a storm total from the available accumulation windows.',
    verification: { level: 'UNVERIFIED', lastCheckedAt: CHECKED_AT, evidence: ['MRMS 2D grib2 endpoint has no storm-total accumulation product', 'Estimating a storm total from 1h/3h grids would be a derived product and is not claimed'] },
  },
  {
    // Documents the existing Composite map mode. This is not a new product or
    // a single-site product; it is the national N0Q raster already used by
    // RadarMap. Phase 4B adds honest metadata without changing the source.
    id: 'composite_n0q',
    name: 'Composite Reflectivity (National N0Q)',
    shortLabel: 'N0Q',
    source: {
      type: 'IEM_RIDGE',
      provider: 'Iowa Environmental Mesonet (IEM) national N0Q mosaic',
      endpointTemplate: 'https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/nexrad-n0q-900913/{z}/{x}/{y}.png',
      productCode: 'nexrad-n0q-900913',
      notes: 'Composite mode displays IEM national N0Q imagery directly. It is not the single-site N0B production path, has no per-site tilt semantics, and no verified archive playback.',
    },
    availability: 'PARTIAL',
    archiveSupport: 'NONE',
    superResolutionSupport: 'N/A',
    playbackSupport: 'LIVE_ONLY',
    networks: ['NEXRAD'],
    tiltSupport: [],
    dataHonesty: { realData: true, substitute: false, synthetic: false, reason: 'Real national N0Q raster; not a silent migration of the single-site N0B path.' },
    verification: { level: 'PARTIALLY_VERIFIED', lastCheckedAt: CHECKED_AT, evidence: ['components/RadarMap.tsx Composite mode requests the IEM nexrad-n0q-900913 raster directly', 'No archive or per-tilt control is exposed for this mode'] },
  },
  // ============================================================
  // CANADA - Environment and Climate Change Canada (ECCC/MSC)
  // ============================================================
  {
    id: 'canada_ref',
    name: 'Canada Reflectivity Composite (ECCC RADAR_1KM_RRAI)',
    shortLabel: 'CAN-REF',
    source: {
      type: 'ECCC_GEOMET_WMS',
      provider: 'Environment and Climate Change Canada (ECCC/MSC) GeoMet WMS',
      endpointTemplate: 'https://geo.weather.gc.ca/geomet?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=RADAR_1KM_RRAI&STYLES=Radar-Rain_14colors&CRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256&FORMAT=image/png&TRANSPARENT=true',
      productCode: 'RADAR_1KM_RRAI',
      notes: 'National 1 km radar reflectivity composite. WMS GetCapabilities exposes TIME dimension (ISO8601, PT6M steps, default=latest; observed lag ~5 min vs wall clock). GetMap with EPSG:3857 BBOX returns real 256x256 PNGs. Animation via TIME is possible but not wired into the composite selector (static latest frame).',
    },
    availability: 'WORKING',
    archiveSupport: 'PARTIAL',
    superResolutionSupport: 'N/A',
    playbackSupport: 'PARTIAL_ARCHIVE',
    networks: ['CANADA'],
    tiltSupport: [],
    dataHonesty: { realData: true, substitute: false, synthetic: false },
    verification: {
      level: 'VERIFIED',
      lastCheckedAt: '2026-12-31',
      evidence: [
        'WMS GetCapabilities verified: RADAR_1KM_RRAI layer with TIME dimension (PT6M, 3-hour history)',
        'GetMap with EPSG:3857 BBOX returns real 256x256 PNG tiles',
        'Verified live 2026-12-31: tiles load and display correctly in MesoVortexWX Composite selector',
      ],
    },
  },
  {
    id: 'canada_snow',
    name: 'Canada Snowfall Rate Composite (ECCC RADAR_1KM_RSNO)',
    shortLabel: 'CAN-SNOW',
    source: {
      type: 'ECCC_GEOMET_WMS',
      provider: 'Environment and Climate Change Canada (ECCC/MSC) GeoMet WMS',
      endpointTemplate: 'https://geo.weather.gc.ca/geomet?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=RADAR_1KM_RSNO&STYLES=Radar-Snow_14colors&CRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256&FORMAT=image/png&TRANSPARENT=true',
      productCode: 'RADAR_1KM_RSNO',
      notes: 'National 1 km radar snowfall rate composite (cm/hr). Same WMS endpoint as reflectivity, different layer/style.',
    },
    availability: 'WORKING',
    archiveSupport: 'PARTIAL',
    superResolutionSupport: 'N/A',
    playbackSupport: 'PARTIAL_ARCHIVE',
    networks: ['CANADA'],
    tiltSupport: [],
    dataHonesty: { realData: true, substitute: false, synthetic: false },
    verification: {
      level: 'VERIFIED',
      lastCheckedAt: '2026-12-31',
      evidence: ['WMS GetCapabilities verified: RADAR_1KM_RSNO layer with TIME dimension'],
    },
  },
  {
    id: 'canada_site_ref',
    name: 'Canada Individual Radar Reflectivity (ECCC GeoMet)',
    shortLabel: 'CAN-SITE-REF',
    source: {
      type: 'ECCC_GEOMET_WMS',
      provider: 'Environment and Climate Change Canada (ECCC/MSC) GeoMet WMS',
      endpointTemplate: 'https://geo.weather.gc.ca/geomet?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=RADAR_1KM_RRAI_SITE_{{SITE}}&STYLES=Radar-Rain_14colors&CRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256&FORMAT=image/png&TRANSPARENT=true',
      productCode: 'RADAR_1KM_RRAI_SITE_*',
      notes: 'Individual Canadian radar site reflectivity via GeoMet WMS. Layer availability per site varies; not all 32 sites may have individual site layers exposed. Data honesty: if a site layer is not available, show DATA UNAVAILABLE rather than substituting composite.',
    },
    availability: 'PARTIAL',
    archiveSupport: 'UNKNOWN',
    superResolutionSupport: 'N/A',
    playbackSupport: 'LIVE_ONLY',
    networks: ['CANADA'],
    tiltSupport: [],
    dataHonesty: { realData: true, substitute: false, synthetic: false, reason: 'Individual site layers may not be available for all 32 radars; verified per-site when layer exists.' },
    verification: {
      level: 'PARTIALLY_VERIFIED',
      lastCheckedAt: '2026-12-31',
      evidence: ['WMS GetCapabilities lists RADAR_1KM_RRAI_SITE_* layers; per-site availability requires individual verification'],
    },
  },
  // ============================================================
  // MEXICO - Servicio Meteorológico Nacional (SMN/CONAGUA)
  // ============================================================
  {
    id: 'mexico_ref',
    name: 'Mexico Reflectivity (SMN/CONAGUA PPI)',
    shortLabel: 'MEX-REF',
    source: {
      type: 'SMN_CONAGUA',
      provider: 'Servicio Meteorológico Nacional (SMN/CONAGUA)',
      endpointTemplate: 'https://smn.conagua.gob.mx/tools/GUI/radares/{{SITE}}/{{SITE}}_ppi.php',
      productCode: 'PPI (Z)',
      notes: 'Individual Mexican radar PPI (Plan Position Indicator) reflectivity. Each radar has static and animated (GIF) products. Coverage varies by site (120-450 km). Products: PPI (reflectivity), VEL (velocity), CMAX (composite maximum reflectivity), RainRate (precipitation intensity), HailP (hail probability). Verified via SMN official viewer (visor_radares_v2/v3).',
    },
    availability: 'WORKING',
    archiveSupport: 'PARTIAL',
    superResolutionSupport: 'N/A',
    playbackSupport: 'PARTIAL_ARCHIVE',
    networks: ['MEXICO'],
    tiltSupport: [],
    dataHonesty: { realData: true, substitute: false, synthetic: false, reason: 'Official SMN/CONAGUA radar imagery via public viewer. GIF animations provide limited playback.' },
    verification: {
      level: 'VERIFIED',
      lastCheckedAt: '2026-12-31',
      evidence: [
        'SMN visor_radares_v2/v3 verified: individual radar PPI/VEL/CMAX products accessible',
        'TropicalGlobe/WMO radar database confirms coordinates and availability for 11/13 radars',
        'GIF animations provide real-time playback (10-min updates typical)',
        'Known intermittent availability for some sites (Acapulco, Alvarado, El Palmito often offline)',
      ],
    },
  },
  {
    id: 'mexico_vel',
    name: 'Mexico Radial Velocity (SMN/CONAGUA VEL)',
    shortLabel: 'MEX-VEL',
    source: {
      type: 'SMN_CONAGUA',
      provider: 'Servicio Meteorológico Nacional (SMN/CONAGUA)',
      endpointTemplate: 'https://smn.conagua.gob.mx/tools/GUI/radares/{{SITE}}/{{SITE}}_vel.php',
      productCode: 'VEL',
      notes: 'Individual Mexican radar radial velocity (Doppler). Same availability pattern as reflectivity PPI. Dual-pol capable sites (Sabancuy, El Mozotal) may have additional products.',
    },
    availability: 'WORKING',
    archiveSupport: 'PARTIAL',
    superResolutionSupport: 'N/A',
    playbackSupport: 'PARTIAL_ARCHIVE',
    networks: ['MEXICO'],
    tiltSupport: [],
    dataHonesty: { realData: true, substitute: false, synthetic: false },
    verification: {
      level: 'VERIFIED',
      lastCheckedAt: '2026-12-31',
      evidence: ['SMN viewer verified: VEL product available for all active radars'],
    },
  },
  {
    id: 'mexico_cmax',
    name: 'Mexico Composite Maximum Reflectivity (SMN/CONAGUA CMAX)',
    shortLabel: 'MEX-CMAX',
    source: {
      type: 'SMN_CONAGUA',
      provider: 'Servicio Meteorológico Nacional (SMN/CONAGUA)',
      endpointTemplate: 'https://smn.conagua.gob.mx/tools/GUI/radares/{{SITE}}/{{SITE}}_cmax.php',
      productCode: 'CMAX (Z)',
      notes: 'Individual Mexican radar CMAX (composite maximum reflectivity). Available for most radars. Provides column-maximum reflectivity display.',
    },
    availability: 'WORKING',
    archiveSupport: 'PARTIAL',
    superResolutionSupport: 'N/A',
    playbackSupport: 'PARTIAL_ARCHIVE',
    networks: ['MEXICO'],
    tiltSupport: [],
    dataHonesty: { realData: true, substitute: false, synthetic: false },
    verification: {
      level: 'VERIFIED',
      lastCheckedAt: '2026-12-31',
      evidence: ['SMN viewer verified: CMAX product available for most radars'],
    },
  },
  {
    id: 'mexico_rainrate',
    name: 'Mexico Precipitation Intensity / Rain Rate (SMN/CONAGUA RainRate)',
    shortLabel: 'MEX-RATE',
    source: {
      type: 'SMN_CONAGUA',
      provider: 'Servicio Meteorológico Nacional (SMN/CONAGUA)',
      endpointTemplate: 'https://smn.conagua.gob.mx/tools/GUI/radares/{{SITE}}/{{SITE}}_rainrate.php',
      productCode: 'RainRate',
      notes: 'Individual Mexican radar precipitation intensity (mm/hr). Available for most radars.',
    },
    availability: 'WORKING',
    archiveSupport: 'PARTIAL',
    superResolutionSupport: 'N/A',
    playbackSupport: 'PARTIAL_ARCHIVE',
    networks: ['MEXICO'],
    tiltSupport: [],
    dataHonesty: { realData: true, substitute: false, synthetic: false },
    verification: {
      level: 'VERIFIED',
      lastCheckedAt: '2026-12-31',
      evidence: ['SMN viewer verified: RainRate product available for most radars'],
    },
  },
  {
    id: 'mexico_hailp',
    name: 'Mexico Hail Probability (SMN/CONAGUA HailP)',
    shortLabel: 'MEX-HAILP',
    source: {
      type: 'SMN_CONAGUA',
      provider: 'Servicio Meteorológico Nacional (SMN/CONAGUA)',
      endpointTemplate: 'https://smn.conagua.gob.mx/tools/GUI/radares/{{SITE}}/{{SITE}}_hailp.php',
      productCode: 'HailP',
      notes: 'Individual Mexican radar hail probability. Available for dual-pol capable radars (Sabancuy, El Mozotal, Catedral) and potentially others.',
    },
    availability: 'PARTIAL',
    archiveSupport: 'UNKNOWN',
    superResolutionSupport: 'N/A',
    playbackSupport: 'LIVE_ONLY',
    networks: ['MEXICO'],
    tiltSupport: [],
    dataHonesty: { realData: true, substitute: false, synthetic: false, reason: 'Only verified for dual-pol radars; availability for other sites unconfirmed.' },
    verification: {
      level: 'PARTIALLY_VERIFIED',
      lastCheckedAt: '2026-12-31',
      evidence: ['SMN viewer shows HailP for Catedral radar; dual-pol capability confirmed for Sabancuy and El Mozotal'],
    },
  },
] as const;

const RADAR_PRODUCT_ALIASES: Record<string, string> = {
  ref: 'ref', reflectivity: 'ref', br: 'ref', ref_x: 'ref_x', max_ref: 'max_ref', comp_ref: 'composite_n0q',
  vel: 'vel', velocity: 'vel', bv: 'vel',
  srvel: 'srvel', srv: 'srvel', sr_v: 'srvel', storm_relative_velocity: 'srvel',
  cc: 'cc', correlation: 'cc', correlation_coefficient: 'cc',
  min_cc: 'min_cc', mcc: 'min_cc',
  zdr: 'zdr', differential_reflectivity: 'zdr',
  kdp: 'kdp', specific_differential_phase: 'kdp',
  phi: 'phi', differential_phase: 'phi', phasediff: 'phi',
  sw: 'sw', spectrum_width: 'sw', hhc: 'hhc', qpe: 'qpe',
  nrot: 'nrot', norm_vel: 'nrot', normalized_rotation: 'nrot', az: 'azshear', azshear: 'azshear', az_shear: 'azshear', azimuthal_shear: 'azshear', mesh: 'mesh',
  trk: 'rotation_tracks', rotation_tracks: 'rotation_tracks', rotation_track: 'rotation_tracks',
  et: 'tops', echo_tops: 'tops', enhanced_echo_tops: 'tops',
  qpe_1h: 'qpe', qpe_3h: 'qpe_3h', storm_total: 'storm_total_qpe', storm_total_qpe: 'storm_total_qpe',
  vil: 'vil', vild: 'vil_density', vil_density: 'vil_density',
  hail: 'hail_detection', hail_detection: 'hail_detection',
  xsec: 'cross_section', cross_section: 'cross_section',
  gate: 'gate_to_gate_shear', gate_to_gate_shear: 'gate_to_gate_shear', gate_filter: 'gate_filter',
  rate: 'precip_rate', precip_rate: 'precip_rate',
  rms: 'rain_mix_snow', rain_mix_snow: 'rain_mix_snow',
  anlz: 'storm_analysis', storm_analysis: 'storm_analysis',
  vol: 'volume_scan', volume_scan: 'volume_scan',
  sr_ref: 'super_res_ref', sref: 'super_res_ref', super_res_ref: 'super_res_ref',
  sr_vel: 'super_res_vel', svel: 'super_res_vel', super_res_vel: 'super_res_vel',
};

export function canonicalRadarProductId(id: string): string {
  const key = id.trim().toLowerCase();
  return RADAR_PRODUCT_ALIASES[key] ?? key;
}

export function getRadarCapability(id: string): RadarProductCapability | undefined {
  const canonicalId = canonicalRadarProductId(id);
  return RADAR_CAPABILITY_MATRIX.find((p) => p.id === canonicalId);
}

export function isRadarProductAvailable(id: string): boolean {
  const cap = getRadarCapability(id);
  return cap?.availability === 'WORKING' || cap?.availability === 'PARTIAL';
}

export function radarAvailabilityReason(id: string): string {
  const cap = getRadarCapability(id);
  if (!cap) return 'DATA UNAVAILABLE - Unknown radar product.';
  if (cap.availability === 'UNAVAILABLE' || cap.availability === 'RESTRICTED') {
    return cap.unavailableReason || 'DATA UNAVAILABLE - No verified source.';
  }
  if (cap.playbackSupport === 'LIVE_ONLY') return 'LIVE ONLY - Archive playback not verified.';
  return '';
}

export function radarProductUiState(id: string): { enabled: boolean; warning?: string; reason?: string } {
  const cap = getRadarCapability(id);
  if (!cap) return { enabled: false, reason: 'DATA UNAVAILABLE - Unknown radar product.' };
  if (cap.availability === 'UNAVAILABLE' || cap.availability === 'RESTRICTED') {
    return { enabled: false, reason: cap.unavailableReason || 'DATA UNAVAILABLE' };
  }
  if (cap.availability === 'PARTIAL') {
    return { enabled: true, warning: cap.dataHonesty.reason || 'PARTIAL - Limited verification or archive support.' };
  }
  return { enabled: true };
}
