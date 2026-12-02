import { SATELLITE_CAPABILITY_MATRIX, type SatelliteCapability } from './satellite/capability-matrix';
import { getSatelliteCapability } from './satellite/capability-matrix';

export type GlobalCapabilityStatus = 'WORKING' | 'PARTIAL' | 'UNAVAILABLE' | 'NOT_IMPLEMENTED';
export type GlobalCapability = {
  region: string;
  domain: 'satellite' | 'radar' | 'alerts' | 'tropical' | 'model';
  feature: string;
  status: GlobalCapabilityStatus;
  source: string;
  note?: string;
};

const sat = (id: string): SatelliteCapability | undefined => getSatelliteCapability(id);

/** Release Track E: Global satellite + Canada + international alert matrix. No fabricated coverage. */
export const GLOBAL_CAPABILITY_MATRIX: readonly GlobalCapability[] = [
  // Global satellite audit
  { region: 'GOES East', domain: 'satellite', feature: 'GOES-East', status: sat('goes_east')?.availability === 'WORKING' ? 'WORKING' : 'PARTIAL', source: 'IEM GOES-East TMS', note: 'Real tiles; not all products/sectors verified.' },
  { region: 'GOES West', domain: 'satellite', feature: 'GOES-West', status: sat('goes_west')?.availability === 'WORKING' ? 'WORKING' : 'PARTIAL', source: 'IEM GOES-West TMS' },
  { region: 'Himawari', domain: 'satellite', feature: 'Visible', status: 'PARTIAL', source: 'IEM legacy Himawari ch02', note: 'Only visible/ch02 verified.' },
  { region: 'Himawari', domain: 'satellite', feature: 'Infrared', status: 'UNAVAILABLE', source: 'IEM', note: 'Not verified; no fabrication.' },
  { region: 'Himawari', domain: 'satellite', feature: 'Water vapor', status: 'UNAVAILABLE', source: 'IEM', note: 'Not verified.' },
  { region: 'Himawari', domain: 'satellite', feature: 'GeoColor', status: 'UNAVAILABLE', source: 'none verified', note: 'No verified real public XYZ GeoColor tile.' },
  { region: 'Meteosat', domain: 'satellite', feature: 'Visible', status: 'PARTIAL', source: 'EUMETSAT WMS msg_fes:vis006', note: 'MSG SEVIRI verified.' },
  { region: 'Meteosat', domain: 'satellite', feature: 'Infrared', status: 'PARTIAL', source: 'EUMETSAT WMS msg_fes:ir108' },
  { region: 'Meteosat', domain: 'satellite', feature: 'Water vapor', status: 'PARTIAL', source: 'EUMETSAT WMS msg_fes:wv062', note: 'WV6.2 only; not full wv mid/lower.' },
  { region: 'Meteosat', domain: 'satellite', feature: 'GeoColor', status: 'UNAVAILABLE', source: 'none verified' },
  // Tropical operations
  { region: 'North Atlantic', domain: 'tropical', feature: 'Tropical cyclones', status: 'PARTIAL', source: 'NOAA/NWS NHC', note: 'NHC real; no synthetic.' },
  { region: 'East Pacific', domain: 'tropical', feature: 'Hurricanes', status: 'PARTIAL', source: 'NHC' },
  { region: 'Central Pacific', domain: 'tropical', feature: 'Hurricanes', status: 'PARTIAL', source: 'CPHC' },
  { region: 'West Pacific', domain: 'tropical', feature: 'Typhoons', status: 'PARTIAL', source: 'JTWC RSS', note: 'JTWC products; no synthetic track.' },
  { region: 'Indian Ocean', domain: 'tropical', feature: 'Cyclones', status: 'PARTIAL', source: 'JTWC RSS' },
  { region: 'Southern Hemisphere', domain: 'tropical', feature: 'Cyclones', status: 'PARTIAL', source: 'JTWC RSS' },
  // Canada audit
  { region: 'Canada', domain: 'radar', feature: 'Environment Canada radar', status: 'PARTIAL', source: 'ECCC/MSC GeoMet RADAR_1KM_RRAI', note: 'Verified national composite; not Canadian site-radar products.' },
  { region: 'Canada', domain: 'alerts', feature: 'Canadian warnings', status: 'NOT_IMPLEMENTED', source: 'ECCC', note: 'Canadian warnings not implemented.' },
  { region: 'Canada', domain: 'radar', feature: 'Canadian products', status: 'PARTIAL', source: 'ECCC/MSC', note: 'GDPS-GEML verified fields; RDPS/HRDPS NEEDS_SOURCE; Canadian warnings not implemented.' },
  // International alerts
  { region: 'United States', domain: 'alerts', feature: 'NWS active alerts', status: 'WORKING', source: '/api/alerts NWS' },
  { region: 'Canada', domain: 'alerts', feature: 'ECCC warnings', status: 'NOT_IMPLEMENTED', source: 'ECCC' },
  { region: 'International', domain: 'alerts', feature: 'Non-US alerts', status: 'NOT_IMPLEMENTED', source: 'varies', note: 'Only NWS + JTWC tropical; no synthetic international alerts.' },
  { region: 'West Pacific', domain: 'alerts', feature: 'JTWC tropical warnings', status: 'PARTIAL', source: 'JTWC RSS' },
  // Global workflow preserved
  { region: 'Global', domain: 'radar', feature: 'Radar workflow', status: 'PARTIAL', source: 'app', note: 'Region-dependent verified sources.' },
  { region: 'Global', domain: 'satellite', feature: 'Satellite workflow', status: 'PARTIAL', source: 'app' },
  { region: 'Global', domain: 'alerts', feature: 'Alert workflow', status: 'PARTIAL', source: 'app' },
];

export function satelliteCapabilityMatrix() { return SATELLITE_CAPABILITY_MATRIX; }
