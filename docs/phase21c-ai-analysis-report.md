# Phase 21C — AI Analysis (MesoAI) Report

Part 5. User: "appears inactive." Verified.

## 1. Classification: **PARTIAL** — was **de facto UNAVAILABLE on the radar workspace**

| Layer | Status | Evidence |
|---|---|---|
| Analysis engine | **WORKING** | `app/api/mesoai/analyze/route.ts` fans out to 8 upstream feeds with `Promise.allSettled` (`:96-107`), runs `runDetections` (`:162`), renders through `renderAnalysis` (`:174`) |
| Deterministic renderer | **WORKING** | `lib/mesoai/local-renderer.ts` — used when the optional model is not configured |
| Optional Qwen model | **UNAVAILABLE in this deployment** | `lib/mesoai/qwen-adapter.ts:17-23` — requires `MESOAI_ENABLED=1` **and** `MESOAI_BASE_URL`; the panel shows which renderer produced the text (`MesoAIPanel.tsx:184`), so the model-free path is honest |
| The drawer button | **DEAD in 3 of 4 workspace modes** | mount was `open={mesoaiOpen && workspacePanels[overlayMode].mesoai}` and `DEFAULT_WORKSPACE_PANELS` (radar/satellite/broadcast) all set `mesoai: false` |
| Persistence of results | **BROKEN** | `useEffect` at `app/page.tsx:998-1009` force-closed MesoAI whenever any panel or the alert rail opened |

## 2. Why it "appears inactive"

On a Radar, Satellite or Broadcast workspace the drawer button toggled its own
label ("Show MesoAI Analysis" ⇄ "Hide MesoAI Analysis") and nothing rendered.
The only ways to see it were Settings → Workspaces & Tools, or switching to the
Models/Outlooks tab. And when the operator *did* get it open, opening the alert
list or any panel silently discarded the analysis they were reading.

## 3. Corrected this phase (measured live)

- Removed the workspace-profile gate from the MesoAI, Toolbox and HSI mounts.
  The profile still gates **map layers** (its actual job) and is still
  configurable in Settings.
- Removed the force-close effects; MesoAI now stays until explicitly closed.

Live verification (production build, headless):

```
"Show MesoAI Analysis" clicked on a Radar workspace  → [data-mesoai-panel] present
then opening the Surface panel                     → MesoAI still present
"Show Forecaster Toolbox" clicked on a Radar workspace → toolbox rendered
"Show Hazard Severity Index (HSI)" clicked          → [data-hsi-panel] present
```

## 4. Remaining, honestly reported

- **Latency.** A full analysis POST took **> 110 s** in this deployment and
  blocked the whole server process while it ran (the same synchronous Level II
  decode measured in Phase 21B). It is not "inactive" — it is slow. The 95 s
  client timeout and the "Reading verified sources…" state are correct, but the
  blocking decode must move off the request thread (Phase 21B, Level II Cache
  Report §5) before this panel can feel alive.
- **No dead controls remain inside the panel**: network failure shows the error,
  the empty watcher says "No new time-bounded summaries", feedback/outcome buttons
  report their own failures, and the disclaimer footer is always present.