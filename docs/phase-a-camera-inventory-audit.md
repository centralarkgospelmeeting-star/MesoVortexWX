# Phase A — Camera Inventory Audit

## Audited State DOT Systems

| State | Provider | Coverage | Camera Count | Still Images | Video Only | Licensing | Attribution | Refresh Rate | Feasibility |
|-------|----------|----------|-------------|-------------|------------|-----------|-------------|--------------|-------------|
| AR | Arkansas DOT iDrive Arkansas | Statewide | 539 | Yes (PNG) | No | Public | Arkansas DOT | ~1-5 min | ✅ Implemented |
| TX | Texas DOT (TxDOT) DriveTexas | Statewide | 185 | Yes (JPG via Windy) | No | Public | TxDOT | ~1-5 min | ✅ Implemented |
| TN | Tennessee DOT (TDOT) SmartWay | Statewide | 568 | Yes (PNG) | No | Public | TDOT | ~1-5 min | ✅ Implemented |
| MO | Missouri DOT (MoDOT) Traveler | Statewide | 831 | No | Yes (HLS) | Public | MoDOT | N/A | ✅ Location only |
| OK | Oklahoma DOT (ODOT) oktraffic.org | Statewide | 500 | No | No (poles only) | Public | ODOT | N/A | ✅ Location only |
| IA | Iowa DOT CCTV (Traffic_Cameras_View) | Statewide | 1,242 | Yes (JPEG) | Optional video | CC BY 4.0 | Iowa DOT | ~Daily | ✅ Implemented |
| FL | Florida DOT (FL511) | Statewide | 1,999 | Yes (JPG) | No | Public | FL511/FDOT | ~1-5 min | ✅ Implemented |
| KY | Kentucky TC (Ky_WebCams_WGS84WM) | Statewide | 226 | No* | No | Public | KYTC | ~2 min | ✅ Location only* |
| GA | Georgia DOT (NaviGAtor) | Statewide | 1,952 | Yes (PNG) | No | Public | GDOT | ~1-5 min | ✅ Implemented |

**Total: 8,042 cameras across 9 states**

*KY snapshot URLs serve HTML viewer pages, not direct images — treated as location-only.

## States Evaluated but Not Implemented

| State | Provider | Reason |
|-------|----------|--------|
| LA | Louisiana DOTD (511LA) | Requires developer key (auth); views primarily video URLs |
| MS | Mississippi MDOT | Requires login via api.mdottraffic.com; no public still API found |
| AL | Alabama DOT | ArcGIS services found but no clear camera layer with still images |
| NE | Nebraska 511 | Castle Rock/IBI Travel IQ provider; complex GraphQL, video-focused |
| KS | Kansas KDOT KanDrive | Videolog = photolog images, not live cameras |
| SC | South Carolina SCDOT | Streaming video replaced still images; video only |

## Source Details

### Iowa DOT (IA)
- **Endpoint:** `services.arcgis.com/8lRhdTsQyJpO52F1/arcgis/rest/services/Traffic_Cameras_View/FeatureServer/0`
- **Fields:** Desc_ (name), Route, ImageURL, VideoURL, latitude, longitude, RECORDED, REGION
- **Image host:** `atmsqf.iowadot.gov` (direct JPEG snapshots)
- **License:** CC BY 4.0
- **Refresh:** Daily metadata, images refresh per camera

### Florida DOT / FL511 (FL)
- **Endpoint:** `services.arcgis.com/3wFbqsFPLeKqOlIK/arcgis/rest/services/FL511_Traffic_Cameras/FeatureServer/0`
- **Fields:** DESCRIPT (name), HIGHWAY, DIRECTION, IMAGE, LATITUDE, LONGITUDE, TIMESTAMP
- **Image host:** `images-dis.divas.cloud` (direct JPG snapshots)
- **License:** Public
- **Refresh:** ~1-5 min per camera

### Georgia DOT / NaviGAtor (GA)
- **Endpoint:** `enterprisegis.dot.ga.gov/hosting/rest/services/web_trafficcameras/MapServer/0`
- **Fields:** DEVICE_NAME, PRIMARY_ROAD, DIRECTION, URL, LATITUDE, LONGITUDE, ACTIVE
- **Image host:** `snapshot.navigator.dot.ga.gov` (direct PNG thumbnails)
- **License:** Public
- **Refresh:** ~1-5 min per camera

### Kentucky TC (KY)
- **Endpoint:** `kygisserver.ky.gov/arcgis/rest/services/WGS84WM_Services/Ky_WebCams_WGS84WM/MapServer/0`
- **Fields:** description, snapshot, latitude, longitude, updateTS
- **Snapshot host:** `pws.trafficwise.org` (serves HTML viewer pages, not direct images)
- **License:** Public
- **Refresh:** Every 2 minutes
- **Note:** Treated as location-only (no direct image URLs)

### Honesty Rules Maintained
- No fabricated cameras — every camera comes from a real DOT source
- No broken feeds — unavailable/404 images result in honest "no still" state, not placeholder images
- No placeholder markers — MO, OK, KY show locations plus official viewer links
- Only verified public sources — no auth-required APIs (LA skipped), no scraped sources

## Endpoints

- `GET /api/cameras/regional?states=ar,tx,tn,mo,ok,ia,fl,ky,ga` — aggregated GeoJSON with per-source status
- `GET /api/cameras/regional/image?u=<url>` — host-restricted image proxy (7 hosts allowlisted)

## Cache Headers (Phase C)
- Camera list: `public, max-age=120, stale-while-revalidate=300`
- Camera images: `public, max-age=60, stale-while-revalidate=120`
