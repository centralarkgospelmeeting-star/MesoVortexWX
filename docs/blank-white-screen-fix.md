# Blank White Screen Regression — Investigation & Fix

Date: 2026-12-11 · Commit: `Fix blank white screen regression`

## 1. Root cause

Hydration mismatch on every load, caused by persisted preferences seeded
during the first render:

- `loadUserPrefs()` (`app/page.tsx:471`) returns `DEFAULT_PREFS` on the server
  (`typeof window === 'undefined'`) but the user's saved prefs on the client.
- ~30 state values are initialized from `initialPrefs` (product, radar site,
  tab, panels, …). A returning user whose saved product is e.g.
  `storm_analysis` therefore renders different DOM on the client than the
  server sent.
- React hydration failed (`#425` text mismatch, `#418` initial-UI mismatch),
  discarded the server HTML and re-rendered the whole root on the client
  (`#423`). If anything then threw during that recovery — e.g. stale cached
  JS chunks mismatched with a freshly rebuilt server
  (`TypeError: Cannot read properties of undefined (reading 'call')` in the
  webpack runtime, reproduced locally) — there was **no error boundary**, so
  the entire tree unmounted and the body was left blank white. `HTTP 200` +
  correct SSR HTML (verified with curl) coexisted with the crash because the
  failure was client-only.

Servers started before a rebuild suffer the same class of failure: a
long-running `next start` keeps an in-memory build manifest while
`npm run build` replaces `.next` on disk, so chunk references go stale
(observed: prod chunks returning 400 after a dev server shared `.next`).

## 2. Failing component (first exception)

Dev build (non-minified), first mismatch:

```
Warning: Expected server HTML to contain a matching <div> in <div>.
    at div
    at StormAnalysisPanel (components/radar/StormAnalysisPanel.tsx:126:11)
    at div
    at div
    at MesoVortexWorkstation (app/page.tsx:574:72)
```

`StormAnalysisPanel` is rendered only when `product === 'storm_analysis'`
(`app/page.tsx`, persisted-prefs product). The server rendered the default
`super_res_ref` (no panel); the client rendered the panel — hence the
mismatch at that subtree. It was the first reported mismatch; the same
mechanism produced the `#425` text mismatches (product/site labels).

## 3. Stack traces captured

Production (minified):

```
Error: Minified React error #425; ... at sq (…fd9d1056….js:1:146765) ...
Error: Minified React error #418; ...
Error: Minified React error #423; ... (whole root re-rendered on client)
```

Dev stale-chunk crash (blank page, `document.body.innerText === ""`):

```
TypeError: Cannot read properties of undefined (reading 'call')
    at options.factory (…/webpack.js:715:31)
    at __webpack_require__ (…/webpack.js:37:33)
    at eval (…/react-jsx-dev-runtime.development.js:17:13)
    at (app-pages-browser)/…/app/page.js:972:1
Warning: An error occurred during hydration. The server HTML was replaced
  with client content in #document
  … in <ServerRoot> …
Error: There was an error while hydrating. Because the error happened
  outside of a Suspense boundary, the entire root will switch to client
  rendering.
```

## 4. Fix

- **Mounted/hydration gate** (`app/page.tsx`): `hydrated` state starts
  `false` on server and first client render (identical `data-hydration-shell`
  dark loading shell), flips to `true` in `useEffect` after mount. All
  persisted-prefs state then renders client-side only — no server/client
  divergence is possible, and React never enters the `#423` recovery path.
- **Root error boundary** (`app/error.tsx`, new): any future render throw
  shows the error message with Reload / Try again instead of a blank page.
- **Operational**: production server was restarted from a clean build
  (`rm -rf .next` → `npm run build` → fresh `next start` on :3000) so the
  running process matches `BUILD_ID` on disk; never share `.next` between
  `dev` and `start`, and restart `next start` after every rebuild.
- **Regression test**: `scripts/test-blank-screen-guard.mjs` (wired into
  `test:verify`) asserts the gate, its placement before the workspace
  return, and the error boundary.

## 5. Verification

- `npm run typecheck` — PASS
- `npm run test:verify` — PASS (exit 0), incl.
  `Blank-white-screen guard: 5 checks passed`
- `npm run build` — PASS
- Browser (dev :3001, persisted `storm_analysis` prefs — the original
  trigger): **no React/hydration errors**; workspace renders.
- Browser (prod :3000, fresh server, all chunks HTTP 200): workspace
  renders (map/UI visible); console shows only unrelated upstream
  resource 404/502s (mping/lightning/map-font fetches), no
  `#418/#423/#425` and no hydration warnings.

Note for users still seeing white: hard-reload once (Ctrl+Shift+R) to drop
stale cached chunks from the old build; the restarted :3000 server now
serves one consistent build.
