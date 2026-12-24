/**
 * Phase 22 — the UI product key → Level II moment mapping.
 *
 * `/api/nexrad/frames` translates the operator-facing product key (for example
 * `super_res_ref`) into the Level II moment that `/api/radar/level2-tile`
 * renders (`sr_ref`). The failure banner needs the same mapping: probing
 * availability with the UI key produced the nonsense
 * `Unsupported Level II moment "super_res_ref"` during an upstream outage
 * instead of naming the real cause. Kept dependency-free so the client map and
 * the server routes share one source of truth.
 */
export const LEVEL2_PRODUCT_MOMENTS = {
  super_res_ref: 'sr_ref',
  super_res_vel: 'sr_vel',
  cc: 'cc',
  min_cc: 'min_cc',
  zdr: 'zdr',
  kdp: 'kdp',
  sw: 'sw',
  phi: 'phi',
  gate_to_gate_shear: 'gate',
} as const;

export type Level2ProductKey = keyof typeof LEVEL2_PRODUCT_MOMENTS;

/** Returns the Level II moment for a UI product key, or null if not Level II. */
export function level2MomentForProduct(product: string | null | undefined): string | null {
  if (!product) return null;
  return (LEVEL2_PRODUCT_MOMENTS as Record<string, string>)[product] ?? null;
}

/** True when the product is rendered from the live Level II volume. */
export function isLevel2Product(product: string | null | undefined): boolean {
  return level2MomentForProduct(product) !== null;
}

/**
 * Returns the Level II UI product key equivalent for a non-Level II (IEM)
 * product, or null if no equivalent exists. Used to auto-switch products
 * when a custom palette is selected on an IEM raster product whose colors
 * cannot be re-colored server-side.
 */
export function level2EquivalentForProduct(product: string | null | undefined): string | null {
  if (!product) return null;
  const key = String(product).toLowerCase();
  const equivalents: Record<string, string> = {
    ref: 'super_res_ref',
    vel: 'super_res_vel',
  };
  return equivalents[key] ?? null;
}
