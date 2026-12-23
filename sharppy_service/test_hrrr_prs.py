#!/usr/bin/env python3
"""Test reading HRRR pressure-level GRIB2 parameters."""
import xarray as xr
import numpy as np

url = '/tmp/hrrr_prs_20261221_t12z_f01.grib2'

# Try reading all isobaricInhPa data at once
try:
    ds = xr.open_dataset(url, engine='cfgrib', filter_by_keys={'typeOfLevel': 'isobaricInhPa'})
    vars_list = list(ds.data_vars)
    print(f"typeOfLevel=isobaricInhPa: vars={vars_list}")
    for v in vars_list:
        print(f"  {v}: shape={ds[v].shape} dims={ds[v].dims}")
    if 'isobaricInhPa' in ds.dims:
        levels = sorted(ds.isobaricInhPa.values)
        print(f"  pressure levels: {levels[:5]}...{levels[-5:]} (count={len(levels)})")
    ds.close()
except Exception as e:
    print(f"typeOfLevel=isobaricInhPa: ERROR {type(e).__name__}: {str(e)[:200]}")
