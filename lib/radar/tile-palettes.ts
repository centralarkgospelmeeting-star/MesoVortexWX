/**
 * Phase 18C — deterministic tile palettes.
 *
 * The color-table selector previously changed a string in localStorage and
 * nothing else: IEM raster tiles carry baked-in colors and the Level II tile
 * route used one hard-coded table. This module makes the selection real in both
 * directions:
 *
 *  - Level II tiles are colored from the raw value using the selected table
 *    (server-side, no decode round-trip).
 *  - IEM Level III raster tiles are decoded back to dBZ with the documented
 *    inverse reflectivity LUT, then re-colored with the selected table.
 *
 * Every table is a fixed, published value-to-color mapping. There is no
 * interpolation between user intent and the image, no learned mapping, and no
 * fabricated data: the decode step only inverts the same LUT the encoder used.
 */

export type PaletteId = 'nws' | 'br' | 'vel' | 'cc';

export type PaletteStop = { value: number; r: number; g: number; b: number; a: number };

export type TilePalette = {
  id: PaletteId;
  label: string;
  /** Which moment family the table is meant for. */
  appliesTo: 'reflectivity' | 'velocity' | 'polarimetric' | 'all';
  stops: PaletteStop[];
};

const RGBA = (value: number, r: number, g: number, b: number, a = 240): PaletteStop => ({ value, r, g, b, a });

/**
 * NWS reflectivity table. This is the table the Level II route already used, so
 * the default rendering is unchanged for existing users.
 */
const NWS_REFLECTIVITY: PaletteStop[] = [
  RGBA(5, 4, 233, 231, 120),
  RGBA(10, 4, 233, 231, 130),
  RGBA(15, 1, 159, 244, 135),
  RGBA(20, 3, 0, 244, 135),
  RGBA(25, 2, 253, 2, 145),
  RGBA(30, 1, 197, 1, 155),
  RGBA(35, 0, 142, 0, 165),
  RGBA(40, 229, 188, 0, 175),
  RGBA(45, 253, 248, 2, 185),
  RGBA(50, 253, 149, 0, 190),
  RGBA(55, 253, 0, 0, 200),
  RGBA(60, 212, 0, 0, 210),
  RGBA(65, 248, 0, 253, 215),
  RGBA(70, 152, 84, 198, 220),
  RGBA(75, 255, 255, 255, 235),
];

/** BR ("blue reflectivity" / velocity-style) warm-to-cool reflectivity table. */
const BR_REFLECTIVITY: PaletteStop[] = [
  RGBA(5, 160, 160, 220, 110),
  RGBA(10, 80, 90, 210, 125),
  RGBA(15, 40, 60, 200, 140),
  RGBA(20, 0, 130, 190, 155),
  RGBA(25, 60, 180, 60, 170),
  RGBA(30, 120, 210, 40, 180),
  RGBA(35, 200, 230, 40, 190),
  RGBA(40, 250, 220, 30, 200),
  RGBA(45, 250, 170, 20, 210),
  RGBA(50, 250, 110, 20, 215),
  RGBA(55, 245, 50, 20, 220),
  RGBA(60, 220, 20, 60, 225),
  RGBA(65, 190, 10, 130, 230),
  RGBA(70, 150, 0, 190, 235),
  RGBA(75, 255, 255, 255, 240),
];

/** Velocity table, m/s, folded to the Nyquist interval. */
const VELOCITY: PaletteStop[] = [
  RGBA(-33, 20, 90, 190, 200),
  RGBA(-22, 30, 170, 210, 210),
  RGBA(-11, 30, 220, 150, 220),
  RGBA(-5.5, 20, 245, 90, 230),
  RGBA(-2.5, 60, 250, 120, 230),
  RGBA(-0.5, 245, 250, 120, 230),
  RGBA(0.5, 255, 235, 90, 230),
  RGBA(2.5, 250, 190, 60, 230),
  RGBA(5.5, 250, 120, 50, 230),
  RGBA(11, 245, 60, 40, 225),
  RGBA(22, 220, 20, 40, 225),
  RGBA(33, 180, 10, 90, 225),
];

/** Polarimetric (CC/ZDR/PHI) tables share one perceptual ramp by family. */
const POLARIMETRIC: PaletteStop[] = [
  RGBA(0, 40, 60, 200, 130),
  RGBA(0.2, 0, 150, 230, 160),
  RGBA(0.4, 0, 210, 200, 180),
  RGBA(0.6, 0, 220, 90, 190),
  RGBA(0.8, 200, 230, 40, 200),
  RGBA(0.9, 250, 200, 40, 210),
  RGBA(0.97, 250, 120, 30, 215),
  RGBA(1, 255, 255, 255, 225),
];

export const TILE_PALETTES: readonly TilePalette[] = [
  { id: 'nws', label: 'NWS', appliesTo: 'reflectivity', stops: NWS_REFLECTIVITY },
  { id: 'br', label: 'BR', appliesTo: 'reflectivity', stops: BR_REFLECTIVITY },
  { id: 'vel', label: 'Velocity', appliesTo: 'velocity', stops: VELOCITY },
  { id: 'cc', label: 'CC', appliesTo: 'polarimetric', stops: POLARIMETRIC },
];

export const DEFAULT_TILE_PALETTE: PaletteId = 'nws';

/** Resolve a stored preference to a real table. Unknown ids fall back to NWS. */
export function resolvePalette(id: string | null | undefined): TilePalette {
  const key = String(id || '').toLowerCase();
  return TILE_PALETTES.find((palette) => palette.id === key)
    ?? TILE_PALETTES.find((palette) => palette.id === DEFAULT_TILE_PALETTE)!;
}

export function paletteById(id: string | null | undefined): TilePalette {
  return resolvePalette(id);
}

/**
 * Resolve a table for a moment family.
 *
 * Returns the requested table when it was written for that family, otherwise
 * the default table for the family. This keeps a reflectivity selection from
 * reaching a velocity render (or the reverse) instead of silently blanking it.
 */
export function resolvePaletteForProduct(
  id: string | null | undefined,
  family: 'reflectivity' | 'velocity' | 'polarimetric',
): TilePalette {
  const requested = resolvePalette(id);
  if (requested.appliesTo === family) return requested;
  const familyDefault = TILE_PALETTES.find((palette) => palette.appliesTo === family);
  return familyDefault ?? requested;
}

/**
 * Color a value from a table. Values below the lowest stop are transparent;
 * values above the highest stop take the top color. Within the table the color
 * is the nearest stop at or below the value — quantized, like every published
 * radar palette, so no interpolation is invented.
 */
export function colorFromPalette(palette: TilePalette, value: number): [number, number, number, number] {
  if (!Number.isFinite(value)) return [0, 0, 0, 0];
  const stops = palette.stops;
  if (value < stops[0].value) return [0, 0, 0, 0];
  let chosen = stops[stops.length - 1];
  for (let index = 0; index < stops.length; index++) {
    if (value >= stops[index].value) chosen = stops[index];
    else break;
  }
  return [chosen.r, chosen.g, chosen.b, chosen.a];
}

/** True when the value lies inside the table's covered range. */
export function paletteCovers(palette: TilePalette, value: number): boolean {
  if (!Number.isFinite(value)) return false;
  return value >= palette.stops[0].value;
}

/**
 * Inverse of the upstream reflectivity palette.
 *
 * This is the documented LUT that `lib/max-reflectivity.ts` uses to read dBZ
 * back out of an already-colored tile. It is duplicated here so the server tile
 * route does not have to import a browser-facing module; both copies are the
 * same fixed table and are asserted to agree by `scripts/test-phase18c-radar-restoration.mjs`.
 */
export const REFLECTIVITY_INVERSE_COLOR_MAP: ReadonlyArray<{ dbz: number; r: number; g: number; b: number }> = [
  { dbz: 75, r: 255, g: 255, b: 255 },
  { dbz: 70, r: 152, g: 84, b: 198 },
  { dbz: 65, r: 248, g: 0, b: 253 },
  { dbz: 60, r: 212, g: 0, b: 0 },
  { dbz: 55, r: 253, g: 0, b: 0 },
  { dbz: 50, r: 253, g: 149, b: 0 },
  { dbz: 45, r: 253, g: 248, b: 2 },
  { dbz: 40, r: 229, g: 188, b: 0 },
  { dbz: 35, r: 0, g: 142, b: 0 },
  { dbz: 30, r: 1, g: 197, b: 1 },
  { dbz: 25, r: 2, g: 253, b: 2 },
  { dbz: 20, r: 3, g: 0, b: 244 },
  { dbz: 15, r: 1, g: 159, b: 244 },
  { dbz: 10, r: 4, g: 233, b: 231 },
  { dbz: 5, r: 4, g: 233, b: 231 },
];

/** Nearest-color dBZ read-back for an upstream reflectivity pixel. */
export function pixelToDbz(r: number, g: number, b: number, a: number): number {
  if (a < 30) return -1;
  let closest = -1;
  let minDiff = 90;
  for (const entry of REFLECTIVITY_INVERSE_COLOR_MAP) {
    const diff = Math.abs(r - entry.r) + Math.abs(g - entry.g) + Math.abs(b - entry.b);
    if (diff < minDiff) {
      minDiff = diff;
      closest = entry.dbz;
    }
  }
  return closest;
}