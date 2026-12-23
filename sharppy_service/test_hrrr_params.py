#!/usr/bin/env python3
"""Test reading HRRR GRIB2 parameters individually from local file."""
import xarray as xr
import numpy as np

url = '/tmp/hrrr_20261221_t12z_f01.grib2'

params_to_try = [
    {'typeOfLevel': 'isobaricInhPa', 'shortName': 't'},
    {'typeOfLevel': 'isobaricInhPa', 'shortName': 'd'},
    {'typeOfLevel': 'isobaricInhPa', 'shortName': 'u'},
    {'typeOfLevel': 'isobaricInhPa', 'shortName': 'v'},
    {'typeOfLevel': 'isobaricInhPa', 'shortName': 'gh'},
]

for fbk in params_to_try:
    try:
        ds = xr.open_dataset(url, engine='cfgrib', filter_by_keys=fbk)
        vars_list = list(ds.data_vars)
        dims = dict(ds.dims)
        if vars_list:
            print(f"filter={fbk}: vars={vars_list} dims={dims}")
            for v in vars_list:
                print(f"  {v}: shape={ds[v].shape} dims={ds[v].dims}")
                if 'isobaricInhPa' in ds.dims:
                    levels = sorted(ds.isobaricInhPa.values)
                    print(f"    pressure levels: {levels[:5]}...{levels[-5:]} (count={len(levels)})")
        ds.close()
    except Exception as e:
        print(f"filter={fbk}: ERROR {type(e).__name__}: {str(e)[:100]}")
