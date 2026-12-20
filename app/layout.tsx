import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
import { PWAInstall } from '../components/PWAInstall';
import ServiceWorkerRegistration from '../components/ServiceWorkerRegistration';

export const metadata: Metadata = {
  title: 'MesoVortexWX | Weather Radar',
  description: 'Severe weather radar, forecasts, and alerts.',
  manifest: '/manifest.webmanifest',
  applicationName: 'MesoVortexWX',
  appleWebApp: {
    capable: true,
    title: 'MesoVortexWX',
    statusBarStyle: 'black-translucent'
  },
  icons: {
    icon: '/icons/app-icon.svg',
    apple: '/icons/app-icon.svg'
  }
};

export const viewport: Viewport = {
  themeColor: '#020817',
  width: 'device-width',
  initialScale: 1
};

/**
 * Phase 37C P0 — hydration watchdog (inline bootstrap).
 *
 * Root cause of the "Loading workspace…" hang: when the app server is down
 * (or a stale service worker serves a cached shell with missing chunks), the
 * page's JavaScript never executes, so React never hydrates and the static
 * shell sits there silently forever. No component inside the bundle can fix
 * this — the bundle itself is what failed — so this script is inlined into the
 * SSR HTML where it always runs.
 *
 * After 6 seconds it checks whether React has taken over (the
 * [data-hydration-shell] element unmounts on hydration). If not, it probes the
 * server and reports honestly with recovery actions:
 *   - server unreachable → "Cannot reach the server" + retry
 *   - server reachable → app bundle failed to boot → clear offline caches
 *     (service worker + Cache Storage) and reload. localStorage preferences
 *     are never touched.
 */
const HYDRATION_WATCHDOG = `
(function () {
  var SEL = '[data-hydration-shell]';
  function hydrated() { return !document.querySelector(SEL); }
  function panel() { return document.querySelector('[data-hydration-diag]'); }
  function renderDiag(title, body, buttons) {
    var shell = document.querySelector(SEL);
    if (!shell) return;
    var old = panel();
    if (old) old.remove();
    var box = document.createElement('div');
    box.setAttribute('data-hydration-diag', 'true');
    box.style.cssText = 'margin:24px auto 0;max-width:24rem;padding:12px 16px;border:1px solid rgba(180,83,9,.6);background:rgba(69,26,3,.3);border-radius:12px;text-align:left';
    var t = document.createElement('div');
    t.style.cssText = 'font-size:11px;font-weight:700;color:#fcd34d';
    t.textContent = title;
    box.appendChild(t);
    var b = document.createElement('div');
    b.style.cssText = 'margin-top:4px;font-size:10px;line-height:1.5;color:#94a3b8';
    b.textContent = body;
    box.appendChild(b);
    var row = document.createElement('div');
    row.style.cssText = 'margin-top:8px;display:flex;gap:8px;flex-wrap:wrap';
    (buttons || []).forEach(function (btn) {
      var el = document.createElement('button');
      el.type = 'button';
      el.textContent = btn.label;
      el.style.cssText = 'border:1px solid #334155;background:#1e293b;color:#e2e8f0;font-size:10px;font-weight:700;padding:4px 8px;border-radius:6px;cursor:pointer';
      el.addEventListener('click', btn.onClick);
      row.appendChild(el);
    });
    box.appendChild(row);
    shell.querySelector('.text-center').appendChild(box);
  }
  function clearOfflineAndReload() {
    var done = 0;
    function finish() { window.location.reload(); }
    function step() { if (++done >= 2) finish(); }
    try {
      if ('caches' in window) {
        caches.keys().then(function (keys) {
          return Promise.all(keys.map(function (k) { return caches.delete(k); }));
        }).catch(function () {}).then(step);
      } else { step(); }
    } catch (e) { step(); }
    try {
      if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) {
        navigator.serviceWorker.getRegistrations().then(function (regs) {
          return Promise.all(regs.map(function (r) { return r.unregister(); }));
        }).catch(function () {}).then(step);
      } else { step(); }
    } catch (e) { step(); }
    setTimeout(finish, 4000);
  }
  function check() {
    if (hydrated()) return;
    fetch('/api/build-info', { cache: 'no-store' }).then(function (res) {
      if (hydrated()) return;
      if (res.ok) {
        renderDiag(
          'Server is reachable, but the app did not start',
          'The app JavaScript failed to boot in this tab. This usually means a stale service worker or a cached broken chunk. Clearing the offline cache and reloading recovers without touching your saved preferences.',
          [
            { label: 'Clear offline cache & reload', onClick: clearOfflineAndReload },
            { label: 'Just reload', onClick: function () { window.location.reload(); } }
          ]
        );
      } else {
        renderDiag(
          'The MesoVortexWX server responded with an error',
          'The app server is running but returned HTTP ' + res.status + ' for its build-info endpoint. Check the server logs, then reload.',
          [{ label: 'Reload', onClick: function () { window.location.reload(); } }]
        );
      }
    }).catch(function () {
      if (hydrated()) return;
      renderDiag(
        'Cannot reach the MesoVortexWX server',
        'This tab is showing a service-worker-cached copy of the loading screen because the app server on this machine is not responding. Start the server (npm run dev), then retry. Your preferences are safe.',
        [{ label: 'Retry now', onClick: function () { window.location.reload(); } }]
      );
    });
  }
  setTimeout(check, 6000);
})();
`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        <PWAInstall />
        <ServiceWorkerRegistration />
        <script id="mesovortex-hydration-watchdog" dangerouslySetInnerHTML={{ __html: HYDRATION_WATCHDOG }} />
      </body>
    </html>
  );
}
