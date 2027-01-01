/**
 * Authoritative composite radar sources.
 *
 * Only sources that have been verified end-to-end in MesoVortexWX are marked
 * VERIFIED. International/regional composites that are not verified (or require
 * paid/restricted APIs) are listed as UNAVAILABLE so the UI can show them
 * honestly as DATA UNAVAILABLE rather than fabricating a feed.
 */
export type CompositeSourceStatus = 'VERIFIED' | 'UNAVAILABLE';

export interface CompositeSource {
  id: string;
  label: string;
  scope: 'national' | 'regional' | 'international';
  status: CompositeSourceStatus;
  provider: string;
  url: string | null;
  provenance: string;
  refreshMinutes: number | null;
  latencyMinutes: number | null;
  notes: string;
}

export const COMPOSITE_SOURCES: readonly CompositeSource[] = [
  {
    id: 'iem_n0q',
    label: 'IEM National N0Q Composite',
    scope: 'national',
    status: 'VERIFIED',
    provider: 'Iowa Environmental Mesonet (IEM)',
    url: 'https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/nexrad-n0q-900913/{z}/{x}/{y}.png',
    provenance: 'IEM national NEXRAD N0Q mosaic (NOAA NWS NEXRAD)',
    refreshMinutes: 5,
    latencyMinutes: 5,
    notes: 'Verified national mosaic. No per-site tilt semantics. Archive playback not verified.',
  },
  {
    id: 'iem_n0r',
    label: 'IEM National N0R Composite',
    scope: 'national',
    status: 'VERIFIED',
    provider: 'Iowa Environmental Mesonet (IEM)',
    url: 'https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/nexrad-n0r-900913/{z}/{x}/{y}.png',
    provenance: 'IEM national NEXRAD N0R mosaic (NOAA NWS NEXRAD)',
    refreshMinutes: 5,
    latencyMinutes: 5,
    notes: 'Verified national base-reflectivity mosaic. No per-site tilt semantics.',
  },
  {
    id: 'iem_n0q_recent',
    label: 'IEM National N0Q Composite (5-minute)',
    scope: 'national',
    status: 'VERIFIED',
    provider: 'Iowa Environmental Mesonet (IEM)',
    url: 'https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/nexrad-n0q-m05m/{z}/{x}/{y}.png',
    provenance: 'IEM national NEXRAD N0Q mosaic, 5-minute-offset layer (NOAA NWS NEXRAD)',
    refreshMinutes: 5,
    latencyMinutes: 5,
    notes: 'Verified live: tile.py 1.0.0/nexrad-n0q-m05m/4/3/6.png returned a real 256x256 PNG with 129 distinct reported reflectivity colours. Archive playback not verified.',
  },
  {
    id: 'mrms_cref',
    label: 'MRMS Composite Reflectivity (Merged CREF)',
    scope: 'national',
    status: 'UNAVAILABLE',
    provider: 'NOAA MRMS',
    url: null,
    provenance: 'DATA UNAVAILABLE - no verified MRMS MergedReflectivityComposite tile endpoint in MesoVortexWX.',
    refreshMinutes: null,
    latencyMinutes: null,
    notes: 'DATA UNAVAILABLE. Probes 2026-11-25: IEM tile.py mrms/mrms-t layers are listed but every sampled tile returns HTTP 404; NOAA MRMS S3 (noaa-mrms-pds) publishes GRIB2, not a ready XYZ tile; mrms.nssl.noaa.gov geoserver returns HTTP 410. The verified /api/radar/mrms-tile products are hazard fields (azshear, mesh, tops), not reflectivity.',
  },
  {
    id: 'regional_composite',
    label: 'Regional Composite',
    scope: 'regional',
    status: 'UNAVAILABLE',
    provider: 'Not verified',
    url: null,
    provenance: 'DATA UNAVAILABLE - No verified regional composite tile source.',
    refreshMinutes: null,
    latencyMinutes: null,
    notes: 'DATA UNAVAILABLE. Would require a verified regional NWS/IEM composite endpoint.',
  },
  {
    id: 'canada_composite',
    label: 'Canada Composite (ECCC Radar)',
    scope: 'international',
    status: 'VERIFIED',
    provider: 'Environment and Climate Change Canada (GeoMet WMS)',
    url: 'https://geo.weather.gc.ca/geomet?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=RADAR_1KM_RRAI&STYLES=Radar-Rain_14colors&CRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256&FORMAT=image/png&TRANSPARENT=true',
    provenance: 'ECCC/MSC GeoMet WMS RADAR_1KM_RRAI 1 km national radar composite',
    refreshMinutes: 6,
    latencyMinutes: null,
    notes: 'Verified live 2026-12-31: WMS GetCapabilities exposes a TIME dimension (ISO8601, PT6M steps, default=latest; observed lag ~5 min vs wall clock — latency not published by the source, kept null). GetMap with EPSG:3857 BBOX returns real 256x256 PNGs. Animation via TIME is possible but not wired into the composite selector (static latest frame). No Canadian warnings/forecast zones claimed.',
  },
  {
    id: 'rainviewer_world',
    label: 'RainViewer Worldwide Composite (latest observed)',
    scope: 'international',
    status: 'VERIFIED',
    provider: 'RainViewer',
    url: '/api/radar/rainviewer/{z}/{x}/{y}.png',
    provenance: 'RainViewer free Weather Maps API — worldwide composite from public radar networks (provider-merged; semantics not per-radar)',
    refreshMinutes: 10,
    latencyMinutes: 10,
    notes: 'Verified live 2026-12-31: weather-maps.json past frames + tilecache PNG bytes (200, real PNG). Server proxy resolves the latest PAST frame (nowcast discontinued on free tier — never labeled forecast). Free-tier terms apply; attribution required. Animation: frame list at /api/radar/tiles.',
  },
  {
    id: 'europe_composite',
    label: 'Europe-wide Radar Composite',
    scope: 'international',
    status: 'UNAVAILABLE',
    provider: 'Not verified',
    url: null,
    provenance: 'DATA UNAVAILABLE - no verified open Europe-wide radar composite feed integrated.',
    refreshMinutes: null,
    latencyMinutes: null,
    notes: 'DATA UNAVAILABLE. Probes 2026-12-31: OPERA/EUMETNET (api.meteogate.eu) is anonymously reachable but its EDR area query returns CoverageJSON PointSeries, not a renderable grid — imagery integration blocked on a verified grid/COG output (site discovery IS integrated via /api/radar/opera/sites). DWD composites are per-elevation HDF5 tarballs (opendata.dwd.de/weather/radar/composite/rv) — rendering blocked on RADOLAN georeference verification (metadata via /api/radar/dwd/status). EUMETSAT view WMS is satellite imagery (SEVIRI), not radar, and must not be labelled a radar composite.',
  },
  {
    id: 'international_composite',
    label: 'International Composite',
    scope: 'international',
    status: 'UNAVAILABLE',
    provider: 'Not verified',
    url: null,
    provenance: 'DATA UNAVAILABLE - No verified international composite feed integrated.',
    refreshMinutes: null,
    latencyMinutes: null,
    notes: 'DATA UNAVAILABLE. No verified global composite source.',
  },
];

export function getCompositeSource(id: string): CompositeSource | undefined {
  return COMPOSITE_SOURCES.find((s) => s.id === id);
}