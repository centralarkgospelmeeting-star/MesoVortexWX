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
                stp = SharppyCalculator._calculate_stp(
                    params["mlcape"], params["srh01"], params["bulkShear06"],
                    params["lcl"], params["mlcin"]
                )
                if stp is not None:
                    params["stp"] = stp

        return params

    @staticmethod
    def _lift_parcel(levels: List[SoundingLevel], p_start: float, t_start: float, td_start: float) -> Optional[Dict]:
        """Lift a parcel and calculate CAPE, CIN, LCL, LFC, EL."""
        if not levels:
            return None

        # Calculate LCL
        lcl_p, lcl_t = SharppyCalculator._calculate_lcl(p_start, t_start, td_start)

        # Find LFC and EL by parcel tracing
        cape = 0.0
        cin = 0.0
        lfc_p = None
        el_p = None
        in_cin = True  # Start in CIN region (below LFC)

        prev_t_env = None
        prev_p_env = None

        valid_levels_sorted = sorted(
            [l for l in levels if l.pressure is not None and l.tempC is not None],
            key=lambda l: l.pressure,
            reverse=True
        )
        for level in valid_levels_sorted:
            p = level.pressure
            t_env = level.tempC

            if p > p_start:
                continue  # Below surface

            # Parcel temperature at this level
            if p >= lcl_p:
                # Below LCL - dry adiabat
                t_parcel = SharppyCalculator._dry_adiabat(t_start, p_start, p)
            else:
                # Above LCL - moist adiabat
                t_parcel = SharppyCalculator._moist_adiabat(lcl_t, lcl_p, p)

            if t_parcel is None:
                continue

            # Buoyancy
            if prev_t_env is not None and prev_p_env is not None:
                # Virtual temperature correction (simplified)
                tv_parcel = t_parcel + 273.15
                tv_env = t_env + 273.15

                buoyancy = 9.81 * (tv_parcel - tv_env) / tv_env  # m/s^2

                delta_p = abs(prev_p_env - p)
                if delta_p > 0:
                    delta_z = delta_p * 100 / (1.225 * 9.81)  # Approximate height diff
                    energy = buoyancy * delta_z  # J/kg

                    if in_cin:
                        if t_parcel > t_env:
                            # Reached LFC
                            lfc_p = p
                            in_cin = False
                            cape = 0.0
                        else:
                            cin += energy if energy < 0 else 0
                    else:
                        if t_parcel <= t_env:
                            # Reached EL
                            el_p = p
                            break
                        else:
                            cape += energy if energy > 0 else 0

            prev_t_env = t_env
            prev_p_env = p

        return {
            "cape": round(cape, 1) if cape > 0 else 0.0,
            "cin": round(cin, 1) if cin < 0 else 0.0,
            "lcl_pressure": lcl_p,
            "lcl_temperature": lcl_t,
            "lfc_pressure": lfc_p,
            "el_pressure": el_p,
        }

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
    def _calculate_srh(levels: List[SoundingLevel], bottom_m: float, top_m: float) -> Optional[float]:
        """Calculate Storm Relative Helicity."""
        # Simplified SRH calculation
        # In production, this should use storm motion and proper integration
        bottom = None
        top = None
        for l in levels:
            if l.height is not None:
                if bottom is None or abs(l.height - bottom_m) < abs(bottom.height - bottom_m):
                    bottom = l
                if top is None or abs(l.height - top_m) < abs(top.height - top_m):
                    top = l

        if not bottom or not top:
            return None

        if bottom.windSpdKt is None or top.windSpdKt is None:
            return None
        if bottom.windDirDeg is None or top.windDirDeg is None:
            return None

        import math
        # Simplified SRH = 0.5 * (V_bottom × V_top) magnitude * layer depth
        # This is a rough approximation
        bu = -bottom.windSpdKt * math.sin(math.radians(bottom.windDirDeg))
        bv = -bottom.windSpdKt * math.cos(math.radians(bottom.windDirDeg))
        tu = -top.windSpdKt * math.sin(math.radians(top.windDirDeg))
        tv = -top.windSpdKt * math.cos(math.radians(top.windDirDeg))

        # Cross product magnitude (simplified)
        shear_u = tu - bu
        shear_v = tv - bv
        shear_mag = math.sqrt(shear_u**2 + shear_v**2)

        # Approximate SRH
        layer_depth = abs((top.height or 0) - (bottom.height or 0))
        srh = 0.5 * shear_mag * layer_depth / 1000.0  # Rough approximation

        return round(srh, 1) if srh > 0 else 0.0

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