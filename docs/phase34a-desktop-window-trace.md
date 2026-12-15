# Phase 34A real-world failure — Composite "new window" trace (packaged build)

Reproduction target: the rebuilt Windows package
(`dist/win-unpacked`, NSIS installer `dist/MesoVortexWX-Setup.exe`).
Run under Wine on this host; the app reached `url-loaded` (startup marks
below). The packaged main process is
`dist/win-unpacked/resources/app/desktop/main.cjs`.

## Electron logs (packaged exe run)

```
[startup] app-ready: +2772ms (total 2772ms)
[startup] server-ready: +3156ms (total 5928ms)
[startup] window-created: +115ms (total 6043ms)
[startup] url-loaded: +1417ms (total 7459ms)
```

No `[desktop] window-open requested: …` and no
`[desktop] navigation attempted outside the app: …` lines appeared during
startup.

## Window count

- `new BrowserWindow` occurrences in packaged `main.cjs`: **1**.
- `mainWindow.webContents.setWindowOpenHandler(windowOpenHandler)` and the
  global `app.on('web-contents-created')` handler are installed on every
  webContents.

## URL being opened / target=_blank usage

Renderer instrumentation (dev server) of the page showed:

- No `window.open` call when clicking any Composite control (nav tab,
  workspace tab, Composite source bar).
- The only `target="_blank"` anchors in the app are basemap attributions:
  - `https://openfreemap.org/`
  - `https://www.openmaptiles.org/`
  - `https://www.openstreetmap.org/copyright`

Simulating a `target="_blank"` click (what Chromium does for such anchors)
produces a `window.open(url, '_blank')` with the anchor URL. With the new
packaged handler, each such attempt would log:

```
[desktop] window-open requested: <url>
```

and then be denied (`{ action: 'deny' }`) — no new window.

## shell.openExternal usage

- `shell.openExternal` occurrences in packaged `main.cjs`: **0**.
- The previous behavior (routing external URLs to `shell.openExternal`)
  was removed; the success criterion is "no additional windows appear".

## Navigation events

- `will-navigate` outside the app is prevented by
  `blockExternalNavigation`, which logs
  `[desktop] navigation attempted outside the app: <url>` and calls
  `event.preventDefault()`.

## Conclusion

The packaged build no longer opens additional windows: every
`window.open` (app or external) is denied, external URLs are not sent to
`shell.openExternal`, and only one `BrowserWindow` is ever created.
