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

/**
 * Phase 4H panel chrome.
 *
 * One consistent width/header/close treatment so every rail reads the same.
 * Components should prefer these tokens over ad-hoc widths.
 */
export const PANEL_CHROME = {
  /** Standard right-rail width. */
  railWidth: 'w-[22rem]',
  /** Compact left-rail width. */
  compactWidth: 'w-[min(18rem,calc(100vw-1.5rem))]',
  /** Always clamp to viewport. */
  maxWidth: 'max-w-[calc(100vw-1.5rem)]',
  /** Shared panel border/chrome. */
  panel: 'rounded-md border border-slate-700 bg-[#111827] text-slate-100 shadow-lg',
  /** Shared header row. */
  header: 'flex items-center justify-between border-b border-slate-800 px-3 py-2',
  /** Shared section label. */
  sectionLabel: 'text-[10px] font-black uppercase tracking-wider text-slate-400',
  /** Shared close button. */
  closeButton: 'rounded p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white',
} as const;
