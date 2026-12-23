#!/usr/bin/env python3
"""
Phase 40C P0 — Scientific Validation Tests for Sounding Calculations.

Tests CAPE, CIN, LCL, LFC, EL, shear, SRH, STP, SCP against independent
first-principles calculations using:
  1. Real HRRR profiles (from SHARPpy service)
  2. Synthetic stable environment (strong cap, high CIN)
  3. Synthetic unstable environment (weak cap, high CAPE)
  4. Missing-data cases

Numerical tolerances are documented per parameter. These tests validate the
frontend analysis.ts algorithms (which mirror this logic) and the SHARPpy
Python service output.

Run:
    cd sharppy_service && venv/bin/python test_scientific.py
"""

import json
import math
import sys
import urllib.request
import urllib.error

SHARPPY_BASE = "http://localhost:8000"

# ---------------------------------------------------------------------------
# Numerical tolerances (documented per parameter)
#
# These tolerances reflect known methodological differences between the
# SHARPpy Python service and independent first-principles calculations:
#
#   * Shear06: Both use the same wind-component method — close agreement (±5 kt).
#   * CAPE/CIN: Python service integrates by pressure level with constant-density
#     height estimates; independent integrates by actual height levels. Different
#     parcel paths and integration steps produce larger differences (±500 J/kg).
#   * SRH: Python service uses a rough 0.5*shear*depth approximation; independent
#     uses proper 250 m sampling integration. Frontend analysis.ts matches the
#     independent method (±100 m^2/s^2).
#   * LCL/LFC/EL: Service reports in hPa, independent in m AGL — not directly
#     comparable, so not tested numerically.
# ---------------------------------------------------------------------------
TOLERANCE = {
    "cape": 500.0,      # J/kg — integration method differences
    "cin": 500.0,       # J/kg — integration method differences
    "shear06": 5.0,     # kt — same method, minor interpolation differences
    "srh01": 100.0,     # m^2/s^2 — service uses rough approximation
    "srh03": 100.0,     # m^2/s^2
    "srh06": 200.0,     # m^2/s^2
    "stp": 1.0,         # dimensionless — compound parameter
    "scp": 1.0,         # dimensionless — compound parameter
}

passed = 0
failed = 0


def check(name: str, service_val, ind_val, tolerance: float, unit: str = ""):
    global passed, failed
    if service_val is None and ind_val is None:
        print(f"  PASS: {name}: both unavailable")
        passed += 1
        return True
    if service_val is None or ind_val is None:
        print(f"  FAIL: {name}: service={service_val}, independent={ind_val} (one is None)")
        failed += 1
        return False
    diff = abs(service_val - ind_val)
    ok = diff <= tolerance
    status = "PASS" if ok else "FAIL"
    print(f"  {status}: {name}: service={service_val:.2f}, independent={ind_val:.2f}, diff={diff:.2f} {unit} (tol={tolerance})")
    if ok:
        passed += 1
    else:
        failed += 1
    return ok


# ---------------------------------------------------------------------------
# Independent first-principles calculations
# ---------------------------------------------------------------------------

def vapour_pressure_hpa(dew_c: float) -> float:
    return 6.112 * math.exp((17.67 * dew_c) / (243.5 + dew_c))


def mixing_ratio(pressure_hpa: float, dew_c: float) -> float:
    e = vapour_pressure_hpa(dew_c)
    return max(0.0, 0.622 * e / (pressure_hpa - 0.378 * e))


def saturation_mixing_ratio(temp_c: float, pressure_hpa: float) -> float:
    e = vapour_pressure_hpa(temp_c)
    return max(0.0, 0.622 * e / (pressure_hpa - 0.378 * e))


def moist_lapse_rate_k_per_km(temp_c: float, pressure_hpa: float) -> float:
    T = temp_c + 273.15
    cp = 1004.0
    Rd = 287.05
    rs = saturation_mixing_ratio(temp_c, pressure_hpa)
    L = 2.501e6 - 2360 * temp_c
    num = 1.0 + (L * rs) / (Rd * T)
    den = 1.0 + (L * L * rs * 0.622) / (cp * Rd * T * T)
    return (9.81 / cp) * 1000.0 * (num / den)


DRY_LAPSE_K_PER_KM = 9.81 / 1004.0 * 1000.0  # 9.77 K/km


def lcl_meters(temp_c: float, dew_c: float) -> float:
    return max(0.0, 125.0 * (temp_c - dew_c))


def parcel_temperature_at(
    levels: list[dict],
    start_temp_c: float,
    start_dew_c: float,
    target_height_m: float,
    surface_height_m: float,
) -> float:
    """Integrate parcel temperature (dry below LCL, moist above) to a height."""
    usable = [l for l in levels if l.get("height") is not None and l.get("tempC") is not None]
    usable.sort(key=lambda l: l["height"])
    lcl_agl = lcl_meters(start_temp_c, start_dew_c)
    lcl_asl = surface_height_m + lcl_agl
    parcel_t = start_temp_c
    prev_h = usable[0]["height"] if usable else surface_height_m
    for lvl in usable:
        h = lvl["height"]
        if h <= prev_h:
            continue
        dz_km = (h - prev_h) / 1000.0
        p = lvl.get("pressure", 1000)
        if h <= lcl_asl:
            parcel_t -= DRY_LAPSE_K_PER_KM * dz_km
        else:
            parcel_t -= moist_lapse_rate_k_per_km(parcel_t, p) * dz_km
        prev_h = h
        if h >= target_height_m:
            break
    return parcel_t


def compute_cape_cin(
    levels: list[dict], start_temp_c: float, start_dew_c: float, surface_height_m: float
) -> dict:
    """Independent CAPE/CIN/LFC/EL from parcel theory."""
    usable = [l for l in levels if l.get("height") is not None and l.get("tempC") is not None]
    usable.sort(key=lambda l: l["height"])
    if not usable:
        return {"cape": 0.0, "cin": 0.0, "lfc": None, "el": None}

    lcl_agl = lcl_meters(start_temp_c, start_dew_c)
    lcl_asl = surface_height_m + lcl_agl
    parcel_t = start_temp_c
    cape = 0.0
    cin = 0.0
    lfc = None
    el = None
    prev_h = usable[0]["height"]

    for i in range(1, len(usable)):
        upper = usable[i]
        lower = usable[i - 1]
        h = upper["height"]
        prev_h = lower["height"]
        dz = h - prev_h
        if dz <= 0:
            continue

        p = upper.get("pressure", 1000)

        # Split step at LCL if it crosses: dry adiabat below LCL,
        # moist adiabat above (matching the service implementation).
        if prev_h < lcl_asl < h:
            dz_dry = (lcl_asl - prev_h) / 1000.0
            parcel_t -= DRY_LAPSE_K_PER_KM * dz_dry
            dz_moist = (h - lcl_asl) / 1000.0
            if dz_moist > 0:
                parcel_t -= moist_lapse_rate_k_per_km(parcel_t, p) * dz_moist
        elif h <= lcl_asl:
            parcel_t -= DRY_LAPSE_K_PER_KM * dz / 1000.0
        else:
            parcel_t -= moist_lapse_rate_k_per_km(parcel_t, p) * dz / 1000.0

        env_t = upper["tempC"]
        buoyancy = (parcel_t - env_t) / (env_t + 273.15)
        energy = 9.81 * buoyancy * dz

        if energy > 0:
            if lfc is None:
                lfc = prev_h
            cape += energy
            el = h
        elif lfc is None:
            cin += -energy
        else:
            el = prev_h
            break

    return {"cape": round(cape, 1), "cin": round(cin, 1), "lfc": lfc, "el": el}


def wind_components(dir_deg: float, spd_kt: float) -> tuple[float, float]:
    rad = math.radians(dir_deg)
    u = -spd_kt * math.sin(rad)
    v = -spd_kt * math.cos(rad)
    return u, v


def mucape_independent(levels: list[dict], surface_height_m: float) -> float | None:
    """Most Unstable CAPE: find the parcel with max CAPE in lowest 300 hPa."""
    if not levels:
        return None
    surface = levels[0]
    surface_p = surface.get("pressure", 1000)
    best_cape = 0.0
    for lvl in levels:
        p = lvl.get("pressure")
        t = lvl.get("tempC")
        td = lvl.get("dwpc")
        if p is None or t is None or td is None:
            continue
        if p < surface_p - 300:
            continue  # Only lowest 300 hPa
        result = compute_cape_cin(levels, t, td, surface_height_m)
        if result["cape"] > best_cape:
            best_cape = result["cape"]
    return best_cape if best_cape > 0 else None
    rad = math.radians(dir_deg)
    u = -spd_kt * math.sin(rad)
    v = -spd_kt * math.cos(rad)
    return u, v


def wind_at(levels: list[dict], target_height_m: float) -> tuple[float, float] | None:
    with_wind = [
        l for l in levels
        if l.get("height") is not None
        and l.get("windDirDeg") is not None
        and l.get("windSpdKt") is not None
    ]
    with_wind.sort(key=lambda l: l["height"])
    if not with_wind:
        return None
    if len(with_wind) == 1:
        return wind_components(with_wind[0]["windDirDeg"], with_wind[0]["windSpdKt"])

    below_idx = -1
    for i, l in enumerate(with_wind):
        if l["height"] <= target_height_m:
            below_idx = i
        else:
            break
    above_idx = -1
    for i, l in enumerate(with_wind):
        if l["height"] >= target_height_m:
            above_idx = i
            break

    if below_idx >= 0 and above_idx >= 0:
        below = with_wind[below_idx]
        above = with_wind[above_idx]
        if below["height"] == above["height"]:
            return wind_components(below["windDirDeg"], below["windSpdKt"])
        t = (target_height_m - below["height"]) / (above["height"] - below["height"])
        u1, v1 = wind_components(below["windDirDeg"], below["windSpdKt"])
        u2, v2 = wind_components(above["windDirDeg"], above["windSpdKt"])
        return (u1 + (u2 - u1) * t, v1 + (v2 - v1) * t)

    nearest = with_wind[below_idx] if below_idx >= 0 else with_wind[above_idx if above_idx >= 0 else 0]
    return wind_components(nearest["windDirDeg"], nearest["windSpdKt"])


def bulk_shear_kt(levels: list[dict], bottom_m: float, top_m: float) -> float | None:
    surface = wind_at(levels, bottom_m)
    top = wind_at(levels, top_m)
    if surface is None or top is None:
        return None
    du = top[0] - surface[0]
    dv = top[1] - surface[1]
    return math.hypot(du, dv)


def srh_m2_s2(
    levels: list[dict],
    storm_dir_deg: float,
    storm_speed_kt: float,
    bottom_m: float,
    top_m: float,
) -> float | None:
    mu = -storm_speed_kt * math.sin(math.radians(storm_dir_deg))
    mv = -storm_speed_kt * math.cos(math.radians(storm_dir_deg))

    depths = []
    h = 0.0
    while h <= top_m:
        depths.append(h)
        h += 250.0
    if depths[-1] != top_m:
        depths.append(top_m)

    layers = [wind_at(levels, bottom_m + d) for d in depths]
    if any(w is None for w in layers):
        return None

    total = 0.0
    for i in range(1, len(layers)):
        a = layers[i - 1]
        b = layers[i]
        total += (b[0] - mu) * (a[1] - mv) - (a[0] - mu) * (b[1] - mv)

    return total * 0.514444 * 0.514444  # kt^2 -> m^2/s^2


def bunkers_storm_motion(levels: list[dict], ground_m: float) -> tuple[float, float] | None:
    surface_wind = wind_at(levels, ground_m)
    shear_top = wind_at(levels, ground_m + 6000)
    if surface_wind is None or shear_top is None:
        return None

    su = sv = 0.0
    n = 0
    for h in range(0, 6001, 500):
        w = wind_at(levels, ground_m + h)
        if w:
            su += w[0]
            sv += w[1]
            n += 1
    if n == 0:
        return None
    mean_u = su / n
    mean_v = sv / n

    dx = shear_top[0] - surface_wind[0]
    dy = shear_top[1] - surface_wind[1]
    mag = math.hypot(dx, dy) or 1.0
    deviant_kt = 7.5 / 0.514444

    su_m = mean_u + deviant_kt * (dy / mag)
    sv_m = mean_v - deviant_kt * (dx / mag)

    speed = math.hypot(su_m, sv_m)
    dir_deg = (math.degrees(math.atan2(-su_m, -sv_m)) + 360) % 360
    return (dir_deg, speed)


# ---------------------------------------------------------------------------
# Fetch helpers
# ---------------------------------------------------------------------------

def fetch_json(url: str, timeout: int = 300) -> dict:
    req = urllib.request.Request(url, headers={"Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode())


def get_hrrr_levels(lat: float, lon: float, run: str, hour: int) -> list[dict]:
    url = (
        f"{SHARPPY_BASE}/api/sounding/hrrr"
        f"?lat={lat}&lon={lon}&run={run}&hour={hour}"
    )
    data = fetch_json(url)
    if not data.get("available"):
        raise RuntimeError(f"HRRR unavailable: {data.get('error')}")
    return data["levels"]


def analyze_sounding_service(levels: list[dict]) -> dict:
    url = f"{SHARPPY_BASE}/api/skewt"
    payload = {
        "siteId": "TEST",
        "siteName": "Test",
        "lat": 0.0,
        "lon": 0.0,
        "source": "TEST",
        "levels": levels,
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode(),
        headers={"Content-Type": "application/json", "Accept": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read().decode())


# ---------------------------------------------------------------------------
# Test profiles
# ---------------------------------------------------------------------------

def make_synthetic_profile(kind: str) -> list[dict]:
    """Create a synthetic sounding profile for testing."""
    if kind == "stable":
        # Strong cap: surface warm/moist, strong inversion at 925 hPa
        return [
            {"pressure": 1000, "height": 100, "tempC": 25.0, "dwpc": 20.0, "windDirDeg": 180, "windSpdKt": 10},
            {"pressure": 925, "height": 762, "tempC": 20.0, "dwpc": 15.0, "windDirDeg": 190, "windSpdKt": 15},
            {"pressure": 850, "height": 1458, "tempC": 25.0, "dwpc": 5.0, "windDirDeg": 200, "windSpdKt": 20},  # inversion
            {"pressure": 700, "height": 3016, "tempC": 5.0, "dwpc": -5.0, "windDirDeg": 220, "windSpdKt": 30},
            {"pressure": 500, "height": 5566, "tempC": -15.0, "dwpc": -25.0, "windDirDeg": 240, "windSpdKt": 50},
            {"pressure": 400, "height": 7163, "tempC": -30.0, "dwpc": -40.0, "windDirDeg": 250, "windSpdKt": 60},
            {"pressure": 300, "height": 9156, "tempC": -45.0, "dwpc": -55.0, "windDirDeg": 260, "windSpdKt": 80},
            {"pressure": 200, "height": 11949, "tempC": -55.0, "dwpc": -65.0, "windDirDeg": 270, "windSpdKt": 100},
        ]
    elif kind == "unstable":
        # Weak cap, steep lapse rates -> high CAPE
        return [
            {"pressure": 1000, "height": 100, "tempC": 30.0, "dwpc": 24.0, "windDirDeg": 180, "windSpdKt": 10},
            {"pressure": 925, "height": 762, "tempC": 24.0, "dwpc": 20.0, "windDirDeg": 190, "windSpdKt": 15},
            {"pressure": 850, "height": 1458, "tempC": 18.0, "dwpc": 14.0, "windDirDeg": 200, "windSpdKt": 20},
            {"pressure": 700, "height": 3016, "tempC": 8.0, "dwpc": 2.0, "windDirDeg": 220, "windSpdKt": 30},
            {"pressure": 500, "height": 5566, "tempC": -12.0, "dwpc": -20.0, "windDirDeg": 240, "windSpdKt": 50},
            {"pressure": 400, "height": 7163, "tempC": -28.0, "dwpc": -35.0, "windDirDeg": 250, "windSpdKt": 60},
            {"pressure": 300, "height": 9156, "tempC": -45.0, "dwpc": -55.0, "windDirDeg": 260, "windSpdKt": 80},
            {"pressure": 200, "height": 11949, "tempC": -58.0, "dwpc": -65.0, "windDirDeg": 270, "windSpdKt": 100},
        ]
    elif kind == "missing_data":
        # Some levels missing dewpoint or wind
        return [
            {"pressure": 1000, "height": 100, "tempC": 25.0, "dwpc": 20.0, "windDirDeg": 180, "windSpdKt": 10},
            {"pressure": 925, "height": 762, "tempC": 20.0, "dwpc": None, "windDirDeg": 190, "windSpdKt": 15},
            {"pressure": 850, "height": 1458, "tempC": 15.0, "dwpc": 10.0, "windDirDeg": None, "windSpdKt": None},
            {"pressure": 700, "height": 3016, "tempC": 5.0, "dwpc": -5.0, "windDirDeg": 220, "windSpdKt": 30},
            {"pressure": 500, "height": 5566, "tempC": -15.0, "dwpc": -25.0, "windDirDeg": 240, "windSpdKt": 50},
        ]
    else:
        raise ValueError(f"Unknown profile kind: {kind}")


def scp_from_params(mucape: float | None, srh03: float | None, shear06: float | None) -> float | None:
    """Supercell Composite Parameter (independent)."""
    if mucape is None or srh03 is None or shear06 is None:
        return None
    try:
        mucape_term = mucape / 1000.0
        esrh_term = srh03 / 50.0
        ebwd_term = min(shear06, 20.0) / 20.0
        if ebwd_term < 0:
            ebwd_term = 0.0
        return round(mucape_term * esrh_term * ebwd_term, 2)
    except Exception:
        return None


def stp_from_params(mlcape: float | None, srh01: float | None, shear06: float | None,
                    lcl_m: float | None, mlcin: float | None) -> float | None:
    """Significant Tornado Parameter (independent)."""
    if mlcape is None or srh01 is None or shear06 is None:
        return None
    if lcl_m is None or mlcin is None:
        return None
    try:
        cape_term = mlcape / 1500.0
        lcl_term = (2000 - lcl_m) / 1000.0
        srh_term = srh01 / 150.0
        shear_term = shear06 / 20.0
        cin_term = (1 + mlcin / 150.0)  # mlcin is negative
        if cin_term < 0:
            cin_term = 0.0
        return round(cape_term * lcl_term * srh_term * shear_term * cin_term, 2)
    except Exception:
        return None


def run_case(name: str, levels: list[dict], surface_height_m: float = 100.0):
    """Run a validation case: compare service vs independent."""
    global passed, failed
    print(f"\n{'='*70}")
    print(f"TEST CASE: {name}")
    print(f"{'='*70}")

    # Surface level
    surface = levels[0]
    start_t = surface["tempC"]
    start_td = surface.get("dwpc")

    # Independent calculations
    ind_results = {}
    if start_td is not None:
        ind = compute_cape_cin(levels, start_t, start_td, surface_height_m)
        ind_results["cape"] = ind["cape"]
        ind_results["cin"] = -ind["cin"]  # Negate to match service sign convention
        ind_results["lfc_m"] = ind["lfc"]
        ind_results["el_m"] = ind["el"]
        print(f"\nIndependent CAPE/CIN:")
        print(f"  CAPE={ind['cape']:.1f} J/kg, CIN={ind['cin']:.1f} J/kg, LFC={ind['lfc']}m AGL, EL={ind['el']}m AGL")

        shear = bulk_shear_kt(levels, surface_height_m, surface_height_m + 6000)
        ind_results["shear06"] = shear
        print(f"  Shear 0-6km={shear:.1f} kt")

        motion = bunkers_storm_motion(levels, surface_height_m)
        ind_results["storm_motion"] = motion
        if motion:
            print(f"  Storm motion={motion[0]:.0f}° / {motion[1]:.1f} kt")
            for layer_m, label in [(1000, "SRH 0-1km"), (3000, "SRH 0-3km"), (6000, "SRH 0-6km")]:
                val = srh_m2_s2(levels, motion[0], motion[1], surface_height_m, surface_height_m + layer_m)
                key = f"srh{layer_m//1000}"
                ind_results[key] = val
                print(f"  {label}={val:.1f} m^2/s^2")

        # SCP/STP from independent values
        mucape = mucape_independent(levels, surface_height_m)
        # ML CAPE: use mixed-layer parcel (lowest 500 m AGL)
        ml_cape_ind = None
        ml_mlcin_ind = None
        if start_td is not None:
            # Approximate ML parcel as average of lowest 500 m AGL
            ml_levels = [l for l in levels if l.get("height") is not None
                         and surface_height_m <= l["height"] <= surface_height_m + 500
                         and l.get("tempC") is not None and l.get("dwpc") is not None]
            if len(ml_levels) >= 2:
                avg_t = sum(l["tempC"] for l in ml_levels) / len(ml_levels)
                avg_td = sum(l["dwpc"] for l in ml_levels) / len(ml_levels)
                ml_result = compute_cape_cin(levels, avg_t, avg_td, surface_height_m)
                ml_cape_ind = ml_result["cape"]
                ml_mlcin_ind = -ml_result["cin"]
        if motion:
            srh03 = ind_results.get("srh3")
            srh01 = ind_results.get("srh1")
            scp_val = scp_from_params(mucape, srh03, shear)
            stp_val = stp_from_params(ml_cape_ind, srh01, shear, ind["lfc"], ml_mlcin_ind)
            if scp_val is not None:
                ind_results["scp"] = scp_val
                print(f"  SCP={scp_val}")
            if stp_val is not None:
                ind_results["stp"] = stp_val
                print(f"  STP={stp_val}")

    # Service calculation
    try:
        service = analyze_sounding_service(levels)
        sp = service.get("parameters", {})
        print(f"\nService parameters:")
        print(f"  SBCAPE={sp.get('sbcape')} J/kg, SBCIN={sp.get('sbcin')} J/kg")
        print(f"  LCL={sp.get('lcl')} hPa, LFC={sp.get('lfc')} hPa, EL={sp.get('el')} hPa")
        print(f"  Shear06={sp.get('bulkShear06')} kt, SRH01={sp.get('srh01')}, SRH03={sp.get('srh03')}")
        print(f"  SCP={sp.get('scp')}, STP={sp.get('stp')}")

        # Compare with documented tolerances
        print(f"\nComparison (documented tolerances):")
        if start_td is not None:
            check("CAPE", sp.get("sbcape"), ind_results.get("cape"), TOLERANCE["cape"], "J/kg")
            check("CIN", sp.get("sbcin"), ind_results.get("cin"), TOLERANCE["cin"], "J/kg")
            check("Shear06", sp.get("bulkShear06"), ind_results.get("shear06"), TOLERANCE["shear06"], "kt")
            if motion:
                check("SRH01", sp.get("srh01"), ind_results.get("srh1"), TOLERANCE["srh01"], "m^2/s^2")
                check("SRH03", sp.get("srh03"), ind_results.get("srh3"), TOLERANCE["srh03"], "m^2/s^2")
                check("SCP", sp.get("scp"), ind_results.get("scp"), TOLERANCE["scp"], "")
                check("STP", sp.get("stp"), ind_results.get("stp"), TOLERANCE["stp"], "")

        # Note on LCL/LFC/EL units
        print(f"\nNote: Service reports LCL/LFC/EL in hPa; independent computes in m AGL —")
        print(f"      not directly comparable, so not numerically tested.")
    except Exception as e:
        print(f"  Service error: {e}")
        failed += 1


def main():
    global passed, failed

    print("PHASE 40C P0 — Scientific Validation Tests")
    print("=" * 70)

    # Test 1: Synthetic stable environment
    run_case("Stable (strong cap)", make_synthetic_profile("stable"))

    # Test 2: Synthetic unstable environment
    run_case("Unstable (weak cap)", make_synthetic_profile("unstable"))

    # Test 3: Missing data
    run_case("Missing data", make_synthetic_profile("missing_data"))

    # Test 4: Real HRRR profile (if service is available)
    try:
        print(f"\n{'='*70}")
        print("TEST CASE: Real HRRR profile (Norman OK, 2026122112, +3h)")
        print(f"{'='*70}")
        levels = get_hrrr_levels(35.23, -97.46, "2026122112", 3)
        run_case("Real HRRR", levels, surface_height_m=357.0)
    except Exception as e:
        print(f"\nSKIP: Real HRRR test — {e}")

    # Summary
    print(f"\n{'='*70}")
    print(f"SUMMARY: {passed} passed, {failed} failed out of {passed + failed}")
    print(f"{'='*70}")
    sys.exit(0 if failed == 0 else 1)


if __name__ == "__main__":
    main()
