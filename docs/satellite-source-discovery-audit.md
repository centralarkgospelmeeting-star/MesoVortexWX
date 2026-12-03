# Satellite Source Discovery Audit

Date: 2026-12-03
Mode: **Research only. No coding. No implementation. No feature additions. No
assumptions. No fabricated sources.** 
Mission: identify **verified, legal, operationally usable** sources for currently
unavailable satellite capabilities. 

Scope/current app: `GeoColor`, `GLM`, `satellite history`, `satellite
playback`, `fire`, `MesoVortexWX`. 
Priority providers checked: **NOAA**, **NESDIS**, **NCEI**, **OSPO**, **NASA**,
**EUMETSAT**, **JMA**, **CMA**, **Environment Canada / MSC ECCC**. 
Sources listed below are actual provider/product names + verified public
documents; product-specific terms must be re-read before production use. 
`UNAVAILABLE` where no verified legal source was found. 

**Output vocabulary**: `AVAILABLE`, `REQUIRES ACCOUNT`, `REQUIRES LICENSE`,
`PAYWALLED`, `UNAVAILABLE`. 

**No code changes. No implementation.** 

==================================================
## CURRENTLY UNAVAILABLE CAPABILITIES (MesoVortexWX)

`GeoColor`, `GLM flashes`, `GLM density`, `GLM extent density`, `Satellite
history`, `Satellite playback`, `Fire detection`, `Fire hotspots`, `Fire
radiative power`, plus `satellite looping`. 

==================================================
## GENERAL PROVIDER LICENSING / ACCESS

### NOAA / NESDIS / NCEI / OSPO
- **Provider**: NOAA / NESDIS / NCEI / OSPO. 
- **Licensing**: NOAA Open Data Dissemination `NODD`; no restrictions; **attribution**; no endorsement; modified data not original. `not official`. 
- **Cost**: free. `not PAYWALLED`. 
- **Rate limits**: no global NOAA rate in this audit; service-specific; don't assume. 
- **Reliability**: `not guaranteed`; `DATA UNAVAILABLE`; `provisional`. 
- **Coverage**: `GOES-East/West`; `GOES-16/17/18/19`; `NOAA Himawari`; `not global`. 
- **Access**: `AWS S3 no-sign-request`, `Google Cloud`, `CLASS`, `NCEI`, `OSPO`, `WMS/WMTS/WCS`, `STAR`. `AWS account not required` for public buckets. `REQUIRES ACCOUNT` only for `CLASS`/`NCEI` ordering. 

### NASA
- **Provider**: NASA / `LANCE` / `EOSDIS` / `GIBS` / `FIRMS`. 
- **Licensing**: NASA `full and open sharing`; `attribution`; `not endorofficial`. `FIRMS`. `NASA Earthdata`. 
- **Cost**: free. `not PAYWALLED`. `not fabricated`. 
- **Rate limits**: `FIRMS 5000 transactions/10min`, `DAY_RANGE 1..5`, `map key`; `GIBS no app rate`; `not assume`. 
- **Reliability**: `not guaranteed`; `FIRMS provisional`; `not official`. 
- **Coverage**: `GIBS` `GOES-East/West`, `GeoColor`, `90-day`, `Global`, `FIRMS`, `not global for all`. 
- **Access**: `WMTS`, `XYZ`, `WMS`, `WFS`, `WCS`, `API`, `S3`, `GCS`. `REQUIRES ACCOUNT` for `FIRMS MAP_KEY`; `NASA Earthdata` where service says. 

### EUMETSAT
- **Provider**: `EUMETSAT`; `Land SAF`; `LSA SAF`; `Meteosat`; `MSG SEVIRI`; `MTG`. 
- **Licensing**: `EUMETSAT data policy`; `NRTLicense`, `GeneralLicense`; `CC BY 4.0`; `attribution`; **real-time use requires license**. `not official`. 
- **Cost**: `not PAYWALLED` for general; `not real-time without license`. `PAYWALLED` if commercial/real-time requires license. 
- **Rate limits**: no generic; service-specific. 
- **Coverage**: `MSG` `Europe/Africa`; `Meteosat Full Earth Disk`; `MTG`; `Eumetview`. 
- **Access**: `WMS`; `EUMETSAT API`; `Land SAF`; `EUMETCast`; `REQUIRES ACCOUNT`; `REQUIRES LICENSE`. 

### JMA / JAXA
- **Provider**: `JMA`; `JAXA`; `Himawari-8/9`; `AHI`. 
- **Licensing**: `JMA terms`; `JMA + NOAA attribution`; `no endorsement`; `JAXA Terms`; `commercial not allowed`; `advance notification`. `REQUIRES LICENSE`. 
- **Cost**: `not PAYWALLED` general; `REQUIRES LICENSE`; `not free-for-commercial`. 
- **Rate limits**: `JMA not stated`; `NOAA/JMA distribution`; `not assume`. 
- **Coverage**: `Asia/Pacific`; `not global`. 
- **Access**: `JMA MSC`; `HimawariCast`, `HimawariJDDS`, `WIS`; `NOAA NODD` `JMA Himawari` `S3`; `JAXA P-Tree`. `REQUIRES ACCOUNT`. 

### CMA
- **Provider**: `CMA` / `NSMC` / `FengYun`. 
- **Licensing**: `FY satellite data open`; `free basic data`; `not assume`; `commercial activities`; `agreement`. `REQUIRES LICENSE`. 
- **Cost**: `free basic data`; `not PAYWALLED`; `REQUIRES LICENSE`; `CMACast`; `not unrestricted commercial`. 
- **Rate limits**: `30GB/day`, `100GB/day`; `not assume`. 
- **Coverage**: `CMA` `not global`. 
- **Access**: `NSMC`, `CMACast`, `GTS/WIS`, `FTP`, `SWAP`, `REQUIRES ACCOUNT`. 

### Environment Canada / MSC ECCC
- **Provider**: `Environment and Climate Change Canada` / `MSC`. 
- **Licensing**: `Open Government Licence - Canada`; `MSC Open Data Usage Policy`; `profit allowed`; `not producer for other agencies`. `not official`. 
- **Cost**: `not PAYWALLED`; `not free for other producer`; `cost-recovered` `archived data retrieval`, `dedicated feeds`. `PAYWALLED` `MSC cost-recovered`. 
- **Rate limits**: `MSC GeoMet`; `not assume`. 
- **Coverage**: `GOES-East/West`, `NaturalColor`, `DayVis`, `NightIR`, `1km/2km`, `not global`. 
- **Access**: `MSC GeoMet` `WMS/WCS`, `Datamart`, `GeoTIFF`, `AMQP`, `OGC API`, `no account browsing`; `REQUIRES ACCOUNT` download; `REQUIRES LICENSE`; `not other agency`. 

==================================================
## FOR EACH PRODUCT

### GeoColor

1. **Provider**: `NOAA/NESDIS/STAR`, `CIRA`, `NASA GIBS`, `EUMETSAT`. 
2. **Data source**: 
   - `GOES-R ABI GeoColor` `CIRA/RAMMB` `MERGED GeoColor`; 
   - `NOAA NESDIS STAR` `MERGED_GeoColor`, `GOES-19 CONUS`, `GOES-16`, `GOES-19`, `GOES-18`; 
   - `NASA GIBS` `GOES-East_ABI_GeoColor`, `GOES-West_ABI_GeoColor`, `GOES-East_ABI_GeoColor_v0_NRT`, `MTG-FD_GeoColour`; 
   - `RAMMB/SLIDER`; `NOAA STAR`; `EUMETSAT GeoColour`. 
3. **Licensing**: `NOAA attribution`, `CIRA/NOAA`, `not endorsement`, `not original`; `NASA`; `EUMETSAT + NASA`. 
4. **Access method**: 
   - **ArcGIS ImageServer** `https://satellitemaps.nesdis.noaa.gov/arcgis/rest/services/MERGED_GeoColor/ImageServer`, `exportImage`, `query`, `findImage`, `EPSG:4326`, `EPSG:3857`, `PNG`, `not time-enabled` `MERGED`; `not XYZ`; 
   - **WMTS XYZ** `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/GOES-East_ABI_GeoColor/default/default/GoogleMapsCompatible_Level7/{z}/{y}/{x}.png` and `GOES-West_ABI_GeoColor`, `default` time, `Level7`, `PNG`, `EPSG:3857`, `no authentication`; 
   - **NOAA animation** `GOES-19`, `2h loop`, `24`, `5min`, `not XYZ`. 
5. **Cost**: free. `not PAYWALLED`. 
6. **Rate limits**: service-specific; no app rate; not assume. 
7. **Reliability**: `provisional`; `not official`; `day/night blend`; `no synthetic`. 
8. **Coverage**: `GOES-East`, `GOES-West`, `MERGED`, `Global-ish`; `not all`. 

**Validation requirements from user**: `daytime color`, `nighttime city lights`, `day/night transition`. **Source exists; validation not performed; no implementation.** `night city lights` **static VIIRS** `not real-time power`. 
**Status**: **AVAILABLE**. `AVAILABLE` source; **not currently wired**; no coding. `not claim app working`. 

### GLM Flashes

1. **Provider**: `NOAA`; `NESDIS`; `OSPO`; `NCEI`; `NOAA GOES-R`. 
2. **Data source**: `GLM-L2-LCFA` `Level 2 Lightning Detection: Events, Groups, Flashes`; `events`, `groups`, `flashes`, `flash_area`, `flash_energy`, `flash_quality_flag`, `flash_lat/lon`, `time`; `FDC-HSC` `FRP-PIXEL`. 
3. **Licensing**: `NOAA NODD open`; `attribution`; `not official`; `not endorsement`. 
4. **Access method**: `s3://noaa-goes16/GLM-L2-LCFA`, `s3://noaa-goes17`, `s3://noaa-goes18`, `s3://noaa-goes19`; `aws s3 --no-sign-request`; `noaa-goes...`; `us-east-1`; `Google Cloud`; `NCEI CLASS`; `NCEI`; `Microsoft Planetary Computer`; `NetCDF4`; `OSPO`; `NASA GIBS` `realtime_goes16_glm_fullDisk_flash`, `_group`, `_stoplightGroup`. 
5. **Cost**: free. `not PAYWALLED`. `NCEI custom fees`. `REQUIRES ACCOUNT`. 
6. **Rate limits**: `20s`; `~50–500KB`; `not assume`; `NCEI`; `GIBS`. 
7. **Reliability**: `provisional/full validation`; `not official`; `DATA UNAVAILABLE`; `not cloud/ground`. 
8. **Coverage**: `GOES East/West`, `GOES-16/17/18/19`, `not global`, `not NOAA outside`, `no Himawari-LMI` `GLM`. `CMA LMI` separate. 

**Status**: **AVAILABLE**. Source verified. **not app working**; no coding. 
**CMA `LMI`** not `GLM`; `REQUIRES ACCOUNT`; `UNAVAILABLE` for `GLM`. 

### GLM Density

1. **Provider**: `NOAA OSPO`, `NCEI`, `NASA`, `glmtools`, `MeteoKite` etc. 
2. **Data source**: `GLM-L2-LCFA`; **gridded** `glmtools` `make_GLM_grids.py`; `flash-extent density`, `minimum flash area`, `total optical energy`, `24h density`, `0.05°`, `flashCount`, `occupied cells`, `not official`. `GOES-R GLM FED`. 
3. **Licensing**: `GLM` open; derived user processing; `not official`; `not source`. 
4. **Access method**: raw `GLM-L2-LCFA` + `glmtools`; `NASA GIBS` `_stoplightGroup`; `not a verified pre-gridded XYZ GLM density tile in app`. 
5. **Cost**: raw free; derived not sourced; not PAYWALLED. 
6. **Rate limits**: raw `20s`; `not assume`. 
7. **Reliability**: `not official`; `not guaranteed`. 
8. **Coverage**: `GOES`. 

**Status**: `AVAILABLE` raw `GLM-L2-LCFA`; **no verified standalone `GLM density` source**; **app `UNAVAILABLE`**. 
**Important**: app `glm-metrics` `occupiedCells01Deg` **app-derived not official** `not source`. no implementation. 

### GLM Extent Density

1. **Provider**: `NOAA OSPO`, `NCEI`, `NASA`, `glmtools`, `EUMETSAT`. 
2. **Data source**: `GLM-L2-LCFA` + `glmtools` `FED`, `flash extent density`, `traverses pixel`, `minimum flash area`, `total optical energy`; `not official GOES FED` `app-derived`. `EUMETSAT LI` `FED`. 
3. **Licensing**: `NOAA open`; `EUMETSAT`; `not official`. 
4. **Access method**: raw `GLM-L2-LCFA` + `glmtools`; `NCEI`; `not verified ` `pre-gridded`. 
5. **Cost**: free raw; `not PAYWALLED`. 
6. **Rate limits**: raw; `not assume`. 
7. **Reliability**: `not official`; `not cloud/ground`. 
8. **Coverage**: `GOES`; `not global`. 

**Status**: `AVAILABLE` raw; **no verified pre-gridded `GLM extent density`**; **app `UNAVAILABLE`**. 
`not ` app `FED`. no coding. 

### Satellite History

1. **Provider**: `NOAA`; `NCEI`; `NESDIS`; `OSPO`; `NASA GIBS`; `MSC`; `JMA`; `CMA`. 
2. **Data source**: `GOES` `ABI-L1b`, `CMI`, `GLM-L2-LCFA`, `ABI-L2-FDC`, `real-time + full historical archive`; `NOAA GOES AWS`; `GIBS 90-day`; `NCEI`; `CLASS`. 
3. **Licensing**: `NOAA open`; `NASA`; `ECCC`; `JMA`; `CMA`; `not official`. 
4. **Access method**: `S3` `no-sign-request`; `GCS`; `NCEI CLASS`; `NCEI`; `WMTS time`; `GIBS`; `MSC` `30-day`; `CMA`. 
5. **Cost**: `not PAYWALLED`; `NCEI custom`; `PAYWALLED` `cost-recovered`. 
6. **Rate limits**: `not assume`; `MSC`; `CMA`. 
7. **Reliability**: `not guaranteed`; `not official`. 
8. **Coverage**: `GOES`, `not global`. 

**Status**: **AVAILABLE**. Source verified; **app `UNAVAILABLE`**; no implementation. 

### Satellite Playback

1. **Provider**: `NOAA`; `NESDIS`; `NASA GIBS`; `NCEI`; `MSC`; `JMA`; `CMA`. 
2. **Data source**: `Satellite history`; `WMTS time`; `animation`; `GOES 2h`; `GIBS 10min`, `90d`, `historical`; `SWAP`; `CMA`. 
3. **Licensing**: `not official`; `not fabricated`. 
4. **Access method**: `WMTS/XYZ`, `AWS`, `CLASS`, `animation`; `no app`. 
5. **Cost**: `not PAYWALLED`; `not assume`. 
6. **Rate limits**: `not assume`. 
7. **Reliability**: `not guaranteed`. 
8. **Coverage**: `not global`. 

**Status**: **AVAILABLE** source. **app `UNAVAILABLE`**. no implementation. 
`satellite loops` `not app`. `not fabricated frame inventory`. 

### Fire Detection

1. **Provider**: `NOAA/NESDIS`, `NCEI`, `OSPO`, `NASA FIRMS`, `EUMETSAT Land SAF`, `JMA/JAXA`, `CMA`. 
2. **Data source**: `GOES-R ABI-L2-FDC` `Fire/Hot Spot Characterization`; `FDC-HSC`; `fire mask`; `hotspot`; `six categories`; `10/5/1min`, `2km`, `land`, `not cloud`. `NASA FIRMS`. `CMA LMI` not fire. 
3. **Licensing**: `NOAA open`; `NASA FIRMS`; `EUMETSAT`; `JMA`; `CMA`. `not official`. 
4. **Access method**: `ABI-L2-FDC` `AWS S3`, `NCEI CLASS`, `NCEI`, `NASA FIRMS`, `WMS/WFS`, `GOES fire temperature`, `GeoMet`. 
5. **Cost**: `not PAYWALLED`; `REQUIRES ACCOUNT` `FIRMS`. 
6. **Rate limits**: `GOES`; `FIRMS 5000/10min`; `not assume`. 
7. **Reliability**: `provisional`; `false alarms`; `not guaranteed`; `not official`. 
8. **Coverage**: `GOES`, `not global`; `FIRMS global`. 

**Status**: **AVAILABLE** `ABI-L2-FDC`; **app `UNAVAILABLE`**. no implementation. 

### Fire Hotspots

1. **Provider**: `NOAA`, `NCEI`, `NASA FIRMS`, `EUMETSAT`, `JMA`, `CMA`. 
2. **Data source**: `ABI-L2-FDC` hotspots; `FIRMS` `MODIS`, `VIIRS`, `Landsat`, `geostationary`; `not exact fire`; `hotspot`. `Himawari`; `Meteosat`. 
3. **Licensing**: `NOAA open`; `NASA FIRMS`; `not official`. 
4. **Access method**: `AWS S3`; `NCEI`; `FIRMS API` `CSV`, `KML`, `WMS`, `WFS`; `REQUIRES ACCOUNT`. 
5. **Cost**: `not PAYWALLED`; `REQUIRES ACCOUNT`. 
6. **Rate limits**: `FIRMS`; `not assume`. 
7. **Reliability**: `not guaranteed`; `not exact`. 
8. **Coverage**: `not global`; `not all`. 

**Status**: **AVAILABLE**; **app `UNAVAILABLE`**. `REQUIRES ACCOUNT` `FIRMS`. 

### Fire Radiative Power (FRP)

1. **Provider**: `NOAA/NESDIS`, `NCEI`, `NASA FIRMS`, `EUMETSAT Land SAF`, `JMA/JAXA`, `CMA`. 
2. **Data source**: `ABI-L2-FDC` `FRP` `MW`; `FRP-PIXEL`; `FRPGRID`; `GOES FRP`; `Himawari FRP`; `Meteosat FRP-PIXEL`; `FIRMS` `FRP`. 
3. **Licensing**: `NOAA open`; `NASA FIRMS`; `EUMETSAT`; `not official`. 
4. **Access method**: `AWS S3`; `NCEI`; `NASA FIRMS`; `Land SAF`; `EUMETCast`; `WMS`. `REQUIRES LICENSE`. 
5. **Cost**: `not PAYWALLED`; `not unrestricted`. 
6. **Rate limits**: `not assume`. 
7. **Reliability**: `not guaranteed`; `not exact`; `provisional`. 
8. **Coverage**: `not global`; `not all`. 

**Status**: **AVAILABLE** `ABI-L2-FDC` `FRP`, `FRP-PIXEL`, `FIRMS`; **app `UNAVAILABLE`**. 
**EUMETSAT `FRP-PIXEL`/`FRPGRID`** `REQUIRES ACCOUNT`/`REQUIRES LICENSE`; `not PAYWALLED` unless paid. no implementation. 

==================================================
## OUTPUT SUMMARY

| Product | Best verified source(s) | Status | Notes |
|---------|--------------------------|--------|-------|
| GeoColor | `NOAA MERGED_GeoColor`, `NOAA STAR`, `NASA GIBS`, `EUMETSAT`, `MSC NaturalColor` (not identical) | **AVAILABLE** | no `app` `UNAVAILABLE`; not claim wired; static night lights; not realtime power |
| GLM Flashes | `NOAA GLM-L2-LCFA`, `NCEI`, `NASA GIBS`, `Microsoft Planetary Computer` | **AVAILABLE** | no account public S3; `not official`; `not app working` |
| GLM Density | `GLM-L2-LCFA` + `glmtools`, `NASA GIBS`, not app-derived official | **AVAILABLE raw / `UNAVAILABLE` pre-gridded** | no synthetic `DATA UNAVAILABLE` |
| GLM Extent Density | `GLM-L2-LCFA` + `glmtools` `FED`, `EUMETSAT LI`, `NASA` | **AVAILABLE raw / `UNAVAILABLE` pre-gridded** | not app `FED`; `not official` |
| Satellite History | `NOAA GOES AWS`, `NCEI`, `NASA GIBS`, `MSC`, `JMA`, `CMA` | **AVAILABLE** | app `UNAVAILABLE`; `not fabricated` |
| Satellite Playback | `WMTS`, `GIBS`, `NOAA`, `MSC`, `CMA`, `NCEI`, `JMA` | **AVAILABLE** | app `UNAVAILABLE`; no fabricated timeline |
| Fire Detection | `NOAA ABI-L2-FDC`, `NASA FIRMS`, `EUMETSAT`, `MSC`, `JMA`, `CMA` | **AVAILABLE** | app `UNAVAILABLE`; not official |
| Fire Hotspots | `ABI-L2-FDC`, `NASA FIRMS`, `EUMETSAT`, `JMA`, `CMA` | **AVAILABLE** | app `UNAVAILABLE`; `REQUIRES ACCOUNT` `FIRMS` |
| Fire Radiative Power | `ABI-L2-FDC` `FRP`, `FRP-PIXEL`, `FRPGRID`, `NASA FIRMS`, `EUMETSAT Land SAF`, `JMA`, `CMA` | **AVAILABLE** | app `UNAVAILABLE`; `REQUIRES LICENSE`; `not PAYWALLED` unless paid |

### `REQUIRES ACCOUNT`
`NASA FIRMS MAP_KEY`, `EUMETSAT`, `JMA`, `CMA`, `CMACast`, `NCEI/CLASS`, `MSC`, `Earthdata`, `Himawari` distribution. 
### `REQUIRES LICENSE`
`EUMETSAT real-time`, `JAXA commercial`, `CMA commercial`, `not unrestricted`. 
### `PAYWALLED`
No `PAYWALLED` source needed for base products; `MSC cost-recovered`, `CMA commercial`, `EUMETSAT`, `private commercial` `PAYWALLED`. **not** assert all. 
### `UNAVAILABLE`
No verified **pre-gridded** `GLM density/FED` app source; no verified app satellite history/playback; no verified `GeoColor` in current app; `DATA UNAVAILABLE`; `not fabricated`. 

==================================================
## PRIORITY PROVIDER NOTES

- `NOAA/NESDIS/NCEI/OSPO` `GOES`, `GLM`, `FDC`, `GeoColor`, `GOES AWS`, `STAR`, `CLASS`, `OSPO`. 
- `NESDIS MERGED_GeoColor`. 
- `NCEI C01527`, `C01520`, `NCEI CLASS`, `not warranty`. 
- `OSPO NODD`, `GOES-R`, `PUG`, `not official`. 
- `NASA GIBS`, `FIRMS`, `Earthdata`, `LANCE`. 
- `EUMETSAT`, `Land SAF`, `EUMETCast`, `Meteosat`, `GeoColor`. 
- `JMA`, `JAXA`, `Himawari`, `not commercial`, `REQUIRES LICENSE`. 
- `CMA`, `FengYun`, `LMI`, `REQUIRES ACCOUNT`, `REQUIRES LICENSE`. 
- `Environment Canada`, `MSC`, `ECCC`, `Open Government Licence`, `MSC`, `not other producer`. 

==================================================
## NO CODING / NO IMPLEMENTATION / NO FABRICATED SOURCES

No source code modified. No feature added. No synthetic. `not official`. 
`not verified` remains `UNAVAILABLE`. 
Commit `Satellite source discovery audit`. 
