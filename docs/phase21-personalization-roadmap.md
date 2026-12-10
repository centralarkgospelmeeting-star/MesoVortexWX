# Phase 21 — Personalization Roadmap

Part 7. Roadmap only. **No account system is built, and none of the items below
is implemented.** Each item names the mechanism that already exists in the
codebase, so Phase 1 is a plumbing exercise rather than a new subsystem.

## 1. What already exists (the substrate)

MesoVortexWX already persists operator state client-side:

| Storage | Key | Contents |
|---|---|---|
| Preferences | `mesovortex_preferences_v1` | product, tilt, site, palette, opacity, smoothing, clutter floor, radar fade, overlay booleans, units, map, model selection, workspace/panel |
| Expert pane layout | `mesovortex_expert_panes_v1` | per-pane mode, product, tilt, site, satellite, model, field, opacity, outlook |
| Alert settings | alert settings blob | per-type show/notify/voice/colour, profiles, speech |
| Overlay profiles | `mesovortex_overlay_profiles_v1` | per-mode profile fields |
| Workspace panels | `mesovortex_workspace_panels_v1` | per-mode panel visibility |
| Settings section | `mesovortex_settings_section_v1` | remembered section |
| Radar favourites | `mesovortex_radar_favorites_v1` | favourite products |

That is already a *settings object*. Phase 1 is therefore export/import of that
object, not a new persistence layer.

## 2. Phase 1 — local personalization (no account)

### 1.1 Export / Import Settings

- **Export:** serialise the five blobs above into one versioned JSON document
  (`mesovortex-settings-v1`) and download it. Include a `schemaVersion`, an
  `exportedAt` timestamp, and the app version.
- **Import:** validate strictly against the same validators the load path
  already uses (`DEFAULT_PREFS` coercion, `loadExpertPanes` defensive load,
  `normalizeOverlayProfiles`). Reject a document whose `schemaVersion` is
  unknown rather than importing partial state; report which blobs were applied
  and which fell back to defaults.
- **Honesty:** imported values that a build does not support (a product removed
  from the capability matrix, a pane mode that no longer exists) are reported as
  skipped, never silently coerced into a working-looking default.
- **Where it lives:** Settings → Display & Map, or its own "Profiles" section,
  never the radar workspaces.

### 1.2 Workspace Profiles

A profile is the saved combination an operator actually uses, not a single
setting:

- Radar Workspace state (product, tilt, palette, opacity, smoothing, clutter
  floor, radar fade, overlay set, color-table choice).
- Expert pane layout (pane count, each pane's mode/product/tilt/site/model/
  outlook, addressed pane).
- Panel and overlay profile set.
- Alert posture (which alert types notify vs are silent).

Named profiles are stored next to the existing blobs, one document per profile
plus an `active` pointer. Switching profiles must be a single, atomic swap so
the operator is never in a half-applied state; a failed load leaves the previous
profile active.

Candidate profile names to ship as presets (each defined by existing verified
state, no invented data):

| Profile | Contents |
|---|---|
| Severe Weather | super-resolution reflectivity + velocity panes, warnings/watches/spotters on, storm tracks on, clutter filter on |
| Flooding | QPE products, counties on, observations on, range rings on |
| Winter | radar + model panes, observations on, km/h |
| Tropical | satellite + hurricanes on, tropical outlook product |
| Broadcast | presenter-mode chrome with the current map state (deliberately not a weather preference) |

### 1.3 Shared Profiles

- Export a profile as a **share code** (compressed base64 of the profile JSON)
  or a `.mvxprofile` file, and paste/import one. No server round-trip.
- The importer shows a read-only summary of what the profile changes before the
  operator applies it, and names the profile's author-provided title only —
  there is no verified identity attached to it.
- Cap the import surface to settings only: a shared profile can never carry
  credentials, tokens, or alert audio files.

## 3. Phase 2 — sign-in and sync (design only)

Required before any of this is built: a written account model, a privacy
statement, and a decision about whether sync is opt-in per-profile or global.
Sign-in also changes the threat model — a sync endpoint receives operator
locations and alert postures — so it needs its own review before Phase 2
starts.

| Item | Mechanism | Constraint |
|---|---|---|
| Sign-In | a provider-backed session; no password storage in this repo | optional — the app must remain fully usable signed out |
| Cloud Sync | upload the settings document; sync on conflict by last-writer-wins per blob, with a visible "local copy newer" notice | never block the UI on network; on failure, keep local state and say so |
| Cross-Device Workspaces | the same profile document, applied to the pane layout on the other device | pane count is device-dependent (4 panes need a wide viewport); sync the profile, clamp the layout to what the device can render |
| Preferences Sync | the same as cloud sync scoped to preferences | must not silently flip a radar's product under an operator mid-warning |

## 4. Non-goals

- No accounts in Phase 21 (explicitly out of scope).
- No telemetry, and no sync of history, HSI records, or alert acknowledgements —
  those are operational data, not preferences.
- No per-operator data on the server: the roadmap assumes a single settings
  document per account, and nothing else.