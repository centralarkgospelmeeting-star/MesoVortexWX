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
import os
import tempfile
from typing import List, Optional, Tuple
from datetime import datetime, timedelta

import numpy as np
import requests
import xarray as xr

logger = logging.getLogger("sharppy_service.hrrr_decoder")

# HRRR CONUS grid definition
HRRR_LAT_MIN = 15.0
HRRR_LAT_MAX = 55.0
HRRR_LON_MIN = -130.0
HRRR_LON_MAX = -60.0
HRRR_RESOLUTION = 0.03  # degrees (~3 km)

# Pressure levels in hPa that HRRR provides
HRRR_PRESSURE_LEVELS = [
    1000, 975, 950, 925, 900, 875, 850, 800, 750, 700,
    650, 600, 550, 500, 450, 400, 350, 300, 250, 200,
    150, 100, 50
]

# HRRR data source: NOAA AWS S3 (public, no API key required)
HRRR_S3_BUCKET = "https://noaa-hrrr-bdp-pds.s3.amazonaws.com"


def find_nearest_grid_point(lat: float, lon: float) -> tuple[int, int, float, float]:
    """
    Find the nearest HRRR CONUS grid point indices to the given lat/lon.

    HRRR GRIB2 files use 2D latitude/longitude arrays with longitude in 0-360
    format. Returns (y_index, x_index, grid_lat, grid_lon_0to360).
    """
    clamped_lat = max(HRRR_LAT_MIN, min(HRRR_LAT_MAX, lat))
    # Convert lon to 0-360 for comparison with GRIB2 coordinates
    lon_360 = lon % 360.0
    clamped_lon = max(HRRR_LON_MIN % 360.0, min(HRRR_LON_MAX % 360.0, lon_360))

    return clamped_lat, clamped_lon


def download_hrrr_file(url: str, dest_dir: str = None) -> str:
    """
    Download an HRRR GRIB2 file to a temporary location.

    Args:
        url: URL of the GRIB2 file
        dest_dir: Directory to save the file (defaults to system temp)

    Returns:
        Local path to the downloaded file
    """
    if dest_dir is None:
        dest_dir = tempfile.gettempdir()

    filename = os.path.basename(url)
    local_path = os.path.join(dest_dir, filename)

    # Skip download if file already exists
    if os.path.exists(local_path) and os.path.getsize(local_path) > 0:
        logger.debug(f"Using cached file: {local_path}")
        return local_path

    logger.info(f"Downloading HRRR file: {url}")
    resp = requests.get(url, stream=True, timeout=120)
    resp.raise_for_status()

    with open(local_path, 'wb') as f:
        for chunk in resp.iter_content(chunk_size=1024 * 1024):
            if chunk:
                f.write(chunk)

    logger.info(f"Downloaded {os.path.getsize(local_path)} bytes to {local_path}")
    return local_path


def extract_hrrr_sounding(
    grib2_url: str,
    lat: float,
    lon: float,
    forecast_hour: int
) -> dict:
    """
    Extract a sounding profile from an HRRR GRIB2 file at the nearest grid point.

    Args:
        grib2_url: URL of the HRRR GRIB2 file (pressure-level wrfprsf file)
        lat: Latitude in degrees N
        lon: Longitude in degrees E (negative for west)
        forecast_hour: Forecast hour (0-18)

    Returns:
        Dict with 'available', 'levels', 'error' keys
    """
    local_path = None
    try:
        # Download the file first (cfgrib cannot open remote URLs)
        local_path = download_hrrr_file(grib2_url)

        # Open with cfgrib, filtering to isobaric (pressure) levels
        ds = xr.open_dataset(
            local_path,
            engine="cfgrib",
            filter_by_keys={"typeOfLevel": "isobaricInhPa"},
        )

        lat2d = ds.latitude.values
        lon2d = ds.longitude.values

        # Target coordinates (convert lon to 0-360 to match GRIB2)
        target_lat = max(HRRR_LAT_MIN, min(HRRR_LAT_MAX, lat))
        target_lon_360 = lon % 360.0

        # Find nearest grid point by Euclidean distance on lat/lon
        dist = np.sqrt((lat2d - target_lat) ** 2 + (lon2d - target_lon_360) ** 2)
        y_idx, x_idx = np.unravel_index(np.argmin(dist), dist.shape)
        grid_lat = float(lat2d[y_idx, x_idx])
        grid_lon_360 = float(lon2d[y_idx, x_idx])
        grid_lon = grid_lon_360 - 360.0 if grid_lon_360 > 180.0 else grid_lon_360

        logger.debug(
            f"Nearest grid point: y={y_idx}, x={x_idx}, "
            f"lat={grid_lat:.4f}, lon={grid_lon:.4f}"
        )

        # Select by index (2D lat/lon cannot be used with .sel())
        ds_point = ds.isel(y=int(y_idx), x=int(x_idx))

        levels = []
        for pressure in HRRR_PRESSURE_LEVELS:
            try:
                t = _get_param(ds_point, "t", pressure)
                td = _get_param(ds_point, "dpt", pressure)  # dewpoint variable is 'dpt'
                u = _get_param(ds_point, "u", pressure)
                v = _get_param(ds_point, "v", pressure)
                gh = _get_param(ds_point, "gh", pressure)  # geopotential height

                if t is None or td is None:
                    continue

                # Convert to Celsius for sanity check and output
                t_c = t - 273.15 if t > 200 else t
                td_c = td - 273.15 if td > 200 else td

                # GRIB2 may use missing value flags (e.g., very high dewpoint
                # at upper levels). Sanity-check ranges.
                if td_c is not None and (td_c > 50.0 or td_c < -100.0):
                    td_c = None  # Treat dewpoint as missing
                if t_c < -100.0 or t_c > 60.0:
                    continue  # Skip level entirely if temperature is invalid

                # Calculate wind speed and direction from u, v (m/s -> knots)
                if u is not None and v is not None:
                    wind_spd_kt = math.sqrt(u**2 + v**2) * 1.94384
                    wind_dir_deg = (270 - math.degrees(math.atan2(v, u))) % 360
                else:
                    wind_spd_kt = None
                    wind_dir_deg = None

                levels.append({
                    "pressure": float(pressure),
                    "height": float(gh) if gh is not None else None,
                    "tempC": round(t_c, 1),
                    "dwpc": round(td_c, 1) if td_c is not None else None,
                    "windDirDeg": round(wind_dir_deg, 1) if wind_dir_deg is not None else None,
                    "windSpdKt": round(wind_spd_kt, 1) if wind_spd_kt is not None else None,
                })
            except Exception as e:
                logger.debug(f"Skipping level {pressure} hPa: {e}")
                continue

        ds.close()

        if not levels:
            return {"available": False, "levels": [], "error": "No valid levels extracted"}

        return {"available": True, "levels": levels, "error": None}

    except Exception as e:
        logger.error(f"Error extracting HRRR sounding: {e}")
        return {"available": False, "levels": [], "error": str(e)}
    finally:
        # Clean up downloaded file
        if local_path and os.path.exists(local_path):
            try:
                os.remove(local_path)
            except OSError:
                pass


def _get_param(ds, param_name: str, pressure: float) -> Optional[float]:
    """
    Extract a parameter value at a given pressure level from an xarray dataset.
    Returns None if the parameter or level is not available.
    """
    try:
        if param_name not in ds:
            return None
        data = ds[param_name].sel(isobaricInhPa=float(pressure))
        val = float(data.values)
        if math.isnan(val):
            return None
        return val
    except Exception:
        return None


def build_hrrr_url(run_date: str, run_hour: int, forecast_hour: int) -> str:
    """
    Build the NOAA HRRR GRIB2 URL for a given run and forecast hour.

    Uses the pressure-level (wrfprsf) file which contains temperature,
    dewpoint, wind, and geopotential height at isobaric levels.

    Args:
        run_date: Date string YYYYMMDD
        run_hour: Run hour (0-23)
        forecast_hour: Forecast hour (0-18)

    Returns:
        URL to the HRRR GRIB2 file on NOAA AWS S3
    """
    return (
        f"{HRRR_S3_BUCKET}/hrrr.{run_date}/conus/"
        f"hrrr.t{run_hour:02d}z.wrfprsf{forecast_hour:02d}.grib2"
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
    "download_hrrr_file",
]
