# Release Track C — Broadcast Mode

Date: 2026-12-01
Scope: Meteorologist + streamer workflow. No new weather systems/models.
Builds on Release Track A / Phase 4H.

Evidence: production build + `next start`, headless Chrome CDP 1440×900.
Screenshots `docs/release-track-c-broadcast-mode-screenshots/`.

## Requirements

### Large text
`.broadcast-mode { font-size: 18px; }` + restores tiny-label minimum
(`text-[10px]`→11px, `text-[11px]`→12px, `text-xs`→0.95rem, `text-sm`→1rem).
Full-screen alert graphic uses `clamp(...)` large text.

### Cleaner graphics
`.broadcast-mode` reduces decorative shadow on `hsi-radar-backdrop`.
`.presenter-mode` hides `footer`, `[data-alert-location-monitor]`,
`[data-settings-nav]`. Broadcast mode uses `overlayMode='broadcast'` (existing
clean profile). `data-broadcast`, `data-presenter`.

### Simplified controls
`BroadcastControls` (`data-broadcast-controls`): Broadcast, Presenter,
Full-screen alert, Browser fullscreen, Exit broadcast. Broadcast mode
`useEffect` → `setTab('Radar')`, expert/quad/triple off, menu off, `openPanel`
cleared. `PANEL` not modified. Existing compact radar controls remain.

### Presenter mode
`presenterMode`; `data-presenter`; `.presenter-mode` CSS; toggle in
`BroadcastControls`. Hides non-essential chrome. 

### Full-screen alert graphics
`components/BroadcastAlertGraphic.tsx` `data-broadcast-alert`, `role=alertdialog`,
`fixed inset-0 z-[70]`. Event, `TORNADO EMERGENCY`, headline, source, severity,
VTEC, places, full warning text, instructions, `DATA UNAVAILABLE`. Close. Real
content; no fabrication. Browser fullscreen via `requestFullscreen`.

### Radar-first workspace
Broadcast mode `setTab('Radar')`, `expert/quad/triple` off. `overlayMode`
`'broadcast'`. `data-emergency-mode`. Existing `broadcastMode` "Broadcast
Workspace" renamed "Broadcast Mode"; `overlayMode==='broadcast'`.

## Verification
- `npm run typecheck` clean; `npm run test:verify` 31 PASS.
- `rm -rf .next && npm run build` OK; `next start` 200.
- CDP 1440×900: `data-broadcast`, `data-presenter`, `data-broadcast-controls`,
  `data-broadcast-alert`, radar-first `REFLECTIVITY`. Screenshots saved.
- No new weather systems.

Commit: `Release Track C: broadcast mode`
