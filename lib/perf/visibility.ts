/**
 * Page visibility helper for polling and animation loops.
 *
 * Background tabs should not spend CPU on network polls, map animation, or
 * alert audio. Callers use this as an early-return guard and resume on the
 * browser's `visibilitychange` event when freshness matters.
 */
export function isPageVisible(): boolean {
  if (typeof document === 'undefined') return true;
  return document.visibilityState !== 'hidden';
}
