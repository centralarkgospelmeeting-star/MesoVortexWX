# Phase 16 GLM Report

## Scope

Determine source and availability for:

- flashes
- density
- extent density

## Source Assessment

### Raw GLM archive

- Verified source: NOAA GOES AWS S3
- Product: `GLM-L2-LCFA`
- Verified example:
  - `s3://noaa-goes19/GLM-L2-LCFA/2026/338/04/OR_GLM-L2-LCFA_G19_s20263380400000_e20263380400200_c20263380400214.nc`
- App route:
  - `/api/satellite/history?bird=goes-east&product=GLM-L2-LCFA`
- App lightning route:
  - `/api/lightning/glm?minutes=5`

### Runtime

`app/api/lightning/glm` depends on a verified local GLM parser runtime. That runtime is absent in this deployment, so the route returns:

```json
{
  "available": false,
  "reason": "DATA UNAVAILABLE - GLM parser/runtime not available"
}
```

No flash points are returned or fabricated.

## Capability Status

| Capability | Status |
|---|---|
| GLM raw archive source | **WORKING** |
| GLM archive inventory listing | **WORKING** |
| GLM archive timestamps | **WORKING** |
| App GLM flash points | **UNAVAILABLE** |
| App GLM flashes/minute | **UNAVAILABLE** |
| App GLM density descriptor | **UNAVAILABLE** |
| App GLM extent descriptor | **UNAVAILABLE** |
| Official GOES Flash Extent Density | **UNAVAILABLE** |

## Honesty Boundaries

- `lib/lightning/glm-metrics.ts` derives descriptors only from real flash points already present in the upstream payload.
- It is explicitly not the official GOES FED product.
- It cannot classify cloud-to-ground versus intra-cloud flashes.
- If the verified runtime is restored, density/extent metrics would be app-derived descriptors, not official GLM products.
- No synthetic flash, density, or FED value is offered while the runtime is absent.

## Archive Verification

Live app history route with GLM-L2-LCFA returned:

- `available: true`
- 8 listed objects for the current UTC hour
- prefix `GLM-L2-LCFA/2026/338/04`
- range `2026-12-04T04:00:00.000Z` → `2026-12-04T04:02:20.000Z`
- real object sizes such as `313555` bytes

That verifies archive availability, not app flash rendering.