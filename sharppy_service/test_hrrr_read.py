#!/usr/bin/env python3
"""Test reading HRRR GRIB2 file with xarray/cfgrib."""

import xarray as xr

url = '/tmp/hrrr_20261221_t12z_f01.grib2'

# Try heightAboveGround with stepType=instant
print("Trying heightAboveGround with stepType=instant:")
ds = xr.open_dataset(url, engine='cfgrib',
                     filter_by_keys={'typeOfLevel': 'heightAboveGround', 'stepType': 'instant'})
print(f'Variables: {list(ds.data_vars)}')
print(f'Dimensions: {dict(ds.dims)}')
print(f'heightAboveGround values: {sorted(ds.heightAboveGround.values)[:10]}...')
print(f'isobaricInhPa values: {sorted(ds.isobaricInhPa.values)[:10]}...')

# Try atmosphere level
print()
print('Trying atmosphere:')
ds2 = xr.open_dataset(url, engine='cfgrib',
                      filter_by_keys={'typeOfLevel': 'atmosphere', 'stepType': 'instant'})
print(f'Variables: {list(ds2.data_vars)}')
print(f'Dimensions: {dict(ds2.dims)}')
if 'isobaricInhPa' in ds2.dims:
    print(f'isobaricInhPa values: {sorted(ds2.isobaricInhPa.values)[:10]}...')
EOF