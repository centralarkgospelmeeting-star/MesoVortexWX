/**
 * Phase 35 — True radar geometry for 3D volumetric rendering.
 *
 * All geometry uses the 4/3 effective earth-radius approximation, which is the
 * standard model for radar beam propagation. Heights are geometric estimates
 * above radar level — never terrain-corrected AGL.
 */

export const EARTH_KM = 6371.0088;
export const EFFECTIVE_EARTH_KM = EARTH_KM * 4 / 3;
export const FT_PER_KM = 3280.839895;

/**
 * Beam height above radar level for a slant range and elevation angle,
 * using the 4/3 effective earth radius model.
 *
 * This is a geometric estimate. It does not account for terrain, so it must
 * never be labeled as terrain-corrected AGL.
 */
export function beamHeightKm(slantRangeKm: number, elevationDegrees: number): number {
  const elevation = (elevationDegrees * Math.PI) / 180;
  return (
    Math.sqrt(
      EFFECTIVE_EARTH_KM ** 2 +
        slantRangeKm ** 2 +
        2 * EFFECTIVE_EARTH_KM * slantRangeKm * Math.sin(elevation),
    ) - EFFECTIVE_EARTH_KM
  );
}

/**
 * Approximate altitude MSL for a gate: beam height above radar + radar site
 * elevation. Still geometric, not terrain-corrected.
 */
export function altitudeMslFt(slantRangeKm: number, elevationDegrees: number, radarElevationFt: number): number {
  return radarElevationFt + beamHeightKm(slantRangeKm, elevationDegrees) * FT_PER_KM;
}

/**
 * Convert slant range + elevation + azimuth to 3D Cartesian position (km),
 * relative to the radar at origin. X = east, Y = up (above radar), Z = north.
 */
export function gatePositionKm(slantRangeKm: number, elevationDegrees: number, azimuthDegrees: number): {
  x: number;
  y: number;
  z: number;
} {
  const elev = (elevationDegrees * Math.PI) / 180;
  const az = (azimuthDegrees * Math.PI) / 180;
  const y = beamHeightKm(slantRangeKm, elevationDegrees);
  const horizontal = slantRangeKm * Math.cos(elev);
  return { x: horizontal * Math.sin(az), y, z: horizontal * Math.cos(az) };
}
