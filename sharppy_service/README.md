# SHARPpy Sounding Analysis Service

Python microservice wrapping SHARPpy (Sounding/Hodograph Analysis and Research Program in Python)
for MesoVortexWX atmospheric sounding analysis.

## Overview

This service provides scientific sounding analysis using SHARPpy, an open-source
toolkit developed by the atmospheric science community (SPC, UW-Madison, NASA GSFC,
OU School of Meteorology).

## License

SHARPpy is open source. See LICENSE.rst in the SHARPpy repository.
https://github.com/sharppy/SHARPpy

## Requirements

- Python 3.9+
- numpy>=1.15
- scipy
- requests

## Installation

```bash
cd /home/elhanan/Documents/GitHub/mesovortexWX/sharppy_service
pip install -r requirements.txt
python app.py
```

## API Endpoints

### POST /api/skewt
Calculate Skew-T sounding parameters from observed or model profile data.

Request:
```json
{
  "siteId": "KLZK",
  "siteName": "Little Rock, AR",
  "lat": 34.73,
  "lon": -92.22,
  "elevationM": 81,
  "observedAt": "2026-12-21T12:00:00Z",
  "source": "RAOB",
  "levels": [
    {"pressure": 1000, "height": 73, "tempC": 15.2, "dwpc": 12.1, "windDirDeg": 180, "windSpdKt": 10},
    ...
  ]
}
```

Response:
```json
{
  "available": true,
  "siteId": "KLZK",
  "siteName": "Little Rock, AR",
  "observedAt": "2026-12-21T12:00:00Z",
  "parameters": {
    "sbcape": 1250.5,
    "mlcape": 980.3,
    "mucape": 1850.7,
    "sbcin": -15.2,
    "mlcin": -8.5,
    "mucin": -22.1,
    "lcl": 950.0,
    "lfc": 880.0,
    "el": 150.0,
    "bulkShear06": 35.5,
    "srh01": 150.2,
    "srh03": 250.8,
    "pwat": 1.85,
    "liftedIndex": -4.2,
    "showalterIndex": -2.1,
    "kIndex": 28.5,
    "totalsIndex": 45.0
  },
  "skewt": {
    "pressure": [1000, 950, 900, ...],
    "temperature": [15.2, 12.5, 8.1, ...],
    "dewpoint": [12.1, 8.2, 3.5, ...],
    "parcelTrace": [15.2, 14.8, 13.2, ...],
    "windBarbs": [[1000, 180, 10], [950, 185, 12], ...]
  },
  "hodograph": {
    "levels": [
      {"height": 0, "u": -10.0, "v": 0.0},
      {"height": 1000, "u": -8.5, "v": 1.2}
    ],
    "stormRelative": [
      {"height": 0, "u": -8.5, "v": 2.0},
      ...
    ]
  }
}
```

### GET /api/health
Health check endpoint.

### GET /api/capabilities
List available SHARPpy calculation modules.

## Architecture

```
MesoVortexWX Next.js Frontend
        |
        | HTTP (JSON)
        v
SHARPpy Python Service (FastAPI)
        |
        | Calculations
        v
SHARPpy Library (sharptab.params, thermo, interp, winds, profile)
```

## Data Flow

1. Frontend requests sounding data (observed RAOB or model HRRR/RAP/GFS)
2. Frontend sends profile data to SHARPpy service
3. SHARPpy calculates thermodynamic parameters, Skew-T traces, Hodograph data
4. Frontend renders Skew-T and Hodograph visualizations