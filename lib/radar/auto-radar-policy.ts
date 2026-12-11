/**
 * Phase 24C — auto-radar site policy (smart ownership / hysteresis / settle).
 *
 * Phase 24A measured the previous behaviour: the addressed radar changed on
 * 23 of 24 drags when zoomed out. Phase 24B added distance+settle gating;
 * Phase 24C refines it for real metro workflows (DFW / Oklahoma City / Chicago)
 * where multiple radars sit close together.
 *
 * Rules (pure, testable without a browser):
 *
 *  1. Lock — an explicit lock means never switch automatically.
 *  2. Ownership / metro stability — keep the current site while it still owns
 *     the view. A switch requires meaningful distance improvement, and the
 *     threshold grows when the current site is already in comfortable coverage
 *     (prevents KTLX/KOUN-style metro thrash).
 *  3. Settle — do not switch again until the camera has settled after the last
 *     automatic switch.
 *  4. Explicit actions (warning/search/tower pill) bypass this module; they set
 *     the site directly in the page.
 */

/** Baseline distance improvement that justifies abandoning the current site. */
export const AUTO_SWITCH_MIN_GAIN_KM = 30;
/** Extra gain required while the current site is already in comfortable coverage. */
export const AUTO_SWITCH_OWNERSHIP_GAIN_KM = 45;
/** Current-site distance considered "comfortable ownership" (NEXRAD range is ~460km). */
export const AUTO_SWITCH_OWNERSHIP_RADIUS_KM = 180;
/** Minimum spacing between automatic site switches (camera settle). */
export const AUTO_SWITCH_MIN_INTERVAL_MS = 2000;

export type AutoRadarInput = {
  /** Currently addressed NEXRAD site id, if any. */
  currentSiteId: string | null;
  /** Nearest site to the camera. */
  nearest: { siteId: string; distanceKm: number } | null;
  /** Distance to the currently addressed site, or null when it is unknown. */
  currentDistanceKm: number | null;
  nowMs: number;
  /** Timestamp of the last automatic switch (0 when there has been none). */
  lastSwitchAtMs: number;
  /** When true, the operator has locked the radar; never auto-switch. */
  locked?: boolean;
  /** When false, auto-follow is disabled. */
  enabled?: boolean;
};

export type AutoRadarDecision =
  | { action: 'keep'; reason: 'locked' | 'disabled' | 'no-site' | 'no-change' | 'metro-stability' | 'settling'; candidateId: string | null }
  | { action: 'switch'; siteId: string; reason: 'switch' };

export function decideAutoRadarSite(input: AutoRadarInput): AutoRadarDecision {
  const { currentSiteId, nearest, currentDistanceKm, nowMs, lastSwitchAtMs, locked = false, enabled = true } = input;
  if (locked) return { action: 'keep', reason: 'locked', candidateId: nearest?.siteId ?? currentSiteId };
  if (!enabled) return { action: 'keep', reason: 'disabled', candidateId: nearest?.siteId ?? currentSiteId };
  if (!nearest) return { action: 'keep', reason: 'no-site', candidateId: currentSiteId };
  if (currentSiteId === nearest.siteId) {
    return { action: 'keep', reason: 'no-change', candidateId: nearest.siteId };
  }

  // Smart ownership: if the current site still comfortably covers the camera,
  // require a larger improvement before handing off. This prevents metro thrash
  // (e.g. KTLX/KOUN near Oklahoma City) while still allowing a real handoff
  // once the operator has meaningfully moved toward another radar.
  const gainNeeded = currentDistanceKm !== null && currentDistanceKm <= AUTO_SWITCH_OWNERSHIP_RADIUS_KM
    ? AUTO_SWITCH_OWNERSHIP_GAIN_KM
    : AUTO_SWITCH_MIN_GAIN_KM;
  if (currentDistanceKm !== null && currentDistanceKm - nearest.distanceKm < gainNeeded) {
    return { action: 'keep', reason: 'metro-stability', candidateId: nearest.siteId };
  }
  // Settle: let a drag finish before switching again.
  if (nowMs - lastSwitchAtMs < AUTO_SWITCH_MIN_INTERVAL_MS) {
    return { action: 'keep', reason: 'settling', candidateId: nearest.siteId };
  }
  return { action: 'switch', siteId: nearest.siteId, reason: 'switch' };
}

/** Human-readable reason, used by the map's own diagnostics and tests. */
export function describeAutoRadarDecision(decision: AutoRadarDecision, currentSiteId: string | null): string {
  if (decision.action === 'switch') return `switching to ${decision.siteId}`;
  switch (decision.reason) {
    case 'no-change': return `already on ${decision.candidateId}`;
    case 'metro-stability': return `keeping ${currentSiteId ?? 'site'}: ${decision.candidateId} is not meaningfully closer`;
    default: return 'settling camera';
  }
}