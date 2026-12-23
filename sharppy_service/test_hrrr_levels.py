#!/usr/bin/env python3
"""Search HRRR GRIB2 for temperature and wind parameters across typeOfLevels."""
import xarray as xr

url = '/tmp/hrrr_20261221_t12z_f01.grib2'

type_levels = [
    'atmosphere', 'heightAboveGround', 'surface', 'isobaricInhPa',
    'meanSea', 'sigma', 'atmosphereSingleLayer', 'isothermal',
    'depthBelowLand', 'cloudTop', 'cloudBase', 'nominalTop',
    'pressureFromGroundLayer', 'sigmaLayer', 'heightAboveGroundLayer'
]

for tl in type_levels:
    try:
        ds = xr.open_dataset(url, engine='cfgrib', filter_by_keys={'typeOfLevel': tl})
        vars_list = list(ds.data_vars)
        if vars_list:
            print(f"\ntypeOfLevel={tl}: vars={vars_list}")
            for v in vars_list:
                print(f"  {v}: shape={ds[v].shape} dims={ds[v].dims}")
                for coord in ds.coords:
                    if coord not in ['latitude', 'longitude', 'time', 'step', 'valid_time']:
                        try:
                            vals = sorted(ds[coord].values)
                            print(f"    {coord}: {vals[:5]}...{vals[-3:]} (n={len(vals)})")
                        except Exception:
                            pass
        ds.close()
    except Exception as e:
        pass  # silently skip
