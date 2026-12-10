# Phase 21C — Verification

## 1. Commands

| Command | Result |
|---|---|
| `npm run typecheck` (`npx tsc --noEmit`) | **clean**, 0 errors |
| `npm run test:verify` | **pass**, 49 suites |
| `npm run build` | **pass** (`BUILD=0`) |
| Production server | `HTTP 200` on `http://localhost:3000/` |

## 2. Existing suites updated (because Phase 21C changed code they pin)

| Suite | Change | Why it stays strict |
|---|---|---|
| `scripts/test-phase4e-quality.mjs` | menu group list `Workspaces`/`Data & settings` → `Weather`/`Tools & settings` | still requires 4 named groups and grouped rendering from `MENU_GROUPS` |
| `scripts/test-phase4d.mjs` | the "Advanced / Tools / Analysis" XSEC group assertion now targets "Tools & settings" | still requires XSEC in a Tools group and not in the top nav |
| `scripts/test-phase4e.mjs` | asserts the MesoAI mount is **not** gated by `workspacePanels[overlayMode].mesoai`, and that workspace panel preferences remain configurable | the original assertion pinned the dead-button behaviour; the new one pins its absence |
| `scripts/test-phase18a-radar-products.mjs` | auto-radar observability now targets the Radar Workspace (`data-auto-radar`) and asserts Settings links to the owning section | the control must still be reachable from a persistent surface and observable in source |

No assertion was relaxed: each change repoints an existing contract at the new
owner surface.

## 3. Live verification (headless Chrome 158, production build, 1600×1000)

| Check | Result |
|---|---|
| Menu groups | `Weather · Observations · Alerts & reports · Tools & settings` |
| Menu items | 15 (was 17); "View status" absent; "METAR / ASOS stations" merged; GLM lightning absent |
| Settings → Severe Weather | **0 checkboxes** (was 7); 6 links to the owning sections + 1 alert-layer checkbox |
| Drawer "Show MesoAI Analysis" on a Radar workspace | panel renders (`[data-mesoai-panel]` present) |
| MesoAI after opening the Surface panel | **still present** (self-close removed) |
| Drawer "Show Forecaster Toolbox" | toolbox renders |
| Drawer "Show Hazard Severity Index (HSI)" | `[data-hsi-panel]` renders |
| Broadcast mode | 4/4 `[data-broadcast-chrome]` elements `display: none`, footer hidden, map still rendering, broadcast toolbar present |
| Sounding canvas with no profile | explicit `NO SOUNDING PROFILE` caption drawn (source-level) |

## 4. Screenshots

`docs/phase21c-screenshots/`

| File | Contents |
|---|---|
| `phase21c-01-menu-simplified.png` | the re-grouped drawer: 4 groups, 15 items |
| `phase21c-02-settings-severe.png` | Settings → Severe Weather: links, no duplicated switches |
| `phase21c-03-drawer-mesoai.png` | MesoAI open on a Radar workspace (previously a dead button) |
| `phase21c-04-broadcast-mode.png` | broadcast mode with operator chrome removed |

## 5. Not verified here

- The auto-retract header, translucent header, scale-strip relocation and
  broadcast lower-third are recommendations (Top-Heavy UI Assessment,
  Broadcast Mode Audit §3), not implementations.
- Deleting the 16 orphaned components is deferred (Dead Feature Report §2).
- Broadcast mode's remaining chrome work (auto-closing panels, complete type
  scale) is planned, not built.