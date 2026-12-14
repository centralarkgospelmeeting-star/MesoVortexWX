/**
 * Phase 18E XSEC payload contract.
 *
 * `values` carries the sampled Level II moment in its native unit; `product`,
 * `productLabel` and `unit` say which one. `reflectivityDbz` is retained as a
 * documented alias so existing callers keep working.
 */

export type LiveCrossSectionSweep = {
  elevationDegrees: number;
  /** Sampled values in the payload's native unit; null where no gate exists. */
  values: Array<number | null>;
  /** Alias of `values` for reflectivity callers. */
  reflectivityDbz: Array<number | null>;
  beamHeightFtAboveRadar: Array<number | null>;
  /** Ground distance from the radar to each sampled column, in km. */
  rangeKm: Array<number | null>;
};

export type LiveCrossSectionProduct = 'ref' | 'vel' | 'cc' | 'zdr' | 'kdp' | 'phi' | 'sw';

export type LiveCrossSectionResult = {
  site: string;
  siteName: string;
  scanTime: string;
  source: string;
  liveOnly: true;
  /** Phase 18E: the product that was actually sampled. */
  product: LiveCrossSectionProduct;
  productLabel: string;
  /** Native unit of `values`, e.g. dBZ, m/s, degrees, unitless. */
  unit: string;
  /** The operator's selected tilt, echoed back for marking the sweep. */
  selectedTilt: number | null;
  /** Index into `sweeps` of the cut nearest the selected tilt. */
  nearestSweepIndex: number | null;
  transectSampling: 'GREAT_CIRCLE_EQUAL_DISTANCE';
  heightReference: 'ABOVE_RADAR_LEVEL';
  beamModel: '4/3_EARTH_EFFECTIVE_RADIUS';
  /** Radar site elevation in feet, for reading heights above radar level. */
  radarElevationFt: number;
  bearingDegrees: number;
  lengthKm: number;
  columns: number;
  /** Number of elevation sweeps that actually carried this product. */
  sweepsSampled: number;
  note: string;
  sweeps: LiveCrossSectionSweep[];
};

export type CrossSectionRequest = {
  site: string;
  product?: LiveCrossSectionProduct;
  tilt?: string;
  start: { lon: number; lat: number };
  end: { lon: number; lat: number };
  columns?: number;
};