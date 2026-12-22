#!/usr/bin/env python3
"""
HRRR GRIB2 Decoder for MesoVortexWX SHARPpy Service

Extracts atmospheric sounding profiles from NOAA HRRR GRIB2 files
using the cfgrib/xarray stack. Returns sounding levels in the format
expected by the MesoVortexWX frontend.

License: SHARPpy is open source. See https://github.com/sharppy/SHARPpy
"""

import logging
import math
from typing import List, Optional, Tuple
from datetime import datetime, timedelta

import numpy as np
import xarray as xr

logger = logging.getLogger("sharppy_service.hrrr_decoder")

# HRRR CONUS grid definition
HRRR_LAT_MIN = 15.0
HRRR_LAT_MAX = 55.0
HRRR_LON_MIN = -130.0
HRRR_LON_MAX = -60.0
HRRR_RESOLUTION = 0.03  # degrees

# Pressure levels in hPa that HRRR provides
HRRR_PRESSURE_LEVELS = [
    1000, 975, 950, 925, 900, 875, 850, 800, 750, 700,
    650, 600, 550, 500, 450, 400, 350, 300, 250, 200,
    150, 100, 50
]

# GRIB2 parameter codes for HRRR
# Temperature: paramId=7 (or parameterName="Temperature")
# Dewpoint: paramId=150 (or parameterName="Dewpoint temperature")  
# u-component wind: paramId=2 (or parameterName="u-component of wind")
# v-component wind: paramId=3 (or parameterName="v-component of wind")
# Geopotential height: paramId=6 (or parameterName="Geopotential height")


def find_nearest_grid_point(lat: float, lon: float) -> tuple[float, float]:
    """Find the nearest HRRR CONUS grid point to the given lat/lon."""
    clamped_lat = max(HRRR_LAT_MIN, min(HRRR_LAT_MAX, lat))
    clamped_lon = max(HRRR_LON_MIN, min(HRRR_LON_MAX, lon))
    
    grid_lat = round((clamped_lat - HRRR_LAT_MIN) / HRRR_RESOLUTION) * HRRR_RESOLUTION + HRRR_LAT_MIN
    grid_lon = round((clamped_lon - HRRR_LON_MIN) / HRRR_RESOLUTION) * HRRR_RESOLUTION + HRRR_LON_MIN
    
    return grid_lat, grid_lon


def extract_hrrr_sounding(
    grib2_path: str,
    lat: float,
    lon: float,
    forecast_hour: int
) -> dict:
    """
    Extract a sounding profile from an HRRR GRIB2 file at the nearest grid point.
    
    Args:
        grib2_path: Path to the HRRR GRIB2 file
        lat: Latitude in degrees N
        lon: Longitude in degrees E (negative for west)
        forecast_hour: Forecast hour (0-18)
    
    Returns:
        Dict with 'available', 'levels', 'error' keys
    """
    try:
        ds = xr.open_dataset(grib2_path, engine="cfgrib", 
                            filter_by_keys={
                                "typeOfLevel": "isobaricInhPa",
                                "step": forecast_hour
                            })
    except Exception as e:
        logger.error(f"Failed to open GRIB2 file: {e}")
        return {"available": False, "levels": [], "error": f"Failed to open GRIB2: {e}"}
    
    try:
        grid_lat, grid_lon = find_nearest_grid_point(lat, lon)
        
        # Select nearest grid point
        ds_point = ds.sel(latitude=grid_lat, longitude=grid_lon, method="nearest")
        
        levels = []
        for pressure in HRRR_PRESSURE_LEVELS:
            try:
                # Extract temperature, dewpoint, u, v at this pressure level
                t = float(ds_param(ds_point, "t", pressure))
                td = float(ds_param(ds_point, "d", pressure))  # dewpoint
                u = float(ds_param(ds_point, "u", pressure))
                v = float(ds_param(ds_point, "v", pressure))
                gh = float(ds_param(ds_point, "gh", pressure))  # geopotential height
                
                # Convert dewpoint from K to C if needed
                td_c = td - 273.15 if td > 200 else td
                t_c = t - 273.15 if t > 200 else t
                
                # Calculate wind speed and direction from u, v
                wind_spd_kt = math.sqrt(u**2 + v**2) * 1.94384  # m/s to knots
                wind_dir_deg = (270 - math.degrees(math.atan2(v, u))) % 360
                
                levels.append({
                    "pressure": float(pressure),
                    "height": float(gh) if gh else None,  # meters
                    "tempC": round(t_c, 1),
                    "dwpc": round(td_c, 1),
                    "windDirDeg": round(wind_dir_deg, 1),
                    "windSpdKt": round(wind_spd_kt, 1),
                })
            except Exception as e:
                logger.debug(f"Skipping level {pressure} hPa: {e}")
                continue
        
        ds.close()
        
        if not levels:
            return {"available": False, "levels": [], "error": "No valid levels extracted"}
        
        return {"available": True, "levels": levels, "error": None}
        
    except Exception as e:
        logger.error(f"Error extracting sounding: {e}")
        return {"available": False, "levels": [], "error": str(e)}


def ds_param(ds, param_name: str, pressure: float) -> float:
    """Extract a parameter value at a given pressure level from an xarray dataset."""
    try:
        # Try different parameter name conventions
        for var_name in [param_name, f"{param_name}", param_name.upper()]:
            if var_name in ds:
                data = ds[var_name].sel(isobaricInhPa=pressure)
                if hasattr(data, 'values'):
                    val = float(data.values)
                    if not math.isnan(val):
                        return val
        return float('nan')
    except Exception:
        return float('nan')


def build_hrrr_url(run_date: str, run_hour: int, forecast_hour: int) -> str:
    """
    Build the NOAA HRRR GRIB2 URL for a given run and forecast hour.
    
    Args:
        run_date: Date string YYYYMMDD
        run_hour: Run hour (0-23)
        forecast_hour: Forecast hour (0-18)
    
    Returns:
        URL to the HRRR GRIB2 file
    """
    return (
        f"https://hrrr.ncep.noaa.gov/hrrr.{run_date}/conus/"
        f"hrrr.t{run_hour:02d}z.wrfnatcf{forecast_hour:02d}.grib2"
    )


def parse_hrrr_run(run_str: str) -> tuple[str, int]:
    """Parse a run string YYYYMMDDHH into date and hour components."""
    if len(run_str) != 10:
        raise ValueError(f"Invalid run format: {run_str}, expected YYYYMMDDHH")
    date_str = run_str[:8]
    hour = int(run_str[8:10])
    return date_str, hour


__all__ = [
    "find_nearest_grid_point",
    "extract_hrrr_sounding",
    "build_hrrr_url",
    "parse_hrrr_run",
    "HRRR_PRESSURE_LEVELS",
]