/**
 * Phase 4G panel stack.
 *
 * One explicit ordering for every floating surface. Components must use these
 * tokens instead of ad-hoc z-index values so a warning card can never cover a
 * settings modal and a map drawer can never sit above the alert rail.
 *
 * Order (low → high):
 *   mapChrome   map-attached product drawer / compact control bar
 *   rail        right or left rail panel (HSI, Fast Alerts, Settings, MesoAI)
 *   warning     alert detail card (above the rail, below menus)
 *   menu        menu drawer, banners, test notifications
 *   modal       modal dialogs (Alert Settings)
 */
export const PANEL_Z = {
  mapChrome: 'z-30',
  rail: 'z-40',
  warning: 'z-[45]',
  menu: 'z-50',
  modal: 'z-[60]',
} as const;
