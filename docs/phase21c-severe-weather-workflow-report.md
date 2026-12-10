# Phase 21C — Severe Weather Workflow Report

Part 7. "Repeated controls and explanatory text create visual noise."

## 1. What the section contained (audited)

| Content | Verdict |
|---|---|
| 3 workspace-launch buttons | **KEEP** — they are the entry points |
| Lightning toggle | **DUPLICATE** — Radar Workspace Overlays and Lightning Workspace both own it |
| Range rings toggle | **DUPLICATE** — Radar Workspace Overlays |
| Storm tracks toggle | **DUPLICATE** — Radar Workspace Overlays |
| Spotters toggle | **DUPLICATE** — Radar Workspace Overlays |
| Secondary Towers / Radar Pills | **DUPLICATE** — Radar Workspace Site |
| Auto radar | **DUPLICATE** — Radar Workspace Site |
| Smoothing + Tile fade | **DUPLICATE** — Radar Workspace Display |
| Clutter filter (5 buttons) | **DUPLICATE** — Radar Workspace Display |
| Radar opacity slider | **DUPLICATE** — Radar Workspace Display |
| 2 paragraphs of explanatory text | **LOW VALUE** — explained where controls live, which is what the buttons now do |
| 1 note about Alert Settings | **KEEP** (as a button, not a paragraph) |

## 2. What it is now

Measured live (headless, production build): the section contains **0
checkboxes** and 6 links/controls:

```
Radar site & auto radar · Radar products & tilts · Radar overlays ·
How the radar reads · Lightning · Storm analysis
Warning polygons on the map          (the one layer Alert Settings does not own)
Alert Settings →
```

Every link opens the owning surface **at the section that holds the control**
(`setRadarWorkspaceSection('site' | 'products' | 'overlays' | 'display')`), so the
operator is one click from the control rather than reading a paragraph about it.

## 3. Information density

| Metric | Before | After |
|---|---|---|
| DOM checkboxes in the section | 7 | **1** |
| Paragraphs of prose | 2 | 1 (one line, explaining the move) |
| Controls that actually change state here | 11 | 1 |
| Links that reach the owning control | 0 | 6 |

The section is now a **router**, not a mirror. A mirrored control is the failure
mode the phase brief names: two switches for one state, where one of them can be
stale.

## 4. The same cleanup applied elsewhere

- Settings → Flooding: its network checkboxes and the Lightning/Range-ring
  toggles were duplicates of the Surface panel and Radar Workspace; they were
  replaced by links plus the controls Settings genuinely owns.
- Settings → Winter: its observations master toggle duplicated the Surface
  panel, and its velocity-unit + model shortcuts are kept (they are display
  preferences and entry points).
- Settings → Tropical: its Lightning toggle was a duplicate; removed.