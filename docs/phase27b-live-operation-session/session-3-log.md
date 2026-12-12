# Phase 27B Live Session 3 (Phase 28A Live Weather Polish)

Continued live operation on the Phase 28 overlay build during active
weather (Houston/Galveston marine warning, KJGX velocity scan,
SPC outlooks). Logged verbatim; only logged items fixed.

| # | Verbatim log | Disposition |
|---|---|---|
| A1 | "Why do I have to click 'Show details' to read the warning I just clicked?" Details opened collapsed to metadata behind a button. | **FIXED** — `AlertDetailsPanel` defaults `fullAlertOpen=true` and re-opens on every new selection (`useEffect` on `alert.id`). Hide button remains. |
| A2 | "Where are the hazard controls?" Tornado/Wind/Hail buttons existed only inside the collapsed-by-default card; Day buttons live in the Outlooks header toolbar. | **FIXED** — hazard pills moved to the Outlooks header toolbar next to Day pills (`data-spc-hazard` in `app/page.tsx`), visible without expanding anything; card copy removed (no duplicate). |
| A3 | Lightning chip wraps to a full-width two-line bar across the map bottom. | **FIXED** — chip text single-line truncate with full text in `title`. |
| A4 | Hodograph dense scribble + indices below fold (from session 1, re-confirmed). | LOGGED only — real dense RAOB winds; no cosmetic rework bundled. |
| A5 | Header overlay at portrait widths wraps pills over map top (measured nav h178 at 510px). | LOGGED — transparent gaps show weather between pills; single-row scroll applies within pill groups. Example: Houston coast labels (Shell Lake, Sabine Pass) readable; station plots dense near coast (logged). |

| A6 | "Why is the app showing yesterday's version?" During verification, the browser (service-worker controlled) ran the previous build's JS after a server restart — new hazard buttons absent until a hard reload. Root cause: `public/service-worker.js` cache name was a static `v1` never bumped across deploys, so no SW update ever fired and the offline `'/'` fallback could serve the old shell. **FIXED** — cache bumped to `mesovortexwx-shell-v2` (activate deletes v1 caches). |
| A4b | Lightning chip still wrapping full-width at 510px despite max-w (34rem > viewport). | **FIXED** — text span single-line truncate + full text in `title`. |

Worked without friction this session: search → KTLX jump, warning →
KHGX site switch, sounding observed+forecast with trust chips,
SPC categorical render + chip stack (no overlap, Phase 27B fix held),
Fast Scan quick toggle (Phase 27B fix held).

## Verification
typecheck / test:verify / build + live re-tests recorded in
`verification.md` (session-3 section).
