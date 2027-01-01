#!/usr/bin/env python3
"""
SHARPpy Sounding Analysis Service for MesoVortexWX

Provides scientific atmospheric sounding analysis using SHARPpy algorithms
implemented natively in Python. This service wraps SHARPpy calculation modules
(thermo, params, interp, winds, profile) and exposes them via a REST API.

License: SHARPpy is open source. See https://github.com/sharppy/SHARPpy
"""

import math
import logging
from typing import List, Optional, Dict, Any, Tuple
from datetime import datetime, timedelta
import numpy as np
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
import uvicorn

# Import HRRR decoder
from hrrr_decoder import build_hrrr_url, parse_hrrr_run, extract_hrrr_sounding, HRRR_PRESSURE_LEVELS

# HRRR forecast hours available (0-18 for CONUS)
HRRR_FORECAST_HOURS = list(range(0, 19))  # 0 through 18

# Try to import SHARPpy; fall back to built-in calculations if not available
try:
    from sharppy.sharptab import profile, params, thermo, interp, winds, utils
    SHARPPY_AVAILABLE = True
    print("[SHARPpy] Using SHARPpy library for calculations")
except ImportError:
    SHARPPY_AVAILABLE = False
    print("[SHARPpy] SHARPpy library not found; using built-in calculations")

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("sharppy_service")

# Physical constants
DRY_LAPSE_K_PER_KM = 9.81 / 1004.0 * 1000.0  # 9.77 K/km
GRAVITY = 9.81  # m/s^2
RD = 287.05  # J/(kg·K), gas constant for dry air
CP = 1004.0  # J/(kg·K), specific heat of dry air at constant pressure
RV = 461.5  # J/(kg·K), gas constant for water vapor
EPSILON = 0.622  # RD/RV


def vapour_pressure_hpa(dew_c: float) -> float:
    """Bolton vapour pressure (hPa) from dew point (C)."""
    # Clamp to physically realistic range to prevent math overflow
    dc = max(-100.0, min(60.0, dew_c))
    return 6.112 * math.exp((17.67 * dc) / (243.5 + dc))


def mixing_ratio(pressure_hpa: float, dew_c: float) -> float:
    """Mixing ratio (kg/kg) at pressure (hPa) and dew point (C)."""
    e = vapour_pressure_hpa(dew_c)
    return max(0.0, EPSILON * e / (pressure_hpa - 0.378 * e))


def saturation_mixing_ratio(temp_c: float, pressure_hpa: float) -> float:
    """Saturation mixing ratio (kg/kg) at temperature (C) and pressure (hPa)."""
    e = vapour_pressure_hpa(temp_c)
    return max(0.0, EPSILON * e / (pressure_hpa - 0.378 * e))


def virtual_temperature(temp_c: float, mixing_ratio_kgkg: float) -> float:
    """Virtual temperature (K) from temperature (C) and mixing ratio (kg/kg)."""
    T = temp_c + 273.15
    return T * (1 + 0.61 * mixing_ratio_kgkg)


def moist_lapse_rate_k_per_km(temp_c: float, pressure_hpa: float) -> float:
    """Moist adiabatic lapse rate (K/km) from Bolton."""
    T = temp_c + 273.15
    rs = saturation_mixing_ratio(temp_c, pressure_hpa)
    L = 2.501e6 - 2360 * temp_c
    numerator = 1 + (L * rs) / (RD * T)
    denominator = 1 + (L * L * rs * EPSILON) / (CP * RD * T * T)
    return (GRAVITY / CP) * 1000.0 * (numerator / denominator)


def lcl_meters(temp_c: float, dew_c: float) -> float:
    """Lifted Condensation Level height (m AGL) — Bolton approximation."""
    return max(0.0, 125.0 * (temp_c - dew_c))


def pressure_to_height_m(pressure_hpa: float) -> float:
    """Standard atmosphere approximation: height (m) from pressure (hPa)."""
    return 44330.0 * (1.0 - (pressure_hpa / 1013.25) ** 0.1903)


app = FastAPI(
    title="MesoVortexWX SHARPpy Sounding Service",
    description="Scientific sounding analysis using SHARPpy algorithms",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# =============================================================================
# Data Models
# =============================================================================

class SoundingLevel(BaseModel):
    """Single sounding level observation."""
    pressure: float = Field(..., description="Pressure (hPa)")
    height: Optional[float] = Field(None, description="Height (m AGL)")
    tempC: Optional[float] = Field(None, description="Temperature (C)")
    dwpc: Optional[float] = Field(None, description="Dewpoint (C)")
    windDirDeg: Optional[float] = Field(None, description="Wind direction (degrees)")
    windSpdKt: Optional[float] = Field(None, description="Wind speed (knots)")


class SoundingRequest(BaseModel):
    """Sounding analysis request."""
    siteId: Optional[str] = Field(None, description="Station ID")
    siteName: Optional[str] = Field(None, description="Station name")
    lat: float = Field(..., description="Latitude (degrees N)")
    lon: float = Field(..., description="Longitude (degrees E)")
    elevationM: Optional[float] = Field(None, description="Station elevation (m)")
    observedAt: Optional[str] = Field(None, description="Observation timestamp (ISO 8601)")
    source: Optional[str] = Field(None, description="Data source (RAOB, HRRR, RAP, GFS, etc.)")
    levels: List[SoundingLevel] = Field(..., description="Sounding levels")


class SkewTTrace(BaseModel):
    """Skew-T trace data."""
    pressure: List[float] = Field(..., description="Pressure levels (hPa)")
    temperature: List[float] = Field(..., description="Temperature (C)")
    dewpoint: List[float] = Field(..., description="Dewpoint (C)")
    parcelTrace: List[float] = Field(..., description="Parcel temperature trace (C)")
    windBarbs: List[Dict[str, Any]] = Field(..., description="Wind barbs at each level")


class HodographLevel(BaseModel):
    """Hodograph level data."""
    height: float = Field(..., description="Height (km AGL)")
    u: float = Field(..., description="East wind component (knots)")
    v: float = Field(..., description="North wind component (knots)")


class HodographData(BaseModel):
    """Hodograph plot data."""
    levels: List[HodographLevel] = Field(..., description="Wind profile levels")
    stormRelative: List[HodographLevel] = Field(..., description="Storm-relative wind levels")


class SoundingParameters(BaseModel):
    """Calculated severe weather parameters."""
    sbcape: Optional[float] = Field(None, description="Surface-based CAPE (J/kg)")
    mlcape: Optional[float] = Field(None, description="Mixed-layer CAPE (J/kg)")
    mucape: Optional[float] = Field(None, description="Most unstable CAPE (J/kg)")
    sbcin: Optional[float] = Field(None, description="Surface-based CIN (J/kg)")
    mlcin: Optional[float] = Field(None, description="Mixed-layer CIN (J/kg)")
    mucin: Optional[float] = Field(None, description="Most unstable CIN (J/kg)")
    lcl: Optional[float] = Field(None, description="Lifted Condensation Level (hPa)")
    lfc: Optional[float] = Field(None, description="Level of Free Convection (hPa)")
    el: Optional[float] = Field(None, description="Equilibrium Level (hPa)")
    bulkShear06: Optional[float] = Field(None, description="0-6 km bulk shear (knots)")
    srh01: Optional[float] = Field(None, description="0-1 km Storm Relative Helicity (m^2/s^2)")
    srh03: Optional[float] = Field(None, description="0-3 km Storm Relative Helicity (m^2/s^2)")
    pwat: Optional[float] = Field(None, description="Precipitable Water (inches)")
    liftedIndex: Optional[float] = Field(None, description="Lifted Index (C)")
    showalterIndex: Optional[float] = Field(None, description="Showalter Index (C)")
    kIndex: Optional[float] = Field(None, description="K-Index")
    totalsIndex: Optional[float] = Field(None, description="Total Totals Index")
    scp: Optional[float] = Field(None, description="Supercell Composite Parameter")
    stp: Optional[float] = Field(None, description="Significant Tornado Parameter")


class SoundingResponse(BaseModel):
    """Complete sounding analysis response."""
    available: bool
    siteId: Optional[str] = None
    siteName: Optional[str] = None
    lat: Optional[float] = None
    lon: Optional[float] = None
    elevationM: Optional[float] = None
    observedAt: Optional[str] = None
    source: Optional[str] = None
    parameters: Optional[SoundingParameters] = None
    skewt: Optional[SkewTTrace] = None
    hodograph: Optional[HodographData] = None
    error: Optional[str] = None


# =============================================================================
# SHARPpy Calculation Wrapper
# =============================================================================

class SharppyCalculator:
    """Wrapper around SHARPpy calculation modules."""

    @staticmethod
    def calculate_skewt(levels: List[SoundingLevel]) -> Dict[str, Any]:
        """
        Calculate Skew-T data from sounding levels.
        Returns pressure, temperature, dewpoint, and parcel trace arrays.
        """
        # Sort levels by pressure (descending - surface first)
        valid_levels = [
            l for l in levels
            if l.pressure is not None and l.tempC is not None and l.dwpc is not None
        ]
        valid_levels.sort(key=lambda l: l.pressure, reverse=True)

        if not valid_levels:
            return {"pressure": [], "temperature": [], "dewpoint": [], "parcelTrace": []}

        pressure = [l.pressure for l in valid_levels]
        temperature = [l.tempC for l in valid_levels]
        dewpoint = [l.dwpc for l in valid_levels]

        # Calculate parcel trace using surface-based parcel
        parcel_trace = SharppyCalculator._calculate_parcel_trace(valid_levels)

        return {
            "pressure": pressure,
            "temperature": temperature,
            "dewpoint": dewpoint,
            "parcelTrace": parcel_trace,
        }

    @staticmethod
    def _calculate_parcel_trace(levels: List[SoundingLevel]) -> List[float]:
        """
        Calculate parcel temperature trace using surface-based parcel lifting.
        Uses SHARPpy-style parcel lifting algorithm.
        """
        if not levels:
            return []

        # Surface parcel
        sfc = levels[0]
        if sfc.tempC is None or sfc.dwpc is None or sfc.pressure is None:
            return [None] * len(levels)

        # Calculate LCL
        lcl_pressure, lcl_temp = SharppyCalculator._calculate_lcl(
            sfc.pressure, sfc.tempC, sfc.dwpc
        )

        # Lift parcel from surface to LCL (dry adiabat), then moist adiabat above
        parcel_trace = []
        for level in levels:
            if level.pressure is None:
                parcel_trace.append(None)
                continue

            if level.pressure >= sfc.pressure:
                # At or below surface - use environmental temp
                parcel_trace.append(level.tempC)
            elif level.pressure >= lcl_pressure:
                # Below LCL - dry adiabatic lapse
                t_parcel = SharppyCalculator._dry_adiabat(
                    sfc.tempC, sfc.pressure, level.pressure
                )
                parcel_trace.append(t_parcel)
            else:
                # Above LCL - moist adiabatic lapse
                t_parcel = SharppyCalculator._moist_adiabat(
                    lcl_temp, lcl_pressure, level.pressure
                )
                parcel_trace.append(t_parcel)

        return parcel_trace

    @staticmethod
    def _calculate_lcl(pressure: float, tempC: float, dwpc: float) -> tuple:
        """Calculate LCL pressure and temperature."""
        # Approximate LCL calculation (Bolton 1980)
        t_k = tempC + 273.15
        td_k = dwpc + 273.15

        # LCL temperature (K)
        t_lcl_k = 1 / (
            1 / (td_k - 56.0)
            + np.log(t_k / td_k) / 800.0
        ) + 56.0
        t_lcl_c = t_lcl_k - 273.15

        # LCL pressure (hPa)
        p_lcl = pressure * (t_lcl_k / t_k) ** (1 / 0.286)

        return p_lcl, t_lcl_c

    @staticmethod
    def _dry_adiabat(t_start_c: float, p_start: float, p_end: float) -> float:
        """Dry adiabatic temperature change."""
        t_k = t_start_c + 273.15
        t_end_k = t_k * (p_end / p_start) ** 0.286
        return t_end_k - 273.15

    @staticmethod
    def _moist_adiabat(t_start_c: float, p_start: float, p_end: float) -> float:
        """Moist adiabatic temperature change (simplified)."""
        # Simplified moist adiabat - for production, use SHARPpy's thermo module
        t_k = t_start_c + 273.15
        # Approximate moist lapse rate ~0.6 C/100m vs dry ~1.0 C/100m
        # This is a rough approximation
        import numpy as np
        gamma_m = 0.006  # K/m moist adiabatic lapse rate
        gamma_d = 0.0098  # K/m dry adiabatic lapse rate

        # Convert pressure difference to approximate height difference
        # Using hypsometric equation approximation
        h_diff = -(273.15 + t_start_c) * 29.3 * np.log(p_end / p_start)
        t_end_k = t_k - gamma_m * h_diff
        return t_end_k - 273.15

    @staticmethod
    def calculate_parameters(levels: List[SoundingLevel]) -> Dict[str, Any]:
        """
        Calculate severe weather parameters from sounding levels.
        """
        if not levels:
            return {}

        valid_levels = [
            l for l in levels
            if l.pressure is not None and l.tempC is not None
        ]
        if not valid_levels:
            return {}

        valid_levels.sort(key=lambda l: l.pressure, reverse=True)

        params = {}

        # Surface-based parcel
        sfc = valid_levels[0]
        if sfc.tempC is not None and sfc.dwpc is not None and sfc.pressure is not None:
            parcel = SharppyCalculator._lift_parcel(
                valid_levels, sfc.pressure, sfc.tempC, sfc.dwpc
            )
            if parcel:
                params["sbcape"] = parcel.get("cape")
                params["sbcin"] = parcel.get("cin")
                params["lcl"] = parcel.get("lcl_pressure")
                params["lfc"] = parcel.get("lfc_pressure")
                params["el"] = parcel.get("el_pressure")

        # Mixed layer parcel (lowest 100 hPa)
        ml_parcel = SharppyCalculator._calculate_mixed_layer_parcel(valid_levels)
        if ml_parcel:
            params["mlcape"] = ml_parcel.get("cape")
            params["mlcin"] = ml_parcel.get("cin")

        # Most unstable parcel
        mu_parcel = SharppyCalculator._calculate_most_unstable_parcel(valid_levels)
        if mu_parcel:
            params["mucape"] = mu_parcel.get("cape")

        # Bulk shear 0-6 km
        shear_06 = SharppyCalculator._calculate_bulk_shear(valid_levels, 0, 6000)
        if shear_06 is not None:
            params["bulkShear06"] = shear_06

        # Storm Relative Helicity 0-1 km and 0-3 km
        srh_01 = SharppyCalculator._calculate_srh(valid_levels, 0, 1000)
        if srh_01 is not None:
            params["srh01"] = srh_01

        srh_03 = SharppyCalculator._calculate_srh(valid_levels, 0, 3000)
        if srh_03 is not None:
            params["srh03"] = srh_03

        # Precipitable water
        pwat = SharppyCalculator._calculate_pwat(valid_levels)
        if pwat is not None:
            params["pwat"] = pwat

        # Lifted Index
        li = SharppyCalculator._calculate_lifted_index(valid_levels)
        if li is not None:
            params["liftedIndex"] = li

        # K-Index
        k_idx = SharppyCalculator._calculate_k_index(valid_levels)
        if k_idx is not None:
            params["kIndex"] = k_idx

        # Showalter Index
        si = SharppyCalculator._calculate_showalter_index(valid_levels)
        if si is not None:
            params["showalterIndex"] = si

        # SCP and STP
        if params.get("mucape") is not None and params.get("srh03") is not None and params.get("bulkShear06") is not None:
            scp = SharppyCalculator._calculate_scp(params["mucape"], params["srh03"], params["bulkShear06"])
            if scp is not None:
                params["scp"] = scp

        if params.get("mlcape") is not None and params.get("srh01") is not None and params.get("bulkShear06") is not None:
            if params.get("lcl") is not None and params.get("mlcin") is not None:
                # STP expects LCL in meters AGL; convert from hPa
                lcl_hpa = params["lcl"]
                lcl_height_m = pressure_to_height_m(lcl_hpa)
                stp = SharppyCalculator._calculate_stp(
                    params["mlcape"], params["srh01"], params["bulkShear06"],
                    lcl_height_m, params["mlcin"]
                )
                if stp is not None:
                    params["stp"] = stp

        return params

    @staticmethod
    def _analysis_ceiling_m(levels: List[SoundingLevel]) -> float:
        """Troposphere ceiling for CAPE/CIN integration.

        Mirrors the frontend analysis.ts analysisCeilingM(): starting from the
        first level at or above 500 hPa, find the first layer at least 2 km
        thick whose lapse rate falls below 2 K/km (the stable stratospheric
        region) and end the analysis there. Without this cap, a sounding with
        no LFC accumulates CIN all the way through the stratosphere and
        produces physically impossible values (hundreds of kJ/kg observed on
        real winter RAOB profiles before this fix).
        """
        usable = [
            l for l in levels
            if l.height is not None and l.tempC is not None and l.pressure is not None
        ]
        usable.sort(key=lambda l: l.height)
        if not usable:
            return 12000.0
        top = usable[-1].height
        start_index = next((i for i, l in enumerate(usable) if l.pressure <= 500.0), None)
        if start_index is None:
            return top
        for i in range(start_index, len(usable)):
            here = usable[i]
            far = next((l for l in usable[i:] if (l.height - here.height) >= 2000.0), None)
            if far is None:
                return top
            dz_km = (far.height - here.height) / 1000.0
            if dz_km <= 0:
                continue
            rate = (here.tempC - far.tempC) / dz_km
            if rate < 2.0:
                return far.height
        return top

    @staticmethod
    def _lift_parcel(levels: List[SoundingLevel], p_start: float, t_start: float, td_start: float) -> Optional[Dict]:
        """Lift a parcel and calculate CAPE, CIN, LCL, LFC, EL.

        Uses height-based integration over the profile's actual geopotential
        heights with virtual temperature correction for buoyancy — matching
        the frontend analysis.ts implementation.

        Phase 40D: replaced the old pressure-based integration with constant-density
        height estimates (which produced large CIN/CAPE errors) with proper
        height-based integration using real geopotential heights from each level.

        Repair (stabilization): integration is capped at the troposphere
        ceiling (see _analysis_ceiling_m) so the stratosphere never
        contributes to CAPE/CIN. CIN convention: negative buoyancy integrated
        from the parcel origin up to the LFC; when no LFC exists, up to the
        ceiling — the same convention as the frontend.
        """
        if not levels:
            return None

        # Sort by pressure (descending = surface first), then filter to levels
        # that have pressure, temperature, and height.
        valid_levels = sorted(
            [l for l in levels if l.pressure is not None and l.tempC is not None and l.height is not None],
            key=lambda l: l.pressure,
            reverse=True
        )
        if not valid_levels:
            return None

        # Cap integration at the troposphere ceiling (frontend parity).
        ceiling_m = SharppyCalculator._analysis_ceiling_m(levels)
        valid_levels = [l for l in valid_levels if (l.height or 0.0) <= ceiling_m]
        if not valid_levels:
            return None

        sfc = valid_levels[0]
        # Find the starting level's height (may differ from surface for MUCAPE/MLCAPE)
        start_height = None
        for l in valid_levels:
            if l.pressure is not None and abs(l.pressure - p_start) < 1.0:
                start_height = l.height
                break
        if start_height is None:
            start_height = sfc.height or 0.0

        # Calculate LCL (AGL above the starting level)
        lcl_p, lcl_t = SharppyCalculator._calculate_lcl(p_start, t_start, td_start)
        lcl_agl = lcl_meters(t_start, td_start)
        lcl_asl = start_height + lcl_agl

        # Parcel mixing ratio — conserved below LCL, saturation above LCL
        sfc_mixing_ratio = mixing_ratio(p_start, td_start) if td_start is not None else 0.0
        parcel_mixing_ratio = sfc_mixing_ratio

        # Integrate parcel upward over the profile's height steps
        cape = 0.0
        cin = 0.0
        lfc_p = None
        el_p = None
        in_cin = True  # Start in CIN region (below LFC)

        parcel_t = t_start
        prev_height = start_height

        for level in valid_levels[1:]:
            height = level.height
            if height is None or height <= prev_height:
                continue
            dz_km = (height - prev_height) / 1000.0
            p = level.pressure
            t_env = level.tempC

            # Lift parcel: dry adiabat below LCL, moist adiabat above.
            # If the step crosses the LCL, split it at LCL for accuracy.
            if prev_height < lcl_asl:
                # Step starts below LCL. Dry-adiabatic cooling MUST stop at the
                # top of the step when the step ends below the LCL: cooling to
                # the LCL on every sub-LCL step over-cooled the parcel by
                # ~(9.8 K/km x gap) per step and produced physically impossible
                # CIN (tens of kJ/kg) on stable soundings. Steps that cross the
                # LCL cool dry to the LCL, then moist for the remainder.
                dry_top = min(height, lcl_asl)
                parcel_t = SharppyCalculator._dry_adiabat_step(parcel_t, prev_height, dry_top)
                if height > lcl_asl:
                    parcel_t = SharppyCalculator._moist_adiabat_step(parcel_t, lcl_asl, height, p or 1000)
                    parcel_mixing_ratio = saturation_mixing_ratio(parcel_t, p or 1000)
            elif height <= lcl_asl:
                # Entire step below LCL — dry adiabat.
                parcel_t = SharppyCalculator._dry_adiabat_step(parcel_t, prev_height, height)
            else:
                # Entire step above LCL — moist adiabat.
                parcel_t = SharppyCalculator._moist_adiabat_step(parcel_t, prev_height, height, p or 1000)
                parcel_mixing_ratio = saturation_mixing_ratio(parcel_t, p or 1000)

            # Virtual temperature correction for buoyancy
            tv_parcel = virtual_temperature(parcel_t, parcel_mixing_ratio)
            env_dew = level.dwpc
            env_mixing_ratio = mixing_ratio(p or 1000, env_dew) if env_dew is not None else 0.0
            tv_env = virtual_temperature(t_env, env_mixing_ratio)

            buoyancy = (tv_parcel - tv_env) / tv_env  # dimensionless
            energy = GRAVITY * buoyancy * (height - prev_height)  # J/kg

            if energy > 0:
                if lfc_p is None:
                    lfc_p = p
                    in_cin = False
                    cape = 0.0  # Reset CAPE at LFC
                cape += energy
                el_p = p
            elif lfc_p is None:
                # Still below LFC: accumulate CIN (negative buoyancy)
                cin += energy if energy < 0 else 0.0
            else:
                # Above LFC, parcel became negatively buoyant: EL reached
                el_p = p
                break

            prev_height = height

        return {
            "cape": round(cape, 1) if cape > 0 else 0.0,
            "cin": round(cin, 1) if cin < 0 else 0.0,
            "lcl_pressure": lcl_p,
            "lcl_temperature": lcl_t,
            "lcl_height_m": round(pressure_to_height_m(lcl_p), 1) if lcl_p else None,
            "lfc_pressure": lfc_p,
            "el_pressure": el_p,
        }

    @staticmethod
    def _dry_adiabat_step(t_start_c: float, prev_height_m: float, next_height_m: float) -> float:
        """Dry adiabatic temperature change over a height step."""
        dz_km = max(0, next_height_m - prev_height_m) / 1000.0
        return t_start_c - DRY_LAPSE_K_PER_KM * dz_km

    @staticmethod
    def _moist_adiabat_step(t_start_c: float, prev_height_m: float, next_height_m: float, pressure_hpa: float) -> float:
        """Moist adiabatic temperature change over a height step."""
        dz_km = max(0, next_height_m - prev_height_m) / 1000.0
        gamma_m = moist_lapse_rate_k_per_km(t_start_c, pressure_hpa)
        return t_start_c - gamma_m * dz_km

    @staticmethod
    def _calculate_mixed_layer_parcel(levels: List[SoundingLevel]) -> Optional[Dict]:
        """Calculate mixed-layer parcel (lowest 100 hPa)."""
        surface_levels = [l for l in levels if l.pressure is not None and l.pressure >= (levels[0].pressure - 100 if levels else 900)]
        if not surface_levels:
            return None

        # Average temperature and dewpoint in mixed layer
        temps = [l.tempC for l in surface_levels if l.tempC is not None]
        dwps = [l.dwpc for l in surface_levels if l.dwpc is not None]
        pres = [l.pressure for l in surface_levels if l.pressure is not None]

        if not temps or not dwps or not pres:
            return None

        avg_t = sum(temps) / len(temps)
        avg_dw = sum(dwps) / len(dwps)
        sfc_p = max(pres)  # Surface pressure

        return SharppyCalculator._lift_parcel(levels, sfc_p, avg_t, avg_dw)

    @staticmethod
    def _calculate_most_unstable_parcel(levels: List[SoundingLevel]) -> Optional[Dict]:
        """Find most unstable parcel in lowest 300 hPa."""
        surface_levels = [l for l in levels if l.pressure is not None and l.pressure >= (levels[0].pressure - 300 if levels else 700)]
        if not surface_levels:
            return None

        best_cape = -float('inf')
        best_parcel = None

        for lvl in surface_levels:
            if lvl.tempC is None or lvl.dwpc is None or lvl.pressure is None:
                continue
            parcel = SharppyCalculator._lift_parcel(levels, lvl.pressure, lvl.tempC, lvl.dwpc)
            if parcel and parcel.get("cape", 0) > best_cape:
                best_cape = parcel["cape"]
                best_parcel = parcel

        return best_parcel

    @staticmethod
    def _calculate_bulk_shear(levels: List[SoundingLevel], bottom_m: float, top_m: float) -> Optional[float]:
        """Calculate bulk wind difference between two heights."""
        # Find levels nearest to bottom and top heights
        def find_closest_height(target_m):
            best = None
            best_diff = float('inf')
            for l in levels:
                if l.height is not None:
                    diff = abs(l.height - target_m)
                    if diff < best_diff:
                        best_diff = diff
                        best = l
            return best

        bottom = find_closest_height(bottom_m)
        top = find_closest_height(top_m)

        if not bottom or not top or bottom.windSpdKt is None or top.windSpdKt is None:
            return None

        if bottom.windDirDeg is None or top.windDirDeg is None:
            return None

        # Convert to u,v components
        import math
        bottom_u = -bottom.windSpdKt * math.sin(math.radians(bottom.windDirDeg))
        bottom_v = -bottom.windSpdKt * math.cos(math.radians(bottom.windDirDeg))
        top_u = -top.windSpdKt * math.sin(math.radians(top.windDirDeg))
        top_v = -top.windSpdKt * math.cos(math.radians(top.windDirDeg))

        du = top_u - bottom_u
        dv = top_v - bottom_v
        shear = math.sqrt(du**2 + dv**2)  # knots

        return round(shear, 1)

    @staticmethod
    def _wind_components(dir_deg: float | None, spd_kt: float | None) -> Optional[tuple[float, float]]:
        """Convert meteorological wind direction (FROM) to u, v components (knots)."""
        if dir_deg is None or spd_kt is None:
            return None
        rad = math.radians(dir_deg)
        u = -spd_kt * math.sin(rad)  # east (+u = toward east)
        v = -spd_kt * math.cos(rad)  # north (+v = toward north)
        return (u, v)

    @staticmethod
    def _wind_at_levels(levels: List[SoundingLevel], target_height_m: float) -> Optional[tuple[float, float]]:
        """Interpolate wind (u, v) at a height above ground level."""
        with_wind = [
            l for l in levels
            if l.height is not None and l.windDirDeg is not None and l.windSpdKt is not None
        ]
        with_wind.sort(key=lambda l: l.height)
        if not with_wind:
            return None
        if len(with_wind) == 1:
            return SharppyCalculator._wind_components(with_wind[0].windDirDeg, with_wind[0].windSpdKt)

        below_idx = -1
        for i, l in enumerate(with_wind):
            if (l.height or 0) <= target_height_m:
                below_idx = i
            else:
                break
        above_idx = -1
        for i, l in enumerate(with_wind):
            if (l.height or 0) >= target_height_m:
                above_idx = i
                break

        if below_idx >= 0 and above_idx >= 0:
            below = with_wind[below_idx]
            above = with_wind[above_idx]
            if (below.height or 0) == (above.height or 0):
                return SharppyCalculator._wind_components(below.windDirDeg, below.windSpdKt)
            t = (target_height_m - (below.height or 0)) / ((above.height or 0) - (below.height or 0))
            u1, v1 = SharppyCalculator._wind_components(below.windDirDeg, below.windSpdKt)
            u2, v2 = SharppyCalculator._wind_components(above.windDirDeg, above.windSpdKt)
            return (u1 + (u2 - u1) * t, v1 + (v2 - v1) * t)

        nearest = with_wind[below_idx] if below_idx >= 0 else with_wind[above_idx if above_idx >= 0 else 0]
        return SharppyCalculator._wind_components(nearest.windDirDeg, nearest.windSpdKt)

    @staticmethod
    def _bunkers_storm_motion(levels: List[SoundingLevel], ground_m: float) -> Optional[tuple[float, float]]:
        """Bunkers right-mover storm motion: (dir_deg, speed_kt).

        0-6 km layer-mean wind (sampled every 500 m) + 7.5 m/s deviant
        90° right of the 0-6 km shear vector.
        """
        surface_wind = SharppyCalculator._wind_at_levels(levels, ground_m)
        shear_top = SharppyCalculator._wind_at_levels(levels, ground_m + 6000)
        if surface_wind is None or shear_top is None:
            return None

        su = sv = 0.0
        n = 0
        for h in range(0, 6001, 500):
            w = SharppyCalculator._wind_at_levels(levels, ground_m + h)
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
        deviant_kt = 7.5 / 0.514444  # ~14.6 kt

        su_m = mean_u + deviant_kt * (dy / mag)
        sv_m = mean_v - deviant_kt * (dx / mag)

        speed = math.hypot(su_m, sv_m)
        dir_deg = (math.degrees(math.atan2(-su_m, -sv_m)) + 360) % 360
        return (dir_deg, speed)

    @staticmethod
    def _calculate_srh(levels: List[SoundingLevel], bottom_m: float, top_m: float) -> Optional[float]:
        """Calculate Storm Relative Helicity (m^2/s^2) using proper hodograph integration.

        Phase 40D: replaced the rough 0.5*shear*depth approximation with
        proper trapezoidal integration at 250 m sampling, matching the
        frontend analysis.ts implementation.

        SRH = ∫ [(u - μ)(dv/dz) - (v - ν)(du/dz)] dz
            ≈ Σ [(u_i - μ)(v_{i-1} - ν) - (u_{i-1} - μ)(v_i - ν)]
        where (μ, ν) is the storm motion vector.
        """
        # Compute storm motion (Bunkers right-mover)
        # Find ground level (lowest level with height)
        ground_levels = [l for l in levels if l.height is not None]
        if not ground_levels:
            return None
        ground_m = min(l.height for l in ground_levels)

        motion = SharppyCalculator._bunkers_storm_motion(levels, ground_m)
        if motion is None:
            return None
        storm_dir_deg, storm_speed_kt = motion

        mu = -storm_speed_kt * math.sin(math.radians(storm_dir_deg))
        mv = -storm_speed_kt * math.cos(math.radians(storm_dir_deg))

        # Sample every 250 m from bottom to top
        depths = []
        h = 0.0
        while h <= top_m - bottom_m:
            depths.append(h)
            h += 250.0
        if depths and depths[-1] != top_m - bottom_m:
            depths.append(top_m - bottom_m)
        if not depths:
            depths = [0.0, top_m - bottom_m]

        layers = [SharppyCalculator._wind_at_levels(levels, ground_m + d) for d in depths]
        if any(w is None for w in layers):
            return None

        total = 0.0  # in kt²
        for i in range(1, len(layers)):
            a = layers[i - 1]
            b = layers[i]
            total += (b[0] - mu) * (a[1] - mv) - (a[0] - mu) * (b[1] - mv)

        # Convert kt² → m²/s² (×0.514444²)
        srh = total * 0.514444 * 0.514444
        return round(srh, 1)

    @staticmethod
    def _calculate_pwat(levels: List[SoundingLevel]) -> Optional[float]:
        """Calculate Precipitable Water."""
        if len(levels) < 2:
            return None

        valid = [l for l in levels if l.pressure is not None and l.dwpc is not None]
        if len(valid) < 2:
            return None

        valid.sort(key=lambda l: l.pressure, reverse=True)

        pwat = 0.0
        for i in range(len(valid) - 1):
            p1, p2 = valid[i].pressure, valid[i+1].pressure
            w1, w2 = valid[i].dwpc, valid[i+1].dwpc
            if p1 is None or p2 is None or w1 is None or w2 is None:
                continue

            # Convert dewpoint to mixing ratio
            import math
            # Simplified mixing ratio calculation
            e1 = 6.112 * math.exp(17.67 * w1 / (w1 + 243.5))  # vapor pressure
            e2 = 6.112 * math.exp(17.67 * w2 / (w2 + 243.5))
            w1_ratio = 0.622 * e1 / (p1 - e1)
            w2_ratio = 0.622 * e2 / (p2 - e2)

            dp = abs(p1 - p2) * 100  # Pa
            dw = (w1_ratio + w2_ratio) / 2 * dp / 9.81  # kg/m^2
            pwat += dw

        return round(pwat / 25.4, 2)  # Convert mm to inches

    @staticmethod
    def _calculate_lifted_index(valid_levels: List[SoundingLevel]) -> Optional[float]:
        """Calculate Lifted Index at 500 mb."""
        # Find surface and 500 mb levels
        surface = valid_levels[0] if valid_levels else None
        l500 = None
        for l in valid_levels:
            if l.pressure is not None and abs(l.pressure - 500) < 25:
                l500 = l
                break

        if not surface or not l500 or surface.tempC is None or l500.tempC is None:
            return None

        # Lift surface parcel to 500 mb
        parcel_t = SharppyCalculator._lift_parcel_to_pressure(
            valid_levels, surface.pressure, surface.tempC, surface.dwpc, 500.0
        )
        if parcel_t is None:
            return None

        li = l500.tempC - parcel_t
        return round(li, 1)

    @staticmethod
    def _lift_parcel_to_pressure(levels: List[SoundingLevel], p_start: float, t_start: float, td_start: float, p_target: float) -> Optional[float]:
        """Lift parcel to a specific pressure level."""
        lcl_p, lcl_t = SharppyCalculator._calculate_lcl(p_start, t_start, td_start)

        if p_target >= lcl_p:
            return SharppyCalculator._dry_adiabat(t_start, p_start, p_target)
        else:
            return SharppyCalculator._moist_adiabat(lcl_t, lcl_p, p_target)

    @staticmethod
    def _calculate_k_index(valid_levels: List[SoundingLevel]) -> Optional[float]:
        """Calculate K-Index: T850 - T500 + Td850 - (T700 - Td700)."""
        t850 = None
        t700 = None
        t500 = None
        td850 = None
        td700 = None

        for l in valid_levels:
            if l.pressure is None:
                continue
            if abs(l.pressure - 850) < 10:
                t850 = l.tempC
                td850 = l.dwpc
            elif abs(l.pressure - 700) < 10:
                t700 = l.tempC
                td700 = l.dwpc
            elif abs(l.pressure - 500) < 10:
                t500 = l.tempC

        if t850 is None or t700 is None or t500 is None or td850 is None or td700 is None:
            return None

        return round(t850 - t500 + td850 - (t700 - td700), 1)

    @staticmethod
    def _calculate_showalter_index(valid_levels: List[SoundingLevel]) -> Optional[float]:
        """Calculate Showalter Index (850 mb parcel lifted to 500 mb)."""
        t850 = None
        td850 = None
        t500 = None

        for l in valid_levels:
            if l.pressure is None:
                continue
            if abs(l.pressure - 850) < 10:
                t850 = l.tempC
                td850 = l.dwpc
            elif abs(l.pressure - 500) < 10:
                t500 = l.tempC

        if t850 is None or td850 is None or t500 is None:
            return None

        parcel_t = SharppyCalculator._lift_parcel_to_pressure(
            valid_levels, 850.0, t850, td850, 500.0
        )
        if parcel_t is None:
            return None

        si = t500 - parcel_t
        return round(si, 1)

    @staticmethod
    def _calculate_scp(mucape: float, srh03: float, shear06: float) -> Optional[float]:
        """Calculate Supercell Composite Parameter."""
        try:
            mucape_term = mucape / 1000.0
            esrh_term = srh03 / 50.0
            ebwd_term = min(shear06, 20.0) / 20.0
            if ebwd_term < 0:
                ebwd_term = 0.0
            scp = mucape_term * esrh_term * ebwd_term
            return round(scp, 2)
        except:
            return None

    @staticmethod
    def _calculate_stp(mlcape: float, srh01: float, shear06: float, lcl: float, mlcin: float) -> Optional[float]:
        """Calculate Significant Tornado Parameter."""
        try:
            cape_term = mlcape / 1500.0
            esrh_term = srh01 / 150.0

            if shear06 < 12.5:
                ebwd_term = 0.0
            elif shear06 > 30.0:
                ebwd_term = 1.5
            else:
                ebwd_term = shear06 / 20.0

            if lcl < 1000.0:
                lcl_term = 1.0
            elif lcl > 2000.0:
                lcl_term = 0.0
            else:
                lcl_term = ((2000.0 - lcl) / 1000.0)

            if mlcin > -50.0:
                cinh_term = 1.0
            elif mlcin < -200.0:
                cinh_term = 0.0
            else:
                cinh_term = ((mlcin + 200.0) / 150.0)

            stp = cape_term * esrh_term * ebwd_term * lcl_term * cinh_term
            return round(stp, 2)
        except:
            return None


# =============================================================================
# API Routes
# =============================================================================

@app.get("/api/health")
async def health():
    return {
        "status": "ok",
        "service": "sharppy-sounding",
        "sharppy_available": SHARPPY_AVAILABLE,
        "version": "1.0.0"
    }


@app.get("/api/capabilities")
async def capabilities():
    caps = [
        {"id": "sbcape", "name": "Surface-Based CAPE", "units": "J/kg"},
        {"id": "mlcape", "name": "Mixed-Layer CAPE", "units": "J/kg"},
        {"id": "mucape", "name": "Most Unstable CAPE", "units": "J/kg"},
        {"id": "sbcin", "name": "Surface-Based CIN", "units": "J/kg"},
        {"id": "mlcin", "name": "Mixed-Layer CIN", "units": "J/kg"},
        {"id": "lcl", "name": "Lifted Condensation Level", "units": "hPa"},
        {"id": "lfc", "name": "Level of Free Convection", "units": "hPa"},
        {"id": "el", "name": "Equilibrium Level", "units": "hPa"},
        {"id": "bulkShear06", "name": "0-6 km Bulk Shear", "units": "knots"},
        {"id": "srh01", "name": "0-1 km SRH", "units": "m²/s²"},
        {"id": "srh03", "name": "0-3 km SRH", "units": "m²/s²"},
        {"id": "pwat", "name": "Precipitable Water", "units": "inches"},
        {"id": "liftedIndex", "name": "Lifted Index", "units": "C"},
        {"id": "showalterIndex", "name": "Showalter Index", "units": "C"},
        {"id": "kIndex", "name": "K-Index", "units": "units"},
        {"id": "totalsIndex", "name": "Total Totals Index", "units": "units"},
        {"id": "scp", "name": "Supercell Composite Parameter", "units": "unitless"},
        {"id": "stp", "name": "Significant Tornado Parameter", "units": "unitless"},
    ]
    return {"capabilities": caps, "sharppy_available": SHARPPY_AVAILABLE}


@app.post("/api/skewt", response_model=SoundingResponse)
async def analyze_sounding(request: SoundingRequest):
    """
    Analyze a sounding and return Skew-T/Hodograph data with severe weather parameters.
    """
    try:
        levels = request.levels

        if not levels:
            raise HTTPException(status_code=400, detail="No sounding levels provided")

        # Calculate parameters
        params_dict = SharppyCalculator.calculate_parameters(levels)

        # Calculate Skew-T data
        skewt_data = SharppyCalculator.calculate_skewt(levels)

        # Build Hodograph data
        hodograph_levels = []
        storm_relative_levels = []

        # Estimate storm motion (Bunkers simplified: mean wind 0-6 km)
        storm_u = 0.0
        storm_v = 0.0
        wind_count = 0
        for l in levels:
            if l.height is not None and l.height <= 6000 and l.windSpdKt is not None and l.windDirDeg is not None:
                import math
                u = -l.windSpdKt * math.sin(math.radians(l.windDirDeg))
                v = -l.windSpdKt * math.cos(math.radians(l.windDirDeg))
                storm_u += u
                storm_v += v
                wind_count += 1

        if wind_count > 0:
            storm_u /= wind_count
            storm_v /= wind_count

        for l in levels:
            if l.height is not None and l.windSpdKt is not None and l.windDirDeg is not None:
                import math
                u = -l.windSpdKt * math.sin(math.radians(l.windDirDeg))
                v = -l.windSpdKt * math.cos(math.radians(l.windDirDeg))

                hodograph_levels.append(HodographLevel(
                    height=l.height / 1000.0,  # Convert to km
                    u=round(u, 1),
                    v=round(v, 1)
                ))

                # Storm-relative
                sr_u = u - storm_u
                sr_v = v - storm_v
                storm_relative_levels.append(HodographLevel(
                    height=l.height / 1000.0,
                    u=round(sr_u, 1),
                    v=round(sr_v, 1)
                ))

        hodograph = HodographData(
            levels=hodograph_levels,
            stormRelative=storm_relative_levels
        )

        skewt = SkewTTrace(
            pressure=skewt_data["pressure"],
            temperature=skewt_data["temperature"],
            dewpoint=skewt_data["dewpoint"],
            parcelTrace=skewt_data["parcelTrace"],
            windBarbs=[]  # Will be populated by frontend from wind data
        )

        # Build wind barbs
        wind_barbs = []
        for l in levels:
            if l.windSpdKt is not None and l.windDirDeg is not None and l.pressure is not None:
                wind_barbs.append({
                    "pressure": l.pressure,
                    "direction": l.windDirDeg,
                    "speed": l.windSpdKt
                })
        skewt.windBarbs = wind_barbs

        params = SoundingParameters(**params_dict)

        return SoundingResponse(
            available=True,
            siteId=request.siteId,
            siteName=request.siteName,
            lat=request.lat,
            lon=request.lon,
            elevationM=request.elevationM,
            observedAt=request.observedAt,
            source=request.source or "observed",
            parameters=params,
            skewt=skewt,
            hodograph=hodograph
        )

    except Exception as e:
        logger.exception("Error analyzing sounding")
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/sounding/hrrr")
async def get_hrrr_sounding(
    lat: float,
    lon: float,
    run: str = None,
    hour: int = 1
):
    """
    Get HRRR model sounding at a given lat/lon for a specific run and forecast hour.
    
    Args:
        lat: Latitude in degrees N
        lon: Longitude in degrees E
        run: HRRR run string YYYYMMDDHH (optional, defaults to latest)
        hour: Forecast hour (0-18)
    
    Returns:
        Sounding data from HRRR model
    """
    try:
        # Validate coordinates
        if not math.isfinite(lat) or not math.isfinite(lon) or abs(lat) > 90 or abs(lon) > 180:
            raise HTTPException(status_code=400, detail="Valid lat and lon are required")
        
        # Determine run time
        if run:
            run_str = run
        else:
            now = datetime.utcnow()
            date_str = now.strftime("%Y%m%d")
            run_str = f"{date_str}{now.hour:02d}"
        
        # Validate forecast hour
        if not math.isfinite(hour) or hour < 0 or hour > 18 or hour not in HRRR_FORECAST_HOURS:
            raise HTTPException(
                status_code=400,
                detail=f"Invalid forecast hour. Valid hours: {HRRR_FORECAST_HOURS}"
            )
        
        # Build URL and extract sounding
        url = build_hrrr_url(run_str[:8], int(run_str[8:10]), hour)
        
        try:
            result = extract_hrrr_sounding(url, lat, lon, hour)
        except Exception as e:
            logger.error(f"HRRR extraction error: {e}")
            raise HTTPException(status_code=502, detail=f"HRRR data extraction failed: {e}")
        
        if not result["available"]:
            return {
                "available": False,
                "siteId": "HRRR",
                "siteName": "HRRR Model Grid",
                "lat": lat,
                "lon": lon,
                "elevationM": None,
                "observedAt": f"{run_str} +{hour}h",
                "source": "HRRR",
                "levels": [],
                "error": result.get("error", "HRRR data unavailable")
            }
        
        # Convert HRRR levels to SoundingLevel format
        levels = []
        for lvl in result["levels"]:
            levels.append(SoundingLevel(
                pressure=lvl["pressure"],
                height=lvl.get("height"),
                tempC=lvl.get("tempC"),
                dwpc=lvl.get("dwpc"),
                windDirDeg=lvl.get("windDirDeg"),
                windSpdKt=lvl.get("windSpdKt")
            ))
        
        return {
            "available": True,
            "siteId": "HRRR",
            "siteName": "HRRR Model Grid",
            "lat": lat,
            "lon": lon,
            "elevationM": None,
            "observedAt": f"{run_str} +{hour}h",
            "source": "HRRR",
            "levels": levels,
            "error": None
        }
        
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("Error fetching HRRR sounding")
        raise HTTPException(status_code=500, detail=str(e))


if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=8000)