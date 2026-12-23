#!/usr/bin/env python3
"""
Phase 40B P0 — Scientific Validation of HRRR Sounding Profiles.

Independently computes CAPE, CIN, LCL, LFC, EL, bulk shear, and SRH from
real HRRR pressure-level data and compares against the SHARPpy Python service
output. Every value is derived from first principles — no reliance on the
service being validated.

Usage:
    python3 validate_hrrr.py [lat] [lon] [run] [hour]

Defaults: Norman OK (35.23, -97.46), run 2026122112, hour 3.
"""

import json
import math
import sys
import urllib.request
import urllib.error

SHARPPY_BASE = "http://localhost:8000"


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


def analyze_sounding(levels: list[dict]) -> dict:
    url = f"{SHARPPY_BASE}/api/skewt"
    payload = {
        "siteId": "VALIDATION",
        "siteName": "Independent validation",
        "lat": levels[0].get("lat", 0) if levels else 0,
        "lon": levels[0].get("lon", 0) if levels else 0,
        "source": "HRRR",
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
# Independent meteorological calculations (first principles, no SHARPpy)
# ---------------------------------------------------------------------------

def vapour_pressure_hpa(dew_c: float) -> float:
    """Bolton vapour pressure (hPa) from dew point (C)."""
    return 6.112 * math.exp((17.67 * dew_c) / (243.5 + dew_c))


def mixing_ratio(pressure_hpa: float, dew_c: float) -> float:
    """Mixing ratio (kg/kg) at pressure (hPa) and dew point (C)."""
    e = vapour_pressure_hpa(dew_c)
    return max(0.0, 0.622 * e / (pressure_hpa - 0.378 * e))


def saturation_mixing_ratio(temp_c: float, pressure_hpa: float) -> float:
    """Saturation mixing ratio (kg/kg)."""
    e = vapour_pressure_hpa(temp_c)
    return max(0.0, 0.622 * e / (pressure_hpa - 0.378 * e))


def moist_lapse_rate_k_per_km(temp_c: float, pressure_hpa: float) -> float:
    """Moist adiabatic lapse rate (K/km) from Bolton."""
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
    """Lifted Condensation Level height (m) — Bolton approximation."""
    return max(0.0, 125.0 * (temp_c - dew_c))


def parcel_temperature_at(
    levels: list[dict],
    start_temp_c: float,
    start_dew_c: float,
    target_height_m: float,
) -> float:
    """Integrate parcel temperature (dry below LCL, moist above) to a height."""
    usable = [l for l in levels if l.get("height") is not None and l.get("tempC") is not None]
    usable.sort(key=lambda l: l["height"])
    lcl = lcl_meters(start_temp_c, start_dew_c)
    parcel_t = start_temp_c
    prev_h = usable[0]["height"] if usable else 0.0
    for lvl in usable:
        h = lvl["height"]
        if h <= prev_h:
            continue
        dz_km = (h - prev_h) / 1000.0
        p = lvl.get("pressure", 1000)
        if h <= lcl:
            parcel_t -= DRY_LAPSE_K_PER_KM * dz_km
        else:
            parcel_t -= moist_lapse_rate_k_per_km(parcel_t, p) * dz_km
        prev_h = h
        if h >= target_height_m:
            break
    return parcel_t


def compute_cape_cin(
    levels: list[dict], start_temp_c: float, start_dew_c: float
) -> dict:
    """Independent CAPE/CIN/LFC/EL from parcel theory."""
    usable = [l for l in levels if l.get("height") is not None and l.get("tempC") is not None]
    usable.sort(key=lambda l: l["height"])
    if not usable:
        return {"cape": 0.0, "cin": 0.0, "lfc": None, "el": None}

    lcl = lcl_meters(start_temp_c, start_dew_c)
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

        # Integrate parcel temperature
        p = upper.get("pressure", 1000)
        if h <= lcl:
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
    """Convert meteorological wind direction (FROM) to u, v components."""
    rad = math.radians(dir_deg)
    u = -spd_kt * math.sin(rad)
    v = -spd_kt * math.cos(rad)
    return u, v


def wind_at(levels: list[dict], target_height_m: float) -> tuple[float, float] | None:
    """Interpolate wind (u, v) at a height above ground."""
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
    """0-6 km bulk shear in knots."""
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
    """Storm-relative helicity (m^2/s^2) over a layer."""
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
    """Bunkers right-mover storm motion: (dir_deg, speed_kt)."""
    surface_wind = wind_at(levels, ground_m)
    shear_top = wind_at(levels, ground_m + 6000)
    if surface_wind is None or shear_top is None:
        return None

    # Layer-mean wind (sampled every 500 m)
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

    # 7.5 m/s deviant 90° right of shear vector
    dx = shear_top[0] - surface_wind[0]
    dy = shear_top[1] - surface_wind[1]
    mag = math.hypot(dx, dy) or 1.0
    deviant_kt = 7.5 / 0.514444  # ~14.6 kt

    su_m = mean_u + deviant_kt * (dy / mag)
    sv_m = mean_v - deviant_kt * (dx / mag)

    speed = math.hypot(su_m, sv_m)
    dir_deg = (math.degrees(math.atan2(-su_m, -sv_m)) + 360) % 360
    return (dir_deg, speed)


def main():
    lat = float(sys.argv[1]) if len(sys.argv) > 1 else 35.23
    lon = float(sys.argv[2]) if len(sys.argv) > 2 else -97.46
    run = sys.argv[3] if len(sys.argv) > 3 else "2026122112"
    hour = int(sys.argv[4]) if len(sys.argv) > 4 else 3

    print("=" * 70)
    print("PHASE 40B P0 — HRRR Scientific Validation")
    print(f"Location: {lat}°N, {lon}°W | Run: {run} | Hour: +{hour}h")
    print("=" * 70)

    # 1. Fetch real HRRR levels from SHARPpy service
    print("\n[1] Fetching HRRR pressure-level sounding from SHARPpy service…")
    levels = get_hrrr_levels(lat, lon, run, hour)
    print(f"    {len(levels)} pressure levels retrieved")
    for lvl in levels[:5]:
        td = f"{lvl.get('dwpc')}C" if lvl.get("dwpc") is not None else "missing"
        print(f"    {lvl['pressure']:6.0f} hPa: T={lvl['tempC']:6.1f}C Td={td:>8} "
              f"WD={lvl.get('windDirDeg')} WS={lvl.get('windSpdKt')}kt H={lvl.get('height'):.0f}m")

    # 2. Get SHARPpy service analysis
    print("\n[2] Requesting SHARPpy service analysis (CAPE/CIN/LCL/LFC/EL/shear/SRH)…")
    service = analyze_sounding(levels)
    sp = service.get("parameters", {})
    print(f"    SBCAPE={sp.get('sbcape')}  ML CAPE={sp.get('mlcape')}  MU CAPE={sp.get('mucape')}")
    print(f"    SBCIN={sp.get('sbcin')}  LCL={sp.get('lcl')}  LFC={sp.get('lfc')}  EL={sp.get('el')}")
    print(f"    Shear06={sp.get('bulkShear06')}kt  SRH01={sp.get('srh01')}  SRH03={sp.get('srh03')}")
    print(f"    LI={sp.get('liftedIndex')}  KI={sp.get('kIndex')}  PWAT={sp.get('pwat')}in")

    # 3. Independent calculations
    print("\n[3] Independent first-principles calculations…")
    surface = levels[0]
    start_t = surface["tempC"]
    start_td = surface.get("dwpc")
    ground_h = surface.get("height", 0)

    # LCL
    if start_td is not None:
        lcl = lcl_meters(start_t, start_td)
        print(f"    LCL (independent): {lcl:.0f} m AGL")
        print(f"    LCL (service):     {sp.get('lcl')} hPa  [service reports pressure, not height]")

    # CAPE/CIN/LFC/EL
    if start_td is not None:
        energy = compute_cape_cin(levels, start_t, start_td)
        print(f"    CAPE (independent): {energy['cape']:.1f} J/kg   LFC: {energy['lfc']}m   EL: {energy['el']}m   CIN: {energy['cin']:.1f} J/kg")
        print(f"    CAPE (service):     {sp.get('sbcape')} J/kg   CIN (service): {sp.get('sbcin')} J/kg")

    # Bulk shear 0-6 km
    shear = bulk_shear_kt(levels, ground_h, ground_h + 6000)
    print(f"    Shear 0-6km (independent): {shear:.1f} kt   (service: {sp.get('bulkShear06')} kt)")

    # Bunkers storm motion + SRH
    motion = bunkers_storm_motion(levels, ground_h)
    if motion:
        dir_deg, speed = motion
        print(f"    Storm motion (independent): {dir_deg:.0f}° / {speed:.1f} kt")
        for layer_m, label in [(1000, "SRH 0-1km"), (3000, "SRH 0-3km"), (6000, "SRH 0-6km")]:
            val = srh_m2_s2(levels, dir_deg, speed, ground_h, ground_h + layer_m)
            print(f"    {label} (independent): {val} m^2/s^2   (service: {sp.get('srh01' if layer_m == 1000 else 'srh03' if layer_m == 3000 else 'srh06')})")

    # 4. Comparison summary
    print("\n" + "=" * 70)
    print("VALIDATION SUMMARY")
    print("=" * 70)
    checks = []

    if start_td is not None:
        svc_cape = sp.get("sbcape")
        ind_cape = compute_cape_cin(levels, start_t, start_td)["cape"]
        if svc_cape is not None:
            diff = abs(svc_cape - ind_cape)
            checks.append(("SBCAPE", svc_cape, ind_cape, diff, diff < 50))

        svc_cin = sp.get("sbcin")
        ind_cin = compute_cape_cin(levels, start_t, start_td)["cin"]
        if svc_cin is not None:
            diff = abs(svc_cin - ind_cin)
            checks.append(("CIN", svc_cin, ind_cin, diff, diff < 50))

    svc_shear = sp.get("bulkShear06")
    ind_shear = bulk_shear_kt(levels, ground_h, ground_h + 6000)
    if svc_shear is not None and ind_shear is not None:
        diff = abs(svc_shear - ind_shear)
        checks.append(("0-6km Shear", svc_shear, ind_shear, diff, diff < 5))

    if motion and svc_shear is not None:
        svc_srh01 = sp.get("srh01")
        ind_srh01 = srh_m2_s2(levels, motion[0], motion[1], ground_h, ground_h + 1000)
        if svc_srh01 is not None and ind_srh01 is not None:
            diff = abs(svc_srh01 - ind_srh01)
            checks.append(("SRH 0-1km", svc_srh01, ind_srh01, diff, diff < 50))

    all_pass = True
    for name, svc, ind, diff, ok in checks:
        status = "PASS" if ok else "MISMATCH"
        if not ok:
            all_pass = False
        print(f"  {status}: {name}: service={svc}, independent={ind:.1f}, diff={diff:.1f}")

    print(f"\nOverall: {'ALL CHECKS PASSED' if all_pass else 'SOME CHECKS FLAGGED'}")
    print("Note: Service uses hPa for LCL while independent uses m AGL — not directly comparable.")
    print("      Small differences expected due to integration step size and lapse-rate approximations.")


if __name__ == "__main__":
    main()
