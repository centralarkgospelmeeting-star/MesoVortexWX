# Next.js Build Safety Rule

## Rule

Never run:

- `rm -rf .next`
- `next build` / `npm run build`

while either of these is running against the same repository:

- `next dev` / `npm run dev`
- `next start` / `npm run start`

Violating this sequence can leave `.next` in a partially written state. The symptom is usually:

```text
Cannot find module './####.js'
```

where `####` is a generated webpack chunk id.

## Required Sequence

1. Stop all Next.js processes for this repository.
2. Remove `.next`.
3. Build.
4. Start the dev server.

Expanded command order:

```bash
# 1. Stop Next.js processes for this repository
# 2. Clean old output
rm -rf .next

# 3. Build
npm run build

# 4. Start dev
npm run dev
```

## Why

`next dev`, `next start`, and `next build` share `.next` output. Running a clean/build operation while a server is still reading or serving that directory can create a webpack chunk mismatch. The error may appear unrelated to the route/page you are testing because the failure can surface while loading the shared webpack runtime.

## Related

- `docs/tropical-route-webpack-error-investigation.md`
- `scripts/test-tropical-route-webpack.mjs`