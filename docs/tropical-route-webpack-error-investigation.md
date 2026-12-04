# Tropical Route Webpack Module Error Investigation

## Symptom

Runtime error:

```text
Cannot find module './9161.js'

Require stack:

.next/server/webpack-runtime.js
.next/server/app/api/tropical/cyclones/route.js
```

Observed while a Next.js dev server was running after `.next` was removed/rewritten by a separate build.

## Root Cause

**Webpack chunk mismatch from stale/partial `.next` build output.** The error was not caused by the tropical route source or a missing npm dependency.

Evidence:

- `app/api/tropical/cyclones/route.ts` is self-contained. It imports only `NextResponse` from `next/server` and has no dynamic imports, lazy imports, CommonJS `require`, local imports, or reference to chunk `9161`.
- After the incident, the route bundle reported different missing chunk ids over time (`9161.js`, `9379.js`) across page/API requests. A static broken import would consistently reference the same source module.
- Missing `9161.js` belongs to generated webpack chunk output. In the failing environment, `.next` was being written/removed while another Next server process was still serving requests, so the directory could be observed in a partially written state.
- A clean rebuild produced a tropical route bundle that requires only `9379.js` and `4833.js`, and both files exist. No `9161` reference remains in the route bundle.

Secondary factor:

- The error stack can list `.next/server/app/api/tropical/cyclones/route.js` in `requireStack` while the underlying failing bundle is `_document.js` or `app/page.js`. That misleading `requireStack` made the route look like the failing source owner even though the route bundle itself was not the sole source of the chunk request.

## Affected Files

- Runtime build artifacts only:
  - `.next/server/webpack-runtime.js`
  - `.next/server/app/api/tropical/cyclones/route.js`
  - `.next/server/chunks/9161.js` (missing during the incident)
- Source inspected and found unaffected:
  - `app/api/tropical/cyclones/route.ts`
- No change to `package.json` dependencies or `package-lock.json` was required.

## Required Fix

Do not run a clean build or `next build` while `next dev`/`next start` is running against the same `.next` directory.

Required operational sequence:

1. Stop all Next dev/prod server processes for this project.
2. `rm -rf .next`
3. `npm install`
4. `npm run typecheck`
5. `npm run test:verify`
6. `npm run build`
7. `npm run dev`

No generated chunk file should be hand-created, and no local import should be added to the tropical route solely to satisfy this error.

## Additional Guard

Added `scripts/test-tropical-route-webpack.mjs` and included it in `npm run test:verify`.

It verifies that:

- `app/api/tropical/cyclones/route.ts` remains self-contained.
- The route contains no dynamic import, CommonJS require, local import, or hard-coded chunk id.
- When production trace output exists, every chunk referenced by the built tropical route exists under `.next/server/chunks`.

If `.next` is currently dev output without `route.js.nft.json`, the trace portion is skipped.

## Verification Performed

Clean sequence performed:

- `rm -rf .next`
- `npm install`
- `npm run typecheck`: PASS
- `npm run test:verify`: PASS
- `npm run build`: PASS
- `npm run dev`: PASS

Runtime check:

- `http://localhost:3000/api/tropical/cyclones` returned `HTTP 200`
- Response body returned valid JSON with:
  - `available: true`
  - real source name: `NOAA/NWS National Hurricane Center & Central Pacific Hurricane Center`
  - `storms: []`
- Dev log contained no `Cannot find module './9161.js'` and no `9161` chunk error.

## Determination Against Candidate Causes

- **Stale `.next` cache**: Yes — primary cause.
- **Missing dependency**: No — `npm install` succeeded and no package change was needed.
- **Broken import**: No — route source remained a self-contained `next/server` route.
- **Deleted file**: No generated source file was deleted by the user; the missing file was a build artifact.
- **Webpack chunk mismatch**: Yes — runtime artifact/current bundle mismatch.