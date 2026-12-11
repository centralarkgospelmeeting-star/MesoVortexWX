/**
 * Phase 24B — auto-radar site policy.
 *
 * Phase 24A measured the previous behaviour: the addressed radar changed on
 * 23 of 24 drags when zoomed out (16 changes over a full eastward drag), with
 * no A→B→A flip-flop but a constant source rebuild on every camera move.
 *
 * Three rules make "follow the nearest radar" usable:
 *
 *  1. Metro stability — do not abandon the current site for a marginally
 *     closer neighbour. Co-located radars (Little Rock / Jackson / Shreveport)
 *     are a few tens of km apart, and each switch costs a frames fetch and,
 *     outside the 4-volume cache, a 5 s worker decode.
 *  2. Settle — only apply a switch once the camera has stopped bouncing. A
 *     continuous drag should not rebuild the raster source per moveend.
 *  3. Coverage — a switch must be a real gain in distance, never a lateral hop.
 *
 * The module is pure so the rules are unit-testable without a browser.
 */

/** Minimum distance improvement that justifies abandoning the current site. */
export const AUTO_SWITCH_MIN_GAIN_KM = 25;
/** Minimum spacing between automatic site switches. */
export const AUTO_SWITCH_MIN_INTERVAL_MS = 1200;

export type AutoRadarInput = {
  /** Currently addressed NEXRAD site id, if any. */
  currentSiteId: string | null;
  /** Nearest site to the camera. */
  nearest: { siteId: string; distanceKm: number };
  /** Distance to the currently addressed site, or null when it is unknown. */
  currentDistanceKm: number | null;
  nowMs: number;
  /** Timestamp of the last automatic switch (0 when there has been none). */
  lastSwitchAtMs: number;
};

export type AutoRadarDecision =
  | { action: 'keep'; reason: 'no-change' | 'metro-stability' | 'settling'; candidateId: string }
  | { action: 'switch'; siteId: string; reason: 'switch' };

export function decideAutoRadarSite(input: AutoRadarInput): AutoRadarDecision {
  const { currentSiteId, nearest, currentDistanceKm, nowMs, lastSwitchAtMs } = input;
  if (currentSiteId === nearest.siteId) {
    return { action: 'keep', reason: 'no-change', candidateId: nearest.siteId };
  }
  // Metro stability: keep the site the operator is already reading unless the
  // nearest site is genuinely closer.
  if (currentDistanceKm !== null && currentDistanceKm - nearest.distanceKm < AUTO_SWITCH_MIN_GAIN_KM) {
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