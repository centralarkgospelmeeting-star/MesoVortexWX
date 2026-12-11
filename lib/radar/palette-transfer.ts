/**
 * Phase 24B — palette transfer.
 *
 * The color-table selector is applied server-side, so an imported palette has
 * to travel to `/api/radar/level2-tile` with the tile request. This module owns
 * that transfer in one place, with strict validation at both ends:
 *
 *  - `encodePaletteStops` writes `family|value,r,g,b,a|value,r,g,b,a|…`
 *  - `decodePaletteStops` only accepts that exact shape, bounded in count,
 *    integer colours and alpha, and finite values.
 *
 * A malformed or oversized palette is rejected rather than silently drawn, so
 * an imported table can never fabricate colours or crash the renderer.
 */

export type PaletteFamily = 'reflectivity' | 'velocity' | 'polarimetric';

export type TransferredStop = { value: number; r: number; g: number; b: number; a: number };

/** Guard against a palette that tries to be a payload. */
export const MAX_TRANSFERRED_STOPS = 64;

const FAMILIES: PaletteFamily[] = ['reflectivity', 'velocity', 'polarimetric'];

export function encodePaletteStops(family: PaletteFamily, stops: TransferredStop[]): string {
  const usable = stops.slice(0, MAX_TRANSFERRED_STOPS);
  const body = usable
    .map((stop) => [stop.value, stop.r, stop.g, stop.b, stop.a ?? 240].map((n) => Math.round(n)).join(','))
    .join('|');
  return `${family}|${body}`;
}

export function decodePaletteStops(raw: string | null | undefined): { family: PaletteFamily; stops: TransferredStop[] } | null {
  const text = String(raw || '');
  if (!text) return null;
  const separator = text.indexOf('|');
  if (separator <= 0) return null;
  const family = text.slice(0, separator);
  if (!FAMILIES.includes(family as PaletteFamily)) return null;
  const stops: TransferredStop[] = [];
  for (const part of text.slice(separator + 1).split('|')) {
    if (!part) continue;
    const fields = part.split(',');
    if (fields.length !== 5) return null;
    const [value, r, g, b, a] = fields.map((field) => Number(field));
    if (![value, r, g, b, a].every((n) => Number.isFinite(n))) return null;
    if ([r, g, b, a].some((n) => n < 0 || n > 255)) return null;
    if (Math.abs(r - Math.round(r)) > 0 || Math.abs(g - Math.round(g)) > 0 || Math.abs(b - Math.round(b)) > 0 || Math.abs(a - Math.round(a)) > 0) return null;
    if (stops.length >= MAX_TRANSFERRED_STOPS) return null;
    stops.push({ value, r, g, b, a });
  }
  if (!stops.length) return null;
  return { family: family as PaletteFamily, stops };
}

/** Query suffix for a custom palette, or an empty string for a built-in id. */
export function paletteQueryFor(id: string, stops: TransferredStop[] | null, family: PaletteFamily): string {
  if (!stops) return '';
  const encoded = encodePaletteStops(family, stops);
  return `&palette=${encodeURIComponent(id)}&paletteStops=${encodeURIComponent(encoded)}`;
}