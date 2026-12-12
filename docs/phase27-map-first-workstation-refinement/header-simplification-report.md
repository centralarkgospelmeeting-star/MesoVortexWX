# Phase 27 Header Simplification Report

##Scope
Top bar elements: custom-basemap controls, mode indicators, radar
status, alert controls, search, logo/menu. Verdicts: KEEP / MOVE /
MERGE / REMOVE. (No header capability was removed in this phase;
see Map Visibility for the single-row pill change.)

| Element | Verdict | Rationale |
|---|---|---|
| ☰ menu button | KEEP | Sole entry to menu drawer; discoverable, labeled by icon convention. |
| Custom basemap pill | MOVE (recommendation) | Basemap choice is a display preference, not a mode. It sits in prime top-bar space next to ☰. Recommendation: move into the ☰ menu Display group or map style control. Kept in place this phase (one-at-a-time rule); measured cost is one small pill. |
| RADAR · AUTO/LOCKED/MANUAL | KEEP | Phase 25A state indicator; prevents the #1 confusion (why did the site change). Small, high value. |
| Logo + ▾ | SIMPLIFY (recommendation) | Logo click toggles the same menu as ☰ — duplicate control for one action. Recommendation: keep logo as branding (non-interactive) or keep toggle but remove ☰. One owner for "open menu". |
| Search button | KEEP | Icon-only but titled/aria-labeled; search is a primary workflow (site/city/warning jump). |
| Mode pills (Radar/Composite/Satellite/Outlooks/Models/Expert/Quad) | KEEP + MERGE overflow (done) | Primary workflow switcher; now single-row scrollable at narrow widths (Phase 27). Recommendation stands: primary five inline, Expert/Quad in overflow on small screens only. |
| Alerts pill (count + ⚙) | KEEP | Warnings-obvious principle. ⚙ already carries `title`/`aria-label` "Alert settings"; classify as KEEP, optionally add visible "Settings" text at desktop widths. |
| ProductInfoBanner legend strip | KEEP (recommendation: collapsible) | Always-on scale is honest but fixed ~30px cost; make collapsible after first use (future). |

##Duplicate-ownership note (from Phase 26, unchanged)
Header itself has one true duplicate: logo-click vs ☰ both toggle
`menuOpen`. Everything else in the header has a single owner.
Duplicated controls live below the header (palette ×3 surfaces,
model selection ×2) — classified in Phase 26, not re-bundled here.

##Implemented in this phase
Single-row scrollable mode pills + tighter top-nav padding
(Map Visibility Report: nav 216px → 159px at test viewport).
