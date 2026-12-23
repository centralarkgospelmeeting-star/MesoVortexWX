#!/usr/bin/env python3
"""Test HRRR GRIB2 file - check all available variables."""
import xarray as xr

url = '/tmp/hrrr_20261221_t12z_f01.grib2'

# Try all possible typeOfLevel values
type_levels = [
    'isobaricInhPa', 'heightAboveGround', 'surface', 'atmosphere',
    'meanSea', 'sigma', 'depthBelowLand', 'cloudTop', 'cloudBase',
    'isothermal', 'pressureFromGroundLayer', 'sigmaLayer',
    'equilibrium', 'freeConvection', 'nominalTop', 'isothermZero',
    'highestTroposphericFreezing', 'adiabaticCondensation',
    'unknown'
]

for tl in type_levels:
    try:
        ds = xr.open_dataset(url, engine='cfgrib',
                             filter_by_keys={'typeOfLevel': tl})
        vars_list = list(ds.data_vars)
        if vars_list:
            print(f'typeOfLevel={tl}: {vars_list}')
            for v in vars_list:
                print(f'  {v}: {ds[v].dims} shape={ds[v].shape}')
        ds.close()
    except Exception as e:
        pass  # Silently skip types that don't exist