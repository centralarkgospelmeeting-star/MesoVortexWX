# Phase 23 — Flash Flood Event Workflow Audit

Scenario: Flash Flood Warnings, WPC Excessive Rainfall Outlook (ERO) overlays,
heavy rainfall, QPE workflows.

## Feed readiness (measured)

| Feed | Result | Note |
| --- | --- | --- |
| WPC ERO | **200, 31 ms, 1 feature** | the outlook polygon service is live |
| Flash Flood Warning polygons | active Flood Advisory/Warning present (3 warning polygons nationally) | `02-active-alerts.png` |
| MRMS QPE tile (`qpe_1h`) | **200, 2,343 ms, image/png** | the rainfall grid renders |
| MRMS AWS index | **200, 277 ms** | source inventory is reachable |
| Lightning (heavy-rain core proxy) | **UNAVAILABLE** (`GLM interpreter not available`) | `07-lightning-workspace.png` |
| County boundaries / range rings | available as Settings toggles (`settings-section-flooding`) | code |

## Workflow

1. Warning click → the warning polygon and radar jump work (1,276 ms measured).
2. ERO: the `Outlooks` surface carries ERO as an outlook product (opened in
   3,478 ms in the timing run); the QPE products are reachable from the Radar
   Workspace section `color-tables` via Settings → Flooding → "QPE products".
3. Rainfall intensity on screen: QPE renders a real national grid, so
   accumulated/heavy rainfall over a basin *is* available.

## Usability findings

1. **Flood controls live behind two hops.** Settings → Flooding exposes "QPE
   products", "Basin tools", counties, range rings and the lightning proxy, and
   the Forecast-flooding path requires knowing that QPE lives in the Radar
   Workspace's color-table section. Everything is reachable, but nothing is
   labelled "Excessive Rainfall Outlook" from the flood section — the ERO link
   is in the Outlooks workspace. **P1 friction.**
2. **The lightning proxy for rain cores is gone** because the GLM feed is
   unavailable, so the "heavy-rain cores" reading aid is inert during the exact
   event it was meant for. **P1.**
3. **No basin rainfall totals in the panel itself.** Basin tools exist as a
   Toolbox surface, but measured basin accumulation totals per polygon are not
   presented on the map during this audit. **P1.**

## Verdict

**PARTIAL.** The raw ingredients (ERO polygon, QPE grid, warning polygons) are
live and fast, but the flood workflow needs the operator to assemble them across
Settings, the Radar Workspace and Outlooks.