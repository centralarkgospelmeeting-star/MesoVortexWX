# Phase 16 True Color Report

## Conclusion

GOES ABI True Color is **UNAVAILABLE** in MesoVortexWX.

No verified real True Color XYZ tile product was found. The application does not rename GeoColor as True Color and does not display the IEM placeholder as real imagery.

## Evidence

IEM `tile.py` probes on 2026-12-04 returned the same image for every tested layer:

- `goes_east_conus_true_color`
- `goes_west_conus_true_color`
- `goes_east_fulldisk_true_color`
- `goes_east_mesoscale-1_true_color`

All sampled requests returned HTTP 200 `image/png`, but every response was the identical `20229`-byte PNG. A reachable URL that always returns the same placeholder is not a verified product.

NASA GIBS capabilities list verified GOES products:

- `GOES-East_ABI_GeoColor`
- `GOES-West_ABI_GeoColor`

GIBS does **not** list a GOES ABI True Color layer.

## Tile Request/Projection Investigation

- IEM tile template is XYZ: `{z}/{x}/{y}`.
- IEM response content is a static placeholder, not a projection/rendering bug.
- The app now marks True Color unavailable before emitting a tile URL.
- No Albers/Mercator projection workaround can recover imagery that the source does not provide.

## Status

| Capability | Status |
|---|---|
| True Color tile requests | **UNAVAILABLE** |
| True Color rendering | **UNAVAILABLE** |
| Verified alternative | GeoColor is **PARTIAL**, but it is not True Color |
| Placeholder suppression | **WORKING** |

## Screenshot

- `docs/phase16-satellite-screenshots/phase16-after-true-color-data-unavailable.jpeg`

The screenshot shows the app presenting the honest `DATA UNAVAILABLE` reason rather than placeholder imagery.