export type RadarSourceStatus = 'verified' | 'planned' | 'unavailable';

export interface InternationalRadarSource {
  country: string;
  agency: string;
  source: string;
  format: string;
  status: RadarSourceStatus;
  notes: string;
}

// DATA HONESTY: only mark verified when a real endpoint has been tested and permitted.
export const INTERNATIONAL_RADAR_SOURCES: InternationalRadarSource[] = [
  { country: 'United States', agency: 'NOAA/NWS', source: 'IEM NEXRAD/TDWR/MRMS tiles', format: 'XYZ raster', status: 'verified', notes: 'Currently integrated.' },
  { country: 'Canada', agency: 'ECCC/MSC GeoMet', source: 'https://geo.weather.gc.ca/geomet', format: 'WMS/GetCapabilities verified', status: 'verified', notes: 'Real WMS endpoint verified (RADAR_1KM_RRAI). Integrated as the VERIFIED Canada Composite WMS raster source in the Composite selector.' },
  { country: 'United Kingdom', agency: 'Met Office', source: 'DataHub/official feed', format: 'TBD', status: 'planned', notes: 'License/terms verification required.' },
  { country: 'Australia', agency: 'BOM', source: 'BOM Radar', format: 'TBD', status: 'planned', notes: 'Official source/terms verification required.' },
  { country: 'Japan', agency: 'JMA', source: 'JMA radar', format: 'TBD', status: 'planned', notes: 'Official source/terms verification required.' },
  { country: 'Germany', agency: 'DWD', source: 'DWD Open Data (opendata.dwd.de/weather/radar)', format: 'HDF5 (per-elevation bundles)', status: 'planned', notes: 'Verified reachable 2026-12-31: composite/rv tarballs (~5.7 MB, 5-min) + RADOLAN rw HDF5. Availability metadata live via /api/radar/dwd/status. Imagery blocked on RADOLAN georeference verification — not rendered until correct. CC BY 4.0.' },
  { country: 'Europe', agency: 'OPERA / EUMETNET', source: 'MeteoGate OpenRadarData API (api.meteogate.eu)', format: 'OGC EDR CoverageJSON; ODIM HDF5 items', status: 'planned', notes: 'Anonymous access verified 2026-12-31: /collections/observations/locations returns all OPERA sites (integrated via /api/radar/opera/sites). EDR area returns PointSeries CoverageJSON, not a renderable composite grid — imagery pending a verified grid/COG output. License CC BY 4.0 per collection metadata.' },
  { country: 'Brazil', agency: 'REDEMET (DECEA)', source: 'REDEMET API (ajuda.decea.mil.br)', format: 'API (key required)', status: 'unavailable', notes: 'Free API key exists but requires owner registration; docs page is Cloudflare-challenged from this network (403) so endpoints could not be verified. No credentials hardcoded. Unblocks when the owner obtains a free REDEMET key and docs access is confirmed.' },
  { country: 'France', agency: 'Météo-France', source: 'Official feed', format: 'TBD', status: 'planned', notes: 'License/terms verification required.' },
  { country: 'Netherlands', agency: 'KNMI', source: 'KNMI Open Data', format: 'HDF5/WMS', status: 'planned', notes: 'Official source/terms verification required.' },
  { country: 'Finland', agency: 'FMI', source: 'FMI Open Data', format: 'WMS', status: 'planned', notes: 'Official source/terms verification required.' },
  { country: 'Norway', agency: 'MET Norway', source: 'api.met.no/thredds', format: 'TBD', status: 'planned', notes: 'Official source/terms verification required.' },
  { country: 'Spain', agency: 'AEMET', source: 'AEMET OpenData', format: 'TBD', status: 'planned', notes: 'License/terms verification required.' },
  { country: 'United States (research)', agency: 'Univ. of Oklahoma ARRC', source: 'RaXPol viewer (arrc.ou.edu/raxpol)', format: 'Web viewer moments (Z/V/W/ZDR/PhiDP/RhoHV)', status: 'planned', notes: 'Official viewer verified live 2026-12-31; no documented third-party API on the page. Link-only per spec — no undocumented endpoint scraping.' },
  { country: 'United States (research)', agency: 'Univ. of Oklahoma ARRC', source: 'PX-1000 viewer (arrc.ou.edu/px1000)', format: 'Web viewer moments (incl. beta products)', status: 'planned', notes: 'Official viewer verified live 2026-12-31; no documented third-party API on the page. Link-only per spec.' },
  { country: 'Mexico', agency: 'SMN/CONAGUA', source: 'Official feed', format: 'TBD', status: 'planned', notes: 'Official source/terms verification required.' },
  { country: 'South Korea', agency: 'KMA', source: 'Official feed', format: 'TBD', status: 'planned', notes: 'Official source/terms verification required.' },
  { country: 'Taiwan', agency: 'CWA', source: 'Official feed', format: 'TBD', status: 'planned', notes: 'Official source/terms verification required.' },
  { country: 'India', agency: 'IMD', source: 'Official feed', format: 'TBD', status: 'planned', notes: 'Official source/terms verification required.' },
  { country: 'South Africa', agency: 'SAWS', source: 'Official feed', format: 'TBD', status: 'planned', notes: 'Official source/terms verification required.' },
  { country: 'New Zealand', agency: 'MetService', source: 'Official feed', format: 'TBD', status: 'planned', notes: 'License/terms verification required.' },
  { country: 'Argentina', agency: 'SMN', source: 'Official feed', format: 'TBD', status: 'planned', notes: 'Official source/terms verification required.' },
  { country: 'Colombia', agency: 'IDEAM', source: 'Official feed', format: 'TBD', status: 'planned', notes: 'Official source/terms verification required.' },
  { country: 'Philippines', agency: 'PAGASA', source: 'Official feed', format: 'TBD', status: 'planned', notes: 'Official source/terms verification required.' },
  { country: 'Singapore', agency: 'MSS/NEA', source: 'Official feed', format: 'TBD', status: 'planned', notes: 'Official source/terms verification required.' },
  { country: 'Poland', agency: 'IMGW-PIB', source: 'Official feed', format: 'TBD', status: 'planned', notes: 'Official source/terms verification required.' },
  { country: 'Italy', agency: 'DPC/Arpae', source: 'Official feed', format: 'TBD', status: 'planned', notes: 'Official source/terms verification required.' },
];
