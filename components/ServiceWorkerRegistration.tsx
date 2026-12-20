'use client';

import { useEffect, useState } from 'react';

const BUILD_ID = process.env.NEXT_PUBLIC_BUILD_ID ?? 'unknown';
const BUILD_TIME = process.env.NEXT_PUBLIC_BUILD_TIME ?? 'unknown';

export default function ServiceWorkerRegistration() {
  const [swState, setSwState] = useState<{
    registered: boolean;
    controlling: boolean;
    updateFound: boolean;
    cacheName: string | null;
    error: string | null;
  } | null>(null);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;

    navigator.serviceWorker
      .register('/service-worker.js', { scope: '/' })
      .then((registration) => {
        setSwState({
          registered: true,
          controlling: !!navigator.serviceWorker.controller,
          updateFound: false,
          cacheName: null,
          error: null,
        });

        registration.addEventListener('updatefound', () => {
          const newWorker = registration.installing;
          if (!newWorker) return;
          setSwState((prev) => ({
            ...(prev ?? { registered: false, controlling: false, updateFound: false, cacheName: null, error: null }),
            updateFound: true,
          }));

          newWorker.addEventListener('statechange', () => {
            if (newWorker.state === 'installed') {
              if (navigator.serviceWorker.controller) {
                // New version is ready. Reload to activate it.
                window.location.reload();
              }
            }
          });
        });

        // Diagnostics: ask the service worker for its cache name.
        const messageChannel = new MessageChannel();
        messageChannel.port1.onmessage = (event) => {
          setSwState((prev) => ({
            ...(prev ?? { registered: false, controlling: false, updateFound: false, cacheName: null, error: null }),
            cacheName: event.data.cacheName,
          }));
        };
        registration.active?.postMessage({ type: 'GET_SW_INFO' }, [messageChannel.port2]);
      })
      .catch((error) => {
        // Phase 37C P0: a failed registration used to disappear silently here,
        // which is exactly how a syntax error in the served service-worker.js
        // went unnoticed while stale workers kept controlling tabs. Log loudly
        // and raise a window event so diagnostics can surface it.
        console.error('[mesovortexwx] service worker registration failed:', error);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('mesovortex:sw-registration-error', { detail: String(error) }));
        }
        setSwState((prev) => ({
          ...(prev ?? { registered: false, controlling: false, updateFound: false, cacheName: null, error: null }),
          error: error.message,
        }));
      });

    return () => {
      // No cleanup needed; registration persists.
    };
  }, []);

  return null;
}
