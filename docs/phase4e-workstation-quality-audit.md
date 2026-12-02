# Phase 4E: Workstation Quality Audit

## Scope and honesty note

This audit reviews the actual menus, panels, popups, alert interactions, settings
screens, and overlays in the workstation source and in a running production build.
It is a UX and interaction review, not a formal usability study. No user-testing
telemetry or side-by-side WeatherWise instrumentation was available, so claims
about "feeling" are based on observable interaction patterns, not measured user
satisfaction.

No weather capability, product, source, or data was added in this phase. Changes
are limited to labels, grouping, ordering, de-duplication, escape/close behavior,
and copy that explains existing behavior. The capability matrix remains the
authority; anything unsupported still reads `DATA UNAVAILABLE`.

## Method

Surfaces reviewed:

- Hamburger menu, top toolbar, mode switcher, search, basemap control.
- Composite source select and composite source popover.
- Fast Alerts sidebar, alert banner, alert detail panel, map context card.
- Alert Settings modal (behavior, categories, test audio, voice, colors, display).
- Settings side panel (layers, observations, overlay profiles, palettes, projection,
  pane layout, toolbox).
- Surface observations panel (master toggle, advanced networks, station list,
  source inventory).
- Overlay profile controls and workspace panel controls.
- Warning detail popup and the legacy warning drawer.

What was measured or inspected:

- Click count to reach each common task.
- Whether the same setting appears in more than one place.
- Whether every overlay/modal has a predictable close path.
- Whether labels describe the user's task or expose internal state keys.
- Whether the panel tells the truth about on/off and loading states.

## Findings by requested category

### Unnecessary clicks

- Switching to Composite opened the source-details popover automatically, adding a
  dismissal step before map interaction.
- Settings repeated pane-layout buttons already present in the toolbar.
- Alert voice had two separate controls in two different sections.
- Settings showed a separate warning-audio block that duplicated Alert Settings.
- Closing a side panel required aiming at the small `✕`; Escape did nothing.
- Composite source details could not select a source, so users had to close the
  popover and use a separate select.

### Confusing interactions

- The alert settings header had "Reset" next to a section-level "Restore Default
  Alert Sounds"; both looked like the same action but reset different scopes.
- `OBSERVATIONS` described itself with the same sentence whether it was on or off.
- Error rows in the surface panel printed internal layer ids instead of names.
- Composite popover used a filled dot for every verified source, which looked like
  "selected" even when it was not.
- A legacy page-level speech effect could speak the same alert a second time with
  different pitch/rate than the canonical alert voice.

### Panel clutter

- Settings contained a full duplicate of Expert/Triple/Quad controls.
- Alert Settings had two speech toggles and a legacy color block mixed in with
  per-product colors.
- The menu was a flat 13-item list mixing workspaces, observation networks, and
  settings with no grouping.

### Workflow interruptions

- Auto-opening composite details interrupted the mode switch.
- Destructive "Reset" fired immediately with no confirmation.
- Alert Settings could only be dismissed by the `✕`.
- Escape did not close the open side panel or the menu.

### Visual inconsistency

- Raw state keys (`METAR`, `Surface`, `Tropics`) were shown as panel titles.
- Composite popover dots used the same filled style for "available" and "selected".
- Surface panel errors used uppercase ids while every other row used human names.
- Some controls were labelled as "legacy" without saying what to use instead.

### Component duplication

- Pane layout: toolbar and Settings.
- Voice enable: Notification behavior and Spoken Alerts.
- Warning audio: page Settings and Alert Settings.
- Alert list surfaces: Fast Alerts is canonical; older warning drawer components
  remain in the tree but are not the active workflow. They were left in place to
  avoid deleting potentially referenced work during a UX-only phase; they are
  candidates for a dedicated cleanup commit.

## 1. What feels premium

- The map remains the primary surface; panels open on demand rather than living on
  screen permanently.
- Fast Alerts is compact, categorized, sortable, and keeps audio state visible.
- Warning detail is complete: event, WFO, VTEC, severity, issue/expiration/
  remaining, hazard, impacts, instructions, full NWS text, and real zone-derived
  places.
- Alert audio has a clear hierarchy (siren, enhanced, warning, flood, emergency
  flood) and a genuinely silent profile.
- Composite sources expose provenance, refresh, latency, and scope instead of
  presenting every source as equal.
- Observations use real station models and explicit `DATA UNAVAILABLE` states.
- The interface avoids blinking, looping decoration, and fake urgency.

## 2. What feels cheap

- Flat menus with no task grouping.
- Duplicate controls that make the user wonder which one wins.
- Raw internal state keys used as panel titles.
- A reset button that does not say what it resets.
- Error messages that expose implementation ids.
- Popovers that look interactive but are read-only.
- A small unlabelled `✕` as the only way out of a panel.
- Legacy blocks labelled "legacy" without a replacement path.

## 3. What feels gimmicky

- Filled status dots that imply selection when they only mean availability.
- Two voice toggles that can disagree about what "voice on" means.
- Auto-opening an informational popover on mode switch.
- Keeping old warning-drawer components alive alongside the canonical Fast Alerts
  workflow; they add maintenance surface even when not rendered.

## 4. What feels unfinished

- No section navigation inside the long Settings panel.
- Alert Settings reset scopes were unclear.
- Composite details could not select a source.
- Observation master toggle had no distinct on/off explanation.
- No consistent Escape path across menu, panels, and modals.
- Legacy components and duplicated settings paths still exist in the tree.
- Some recommended workflow improvements below are not implemented because they
  would require new behavior rather than UX cleanup.

## 5. Top 25 UX improvements

Status key: **Done** = implemented in this phase. **Next** = recommended, not
implemented here because it changes behavior or needs product sign-off.

1. **Group the hamburger menu by task** — Workspaces, Alerts & reports,
   Observations, Data & settings. **Done**
2. **Show human panel titles** instead of raw state keys. **Done**
3. **Add one Escape path** that closes the menu, then the open panel. **Done**
4. **Add Escape close to Alert Settings.** **Done**
5. **Remove the duplicate pane-layout controls from Settings** and point to the
   toolbar. **Done**
6. **Remove the duplicate warning-audio block from Settings** and point to Alert
   Settings. **Done**
7. **Remove the legacy second speech path** so alerts are spoken once, with the
   canonical voice profile. **Done**
8. **Collapse the legacy color block** under "Fallback map colors (advanced)" and
   state that per-product colors win. **Done**
9. **Merge the duplicate speech toggle** into the Spoken Alerts section and move
   voice selection/pitch next to it. **Done**
10. **Rename the destructive header action to "Reset all…" and confirm it.**
    **Done**
11. **Stop auto-opening composite details** on mode switch. **Done**
12. **Make verified composite sources selectable from the details popover** and
    distinguish selected from merely available. **Done**
13. **Give the composite popover a clear title and "Source details" label.**
    **Done**
14. **Make the OBSERVATIONS toggle describe its on and off state differently.**
    **Done**
15. **Translate surface error layer ids to network names.** **Done**
16. **Keep one alert workflow** (Fast Alerts) and retire the unused warning drawer
    in a dedicated cleanup commit. **Next**
17. **Add section jump links to the long Settings panel** (Layers, Observations,
    Overlays, Display, Alerts, Tools). **Next**
18. **Persist the last Settings section** so reopening returns to the same place.
    **Next**
19. **Add a visible "current selection" summary to the composite control** so the
    select and the popover cannot appear to disagree. **Next**
20. **Add a compact overlay quick-menu** beside the map mode switch; keep the full
    profile editor in Settings. **Next**
21. **Give the alert sidebar one empty state** with a clear "no active alerts"
    message and last-check time. **Next**
22. **Add a "copy full NWS text" action** to warning detail for broadcast and
    support workflows. **Next**
23. **Standardize panel width, header height, and close-button placement** across
    all side panels. **Next**
24. **Audit remaining `text-[9px]`/`text-[10px]` labels** for a consistent
    readability floor in dense modals. **Next**
25. **Delete or formally archive unused UI components** (`MainMenuDrawer`,
    `Sidebar`, `WarningDrawerRight`, `WarningDetailsPopup`, `SettingsWorkspace`,
    `SynchronizedQuadView`) after confirming no route or test depends on them.
    **Next**

## Special focus

### Composite menu

Before: a select, an informational popover that could not select, and an
auto-open on mode switch. The filled dot meant "verified", not "selected".

After: the popover is titled "Composite sources", verified entries are clickable
and show "Selected" / "Click to select", unavailable entries are disabled and
read `DATA UNAVAILABLE`, and switching to Composite no longer opens it. The
select remains the fastest path; the popover is now the provenance/detail view.

### Warning workflow

Before: warning audio could be configured in two places, and a legacy page effect
could speak over the canonical dispatcher. Detail content was already complete.

After: Alert Settings is the only audio/voice/color surface. Settings links to it.
The legacy speech state and effect are removed, so speech uses the canonical
male-style profile once. The banner, sidebar, and detail panel keep their existing
behavior.

### Settings organization

Before: layers, observations, overlays, velocity, palettes, warning settings,
projection, duplicate pane controls, and the toolbox in one long scroll.

After: duplicate pane controls are gone, the warning block is a single link to
Alert Settings, and legacy colors are collapsed and labelled. The remaining
sections still follow one long scroll; section jump links are the next step.

### Observation controls

Before: the master toggle said the same thing whether on or off; errors showed
internal ids.

After: on reads "All verified networks plot together", off reads "Off — no
observation networks", and errors use the network's display name. Advanced
network controls remain collapsed under a clearly labelled summary.

### Overlay controls

The profile editor remains in Settings and keeps the rule that profiles only hide
layers; global switches are the outer gate. No unverified source can be enabled
by a profile. The main remaining UX gap is discoverability: overlays are several
clicks deep. A compact map-side quick menu is recommended, not implemented here.

## Verification

```bash
npm run typecheck
npm run test:verify   # includes scripts/test-phase4e-quality.mjs
npm run build
```

Browser check performed on a production build: map renders, menu groups expand,
Alert Settings opens with 42 color controls, voice/reminder controls, 7 test
buttons, and no console errors. Escape closes Alert Settings and side panels.

## Screenshots

Captured from the production build at a compact 514×587 viewport to stress the
narrow layout.

- `docs/phase4e-quality-screenshots/01-grouped-menu.png` — task-grouped menu.
- `docs/phase4e-quality-screenshots/02-settings-deduplicated.png` — Settings with
  no duplicate pane controls, an Alert Settings link, and a two-column overlay
  profile layout.
- `docs/phase4e-quality-screenshots/03-alert-settings.png` — confirmed "Reset
  all…" action, canonical sound restore, and single notification-behavior block.
- `docs/phase4e-quality-screenshots/04-composite-source-details.png` — selectable
  verified composite sources with selected/available/unavailable states.

## Files changed

- `app/page.tsx` — grouped menu, friendly panel titles, Escape path, single alert
  audio/voice path, composite source selection, Settings de-duplication.
- `components/AlertSettingsPanel.tsx` — Escape close, confirmed reset-all, single
  speech toggle, voice controls grouped, fallback colors collapsed.
- `components/surface/SurfaceLayersPanel.tsx` — distinct on/off copy, named errors.
- `scripts/test-phase4e-quality.mjs` — new static UX contracts.
- `package.json` — verification suite wiring.
