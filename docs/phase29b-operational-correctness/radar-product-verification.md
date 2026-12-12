# Phase 29B Radar Product Verification (continued)

Re-verified live this phase (KLZK, prod server):

| Product | Class | Evidence |
|---|---|---|
| SRV (super_res_vel) | **WORKING** | Frames 200; tile 49,544B at z7 KLZK; custom palette now applies (29A fix, byte-diff verified) |
| Max Reflectivity | **WORKING (derived)** | Browser: switches product, REF frames fetched, canvas composite, no tile error (29A) |
| Tilt workflows | **WORKING** | sr_ref tilts 0.5/0.9/1.3/1.8/2.4 → HTTP 200 with distinct bytes per tilt (29A probe, unchanged code paths); unsupported tilt/product combos return honest DATA UNAVAILABLE from frames route |
| Base REF/VEL | **WORKING (restored in 29A)** | Recursion fix verified: ref frames 200 (12-scan loop), vel 200 |

No new product defects found this phase beyond those already fixed
in 29A (palette renderer, IEM recursion). Velocity coloring note:
built-in velocity rendering remains the continuous Nyquist-scaled
`velocityColor` (not the quantized VELOCITY table) — by design since
Phase 18C; custom palettes now override via `colorFromPalette` in
native m/s units.
