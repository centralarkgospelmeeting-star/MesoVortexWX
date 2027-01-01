import { NextResponse } from 'next/server';
import { cachedProxyFetch } from '@/lib/cameras/proxy-cache';

export const dynamic = 'force-dynamic';

/**
 * Phase 30B/34A — regional DOT camera expansion (AR/TX/TN/MO/OK/IA/FL/KY/GA).
 *
 * Each state publishes a different shape:
 *   AR  — public GeoJSON, stills at layers.idrivearkansas.com/cameras/<id>.jpg
 *   TX  — TxDOT ArcGIS service, stills already hosted by Windy
 *   TN  — TDOT ArcGIS service, thumbnailUrl on tnsnapshots.com
 *   MO  — MoDOT ArcGIS service: HLS streams only, no still image
 *   OK  — oktraffic.org MapCameras: pole coordinates, no still image
 *   IA  — Iowa DOT ArcGIS service: stills at atmsqf.iowadot.gov + HLS video
 *   FL  — FL511 ArcGIS service: stills at images-dis.divas.cloud
 *   KY  — KYTC ArcGIS service: viewer pages only, no direct still
 *   GA  — GDOT ArcGIS service: thumbnails at snapshot.navigator.dot.ga.gov
 *
 * The route never invents an image. States with no still publish their camera
 * locations plus an official viewer link; the map popup says so. Images are
 * proxied through ./image with a host allowlist, not linked as an open proxy.
 *
 * Phase 34A: each upstream inventory request goes through the shared camera
 * proxy cache (5 min fresh, 20 min stale-while-revalidate, request dedup). A
 * 429 from one state no longer forces that state to disappear: the stale
 * inventory is reused and the state's status reports the rate limit.
 */
type CameraFeature = {
  type: 'Feature';
  geometry: { type: 'Point'; coordinates: [number, number] };
  properties: {
    name: string;
    state: string;
    route?: string | null;
    direction?: string | null;
    status?: string | null;
    imageUrl?: string | null;
    videoUrl?: string | null;
    videoType?: 'hls' | 'dash' | 'mp4' | 'mjpeg' | null;
    cameraType?: 'Traffic' | 'Weather' | 'Tower' | 'Hazard' | 'Wildfire' | 'Coastal' | null;
    externalUrl?: string | null;
    attribution: string;
    stillAvailable: boolean;
    lastUpdated?: string | null;
    mediaClass?: string | null;
    msSiteId?: number | null;
  };
};

type SourceStatus = { state: string; available: boolean; count: number; reason?: string; source: string };
type SourceResult = { status: SourceStatus; features: CameraFeature[] };

function point(lon: unknown, lat: unknown): [number, number] | null {
  const x = Number(lon);
  const y = Number(lat);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  if (x < -180 || x > 180 || y < -90 || y > 90) return null;
  return [x, y];
}

function text(value: unknown): string | null {
  const s = String(value ?? '').trim();
  return !s || s === '<Null>' || s.toLowerCase() === 'null' ? null : s;
}

function isoFromMs(ms: unknown): string | null {
  const v = Number(ms);
  if (!Number.isFinite(v)) return null;
  return new Date(v).toISOString();
}

function parseUsTimestamp(s: string | null): string | null {
  if (!s) return null;
  // Formats like "07/20/2026 8:09:58 PM"
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2}):(\d{2})\s*(AM|PM)$/i);
  if (!m) return null;
  let h = parseInt(m[4], 10);
  const ampm = m[7].toUpperCase();
  if (ampm === 'PM' && h < 12) h += 12;
  if (ampm === 'AM' && h === 12) h = 0;
  const iso = `${m[3]}-${String(m[1]).padStart(2, '0')}-${String(m[2]).padStart(2, '0')}T${String(h).padStart(2, '0')}:${m[5]}:${m[6]}Z`;
  return Number.isFinite(Date.parse(iso)) ? iso : null;
}

function isoFromIowa(updateDate: unknown, updateTime: unknown): string | null {
  const d = String(updateDate ?? '');
  const t = Number(updateTime);
  if (!/^\d{8}$/.test(d) || !Number.isFinite(t)) return null;
  const hh = Math.floor(t / 3600);
  const mm = Math.floor((t % 3600) / 60);
  const ss = t % 60;
  const iso = `${d.slice(0,4)}-${d.slice(4,6)}-${d.slice(6,8)}T${String(hh).padStart(2,'0')}:${String(mm).padStart(2,'0')}:${String(ss).padStart(2,'0')}Z`;
  return Number.isFinite(Date.parse(iso)) ? iso : null;
}

async function fetchJson(url: string): Promise<any> {
  let provider = 'unknown';
  try { provider = new URL(url).hostname; } catch { /* keep fallback */ }
  const result = await cachedProxyFetch(url, {
    provider,
    ttlMs: 5 * 60_000,
    staleTtlMs: 20 * 60_000,
    timeoutMs: 15_000,
    headers: { Accept: 'application/json' },
    responseType: 'text',
  });
  if (!result.ok) {
    if (result.rateLimited) {
      throw new Error(`provider temporarily rate limited (429); retry in ${Math.ceil(result.retryAfterMs / 1000)}s`);
    }
    throw new Error(result.error || 'upstream unavailable');
  }
  try {
    return JSON.parse(result.body as string);
  } catch {
    throw new Error('upstream returned invalid JSON');
  }
}

async function arkansas(): Promise<SourceResult> {
  const source = 'Arkansas DOT iDrive Arkansas';
  try {
    const data = await fetchJson('https://layers.idrivearkansas.com/cameras.geojson');
    const features: CameraFeature[] = [];
    for (const raw of Array.isArray(data?.features) ? data.features : []) {
      const p = raw?.properties || {};
      const coords = point(raw?.geometry?.coordinates?.[0], raw?.geometry?.coordinates?.[1]);
      if (!coords || p.primary === false) continue;
      const id = p.id;
      if (id === undefined || id === null) continue;
      const online = String(p.status || '').toLowerCase() === 'online';
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: coords },
        properties: {
          name: text(p.name) || `Arkansas camera ${id}`,
          state: 'AR',
          route: text(p.route),
          direction: text(p.direction_name) || text(p.default_direction),
          status: online ? 'online' : text(p.status),
          imageUrl: online ? `/api/cameras/regional/image?u=${encodeURIComponent(`https://layers.idrivearkansas.com/cameras/${id}.jpg`)}` : null,
          externalUrl: null,
          attribution: source,
          stillAvailable: online,
        },
      });
    }
    return { status: { state: 'AR', available: true, count: features.length, source }, features };
  } catch (error) {
    return { status: { state: 'AR', available: false, count: 0, source, reason: (error as Error)?.message || 'unreachable' }, features: [] };
  }
}

async function texas(): Promise<SourceResult> {
  const source = 'Texas DOT (TxDOT) DriveTexas cameras';
  try {
    const where = encodeURIComponent("url <> '' AND status = 'Active'");
    const fields = encodeURIComponent('Equipment_Name,url,roadway,Direction,latitude,longitude,status,city');
    // ArcGIS caps a single response (~1,000) despite resultRecordCount=3200 —
    // page with resultOffset until exhausted (audit B1: only 886 of 2,767
    // active cameras were reachable in one page). Hard cap 4,000 records.
    const rawFeatures: any[] = [];
    for (let offset = 0; offset < 4000; offset += 1000) {
      const page = await fetchJson(`https://services7.arcgis.com/bF49JeI2xZRhCsD9/arcgis/rest/services/TxDoT_Cameras/FeatureServer/0/query?where=${where}&outFields=${fields}&outSR=4326&f=geojson&resultRecordCount=1000&resultOffset=${offset}&orderByFields=OBJECTID`);
      const pageFeatures = Array.isArray(page?.features) ? page.features : [];
      rawFeatures.push(...pageFeatures);
      if (pageFeatures.length < 1000) break;
    }
    const features: CameraFeature[] = [];
    for (const raw of rawFeatures) {
      const p = raw?.properties || {};
      const coords = point(raw?.geometry?.coordinates?.[0] ?? p.longitude, raw?.geometry?.coordinates?.[1] ?? p.latitude);
      const image = text(p.url);
      if (!coords || !image) continue;
      let host = '';
      try { host = new URL(image).hostname; } catch { continue; }
      // Verified still hosts (audit 2026-12-31): Windy-hosted TX stills,
      // Houston TranStar AXIS stills (traffic.houstontranstar.org
      // /*_live_image.jpg) and TranStar snapshots (www.houstontranstar.org
      // /snapshots/cctv/*.jpg) — all fetched and content-verified as JPEGs.
      // Other hosts (streams, dead pages) stay excluded rather than guessed.
      if (host !== 'images-webcams.windy.com' && host !== 'traffic.houstontranstar.org' && host !== 'www.houstontranstar.org') continue;
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: coords },
        properties: {
          name: text(p.Equipment_Name) || `Texas camera ${p.OBJECTID ?? ''}`.trim(),
          state: 'TX',
          route: text(p.roadway),
          direction: text(p.Direction),
          status: text(p.status),
          imageUrl: `/api/cameras/regional/image?u=${encodeURIComponent(image)}`,
          externalUrl: null,
          attribution: source,
          stillAvailable: true,
        },
      });
    }
    return { status: { state: 'TX', available: true, count: features.length, source }, features };
  } catch (error) {
    return { status: { state: 'TX', available: false, count: 0, source, reason: (error as Error)?.message || 'unreachable' }, features: [] };
  }
}

async function tennessee(): Promise<SourceResult> {
  const source = 'Tennessee DOT (TDOT) SmartWay cameras';
  try {
    const where = encodeURIComponent("active = 'True'");
    const fields = encodeURIComponent('title,route,thumbnailUrl,active,jurisdiction');
    const data = await fetchJson(`https://services7.arcgis.com/33Tmvrm3G2UZLFK9/arcgis/rest/services/RoadwayCameras_a4e32ebee5cf40e2b098d810a63fb5eb/FeatureServer/0/query?where=${where}&outFields=${fields}&outSR=4326&f=geojson&resultRecordCount=3000`);
    const features: CameraFeature[] = [];
    for (const raw of Array.isArray(data?.features) ? data.features : []) {
      const p = raw?.properties || {};
      const coords = point(raw?.geometry?.coordinates?.[0], raw?.geometry?.coordinates?.[1]);
      const image = text(p.thumbnailUrl);
      if (!coords || !image) continue;
      let host = '';
      try { host = new URL(image).hostname; } catch { continue; }
      if (host !== 'tnsnapshots.com') continue;
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: coords },
        properties: {
          name: text(p.title) || 'Tennessee camera',
          state: 'TN',
          route: text(p.route),
          direction: null,
          status: 'active',
          imageUrl: `/api/cameras/regional/image?u=${encodeURIComponent(image)}`,
          externalUrl: null,
          attribution: source,
          stillAvailable: true,
        },
      });
    }
    return { status: { state: 'TN', available: true, count: features.length, source }, features };
  } catch (error) {
    return { status: { state: 'TN', available: false, count: 0, source, reason: (error as Error)?.message || 'unreachable' }, features: [] };
  }
}

async function missouri(): Promise<SourceResult> {
  const source = 'Missouri DOT (MoDOT) Traveler cameras (HLS video only)';
  try {
    const where = encodeURIComponent("STREAM_ERROR = 'N'");
    const fields = encodeURIComponent('CAM_ID__,DESCRIPTION,X,Y,URL2,STREAM_ERROR');
    const data = await fetchJson(`https://services2.arcgis.com/jWXb6JPWtBjOCalT/arcgis/rest/services/MODOT_Traffic_Cameras/FeatureServer/1/query?where=${where}&outFields=${fields}&outSR=4326&f=geojson&resultRecordCount=2500`);
    const features: CameraFeature[] = [];
    for (const raw of Array.isArray(data?.features) ? data.features : []) {
      const p = raw?.properties || {};
      const coords = point(raw?.geometry?.coordinates?.[0] ?? p.X, raw?.geometry?.coordinates?.[1] ?? p.Y);
      if (!coords) continue;
      const video = text(p.URL2);
      let videoUrl: string | null = null;
      let videoType: 'hls' | 'dash' | 'mp4' | 'mjpeg' | null = null;
      if (video) {
        try {
          const vu = new URL(video);
          if (vu.protocol === 'https:') {
            if (video.toLowerCase().endsWith('.m3u8')) videoType = 'hls';
            else if (video.toLowerCase().endsWith('.mpd')) videoType = 'dash';
            else if (video.toLowerCase().match(/\.(mp4|webm|ogg)(\?|$)/i)) videoType = 'mp4';
            videoUrl = `/api/cameras/regional/video?u=${encodeURIComponent(video)}`;
          }
        } catch { /* ignore invalid URL */ }
      }
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: coords },
        properties: {
          name: text(p.DESCRIPTION) || `Missouri camera ${p.CAM_ID__ ?? ''}`.trim(),
          state: 'MO',
          route: null,
          direction: null,
          status: 'stream only',
          imageUrl: null,
          videoUrl,
          videoType,
          externalUrl: 'https://traveler.modot.org/mapv3/index.html',
          attribution: source,
          stillAvailable: false,
        },
      });
    }
    return {
      status: {
        state: 'MO',
        available: features.length > 0,
        count: features.length,
        source,
        reason: features.length ? 'MoDOT publishes HLS streams only; no still-image snapshot exists in the public service.' : 'No active MoDOT camera records returned.',
      },
      features,
    };
  } catch (error) {
    return { status: { state: 'MO', available: false, count: 0, source, reason: (error as Error)?.message || 'unreachable' }, features: [] };
  }
}

async function oklahoma(): Promise<SourceResult> {
  const source = 'Oklahoma DOT (ODOT) oktraffic.org camera poles';
  try {
    const data = await fetchJson(`https://oktraffic.org/api/MapCameras?filter=${encodeURIComponent('{"limit":500}')}`);
    const rows = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : [];
    const features: CameraFeature[] = [];
    for (const row of rows) {
      const coords = point(row?.longitude, row?.latitude);
      if (!coords) continue;
      const urlVar = text(row.urlVar);
      let videoUrl: string | null = null;
      let videoType: 'hls' | 'dash' | 'mp4' | 'mjpeg' | null = null;
      if (urlVar) {
        try {
          const port = Number(row.port);
          const base = port ? `https://oktraffic.org:${port}` : 'https://oktraffic.org';
          const fullUrl = `${base}/${urlVar}`;
          const vu = new URL(fullUrl);
          if (vu.protocol === 'https:') {
            if (urlVar.toLowerCase().endsWith('.m3u8')) videoType = 'hls';
            else if (urlVar.toLowerCase().endsWith('.mpd')) videoType = 'dash';
            else if (urlVar.toLowerCase().match(/\.(mp4|webm|ogg)(\?|$)/i)) videoType = 'mp4';
            else if (/\.amp(\?|$)/i.test(urlVar)) videoType = 'mjpeg'; // Axis media.amp is MJPEG
            else videoType = 'mp4';
            videoUrl = `/api/cameras/regional/video?u=${encodeURIComponent(fullUrl)}`;
          }
        } catch { /* ignore invalid URL */ }
      }
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: coords },
        properties: {
          name: text(row.location) || `Oklahoma camera ${row.id ?? ''}`.trim(),
          state: 'OK',
          route: null,
          direction: text(row.direction),
          status: text(row.status),
          imageUrl: null,
          videoUrl,
          videoType,
          externalUrl: 'https://oktraffic.org/#/map',
          attribution: source,
          stillAvailable: false,
        },
      });
    }
    return {
      status: {
        state: 'OK',
        available: features.length > 0,
        count: features.length,
        source,
        reason: features.length ? 'oktraffic.org publishes camera pole locations; no public still-image URL was found for this build.' : 'No Oklahoma camera poles returned.',
      },
      features,
    };
  } catch (error) {
    return { status: { state: 'OK', available: false, count: 0, source, reason: (error as Error)?.message || 'unreachable' }, features: [] };
  }
}

async function iowa(): Promise<SourceResult> {
  const source = 'Iowa DOT traffic cameras (CCTV)';
  // Iowa DOT publishes an ArcGIS FeatureServer with static image URLs and
  // optional video URLs. Data is CC BY 4.0, refreshed daily.
  try {
    const data = await fetchJson('https://services.arcgis.com/8lRhdTsQyJpO52F1/arcgis/rest/services/Traffic_Cameras_View/FeatureServer/0/query?where=1%3D1&outFields=*&outSR=4326&f=geojson&resultRecordCount=4000');
    const features: CameraFeature[] = [];
    for (const raw of Array.isArray(data?.features) ? data.features : []) {
      const p = raw?.properties || {};
      const coords = point(p.longitude, p.latitude);
      const image = text(p.ImageURL);
      if (!coords || !image) continue;
      let host = '';
      try { host = new URL(image).hostname; } catch { continue; }
      if (host !== 'atmsqf.iowadot.gov') continue;
      const online = String(p.RECORDED || '').toUpperCase() === 'Y';
      const video = text(p.VideoURL);
      let videoUrl: string | null = null;
      let videoType: 'hls' | 'dash' | 'mp4' | 'mjpeg' | null = null;
      if (video) {
        try {
          const vu = new URL(video);
          if (vu.protocol === 'https:') {
            if (video.toLowerCase().endsWith('.m3u8')) videoType = 'hls';
            else if (video.toLowerCase().endsWith('.mpd')) videoType = 'dash';
            else if (video.toLowerCase().match(/\.(mp4|webm|ogg)(\?|$)/i)) videoType = 'mp4';
            videoUrl = `/api/cameras/regional/video?u=${encodeURIComponent(video)}`;
          }
        } catch { /* ignore invalid URL */ }
      }
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: coords },
        properties: {
          name: text(p.Desc_) || `Iowa camera ${p.COMMON_ID ?? ''}`.trim(),
          state: 'IA',
          route: text(p.Route),
          direction: null,
          status: online ? 'online' : 'offline',
          imageUrl: `/api/cameras/regional/image?u=${encodeURIComponent(image)}`,
          videoUrl,
          videoType,
          externalUrl: null,
          attribution: source,
          stillAvailable: online,
          lastUpdated: isoFromIowa(p.UpdateDate, p.UpdateTime),
        },
      });
    }
    return { status: { state: 'IA', available: true, count: features.length, source }, features };
  } catch (error) {
    return { status: { state: 'IA', available: false, count: 0, source, reason: (error as Error)?.message || 'unreachable' }, features: [] };
  }
}

async function florida(): Promise<SourceResult> {
  const source = 'Florida DOT (FL511) traffic cameras';
  // FL511 publishes an ArcGIS FeatureServer with direct image URLs.
  try {
    const data = await fetchJson('https://services.arcgis.com/3wFbqsFPLeKqOlIK/arcgis/rest/services/FL511_Traffic_Cameras/FeatureServer/0/query?where=1%3D1&outFields=*&outSR=4326&f=geojson&resultRecordCount=4000');
    const features: CameraFeature[] = [];
    for (const raw of Array.isArray(data?.features) ? data.features : []) {
      const p = raw?.properties || {};
      const coords = point(p.LONGITUDE, p.LATITUDE);
      const image = text(p.IMAGE);
      if (!coords || !image) continue;
      let host = '';
      try { host = new URL(image).hostname; } catch { continue; }
      if (host !== 'images-dis.divas.cloud') continue;
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: coords },
        properties: {
          name: text(p.DESCRIPT) || `Florida camera ${p.ID ?? ''}`.trim(),
          state: 'FL',
          route: text(p.HIGHWAY),
          direction: text(p.DIRECTION),
          status: 'active',
          imageUrl: `/api/cameras/regional/image?u=${encodeURIComponent(image)}`,
          externalUrl: null,
          attribution: source,
          stillAvailable: true,
          lastUpdated: parseUsTimestamp(p.TIMESTAMP),
        },
      });
    }
    return { status: { state: 'FL', available: true, count: features.length, source }, features };
  } catch (error) {
    return { status: { state: 'FL', available: false, count: 0, source, reason: (error as Error)?.message || 'unreachable' }, features: [] };
  }
}

async function kentucky(): Promise<SourceResult> {
  const source = 'Kentucky Transportation Cabinet (KYTC) traffic cameras';
  // KYTC publishes an ArcGIS MapServer with snapshot image URLs, refreshed
  // every few minutes.
  try {
    const data = await fetchJson('https://kygisserver.ky.gov/arcgis/rest/services/WGS84WM_Services/Ky_WebCams_WGS84WM/MapServer/0/query?where=1%3D1&outFields=*&outSR=4326&f=geojson&resultRecordCount=1000');
    const features: CameraFeature[] = [];
    for (const raw of Array.isArray(data?.features) ? data.features : []) {
      const p = raw?.properties || {};
      const coords = point(p.longitude, p.latitude);
      let image = text(p.snapshot);
      if (!coords || !image) continue;
      // KY snapshot URLs serve HTML viewer pages, not direct images.
      // Treat Kentucky as location-only with an official viewer link.
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: coords },
        properties: {
          name: text(p.description) || `Kentucky camera ${p.FID ?? ''}`.trim(),
          state: 'KY',
          route: null,
          direction: null,
          status: 'active',
          imageUrl: null,
          externalUrl: 'https://maps.kytc.ky.gov/trafficcameras/',
          attribution: source,
          stillAvailable: false,
          lastUpdated: isoFromMs(p.updateTS),
        },
      });
    }
    return { status: { state: 'KY', available: true, count: features.length, source }, features };
  } catch (error) {
    return { status: { state: 'KY', available: false, count: 0, source, reason: (error as Error)?.message || 'unreachable' }, features: [] };
  }
}

async function georgia(): Promise<SourceResult> {
  const source = 'Georgia DOT (NaviGAtor) traffic cameras';
  // GDOT publishes an ArcGIS MapServer with thumbnail image URLs.
  try {
    const data = await fetchJson('https://enterprisegis.dot.ga.gov/hosting/rest/services/web_trafficcameras/MapServer/0/query?where=ACTIVE%3D1&outFields=*&outSR=4326&f=geojson&resultRecordCount=4000');
    const features: CameraFeature[] = [];
    for (const raw of Array.isArray(data?.features) ? data.features : []) {
      const p = raw?.properties || {};
      const coords = point(p.LONGITUDE, p.LATITUDE);
      const image = text(p.URL);
      if (!coords || !image) continue;
      let host = '';
      try { host = new URL(image).hostname; } catch { continue; }
      if (host !== 'snapshot.navigator.dot.ga.gov') continue;
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: coords },
        properties: {
          name: text(p.DEVICE_NAME) || text(p.PRIMARY_ROAD) || `Georgia camera ${p.DEVICE_ID ?? ''}`.trim(),
          state: 'GA',
          route: text(p.PRIMARY_ROAD),
          direction: text(p.DIRECTION),
          status: 'active',
          imageUrl: `/api/cameras/regional/image?u=${encodeURIComponent(image)}`,
          externalUrl: 'https://511ga.org/',
          attribution: source,
          stillAvailable: true,
        },
      });
    }
    return { status: { state: 'GA', available: true, count: features.length, source }, features };
  } catch (error) {
    return { status: { state: 'GA', available: false, count: 0, source, reason: (error as Error)?.message || 'unreachable' }, features: [] };
  }
}

async function minnesota(): Promise<SourceResult> {
  const source = 'Minnesota 511 (MnDOT) traffic cameras';
  // Minnesota 511 publishes camera inventory via the 511x platform API used
  // by the official public app (api-511x-mn.carsprogram.org). Each camera
  // carries a live HLS stream (video.dot.state.mn.us) plus a preview still
  // (public.carsprogram.org). No API key is required.
  try {
    const data = await fetchJson('https://api-511x-mn.carsprogram.org/cameras/map-features');
    const features: CameraFeature[] = [];
    for (const raw of Array.isArray(data?.features) ? data.features : []) {
      const p = raw?.properties || {};
      const coords = point(raw?.geometry?.coordinates?.[0], raw?.geometry?.coordinates?.[1]);
      if (!coords) continue;
      const views = Array.isArray(p.views) ? p.views : [];
      const hlsView = views.find((v: any) => v && v.type === 'WMP' && v.url && /\.m3u8$/i.test(v.url));
      const previewView = views.find((v: any) => v && v.videoPreviewUrl);
      let videoUrl: string | null = null;
      let imageUrl: string | null = null;
      if (hlsView) {
        try {
          const vu = new URL(hlsView.url);
          if (vu.protocol === 'https:') {
            videoUrl = `/api/cameras/regional/video?u=${encodeURIComponent(hlsView.url)}`;
          }
        } catch { /* ignore invalid URL */ }
      }
      if (previewView?.videoPreviewUrl) {
        try {
          const vu = new URL(previewView.videoPreviewUrl);
          if (vu.protocol === 'https:' && vu.hostname === 'public.carsprogram.org') {
            imageUrl = `/api/cameras/regional/image?u=${encodeURIComponent(previewView.videoPreviewUrl)}`;
          }
        } catch { /* ignore invalid URL */ }
      }
      const anyBroken = views.some((v: any) => v && v.broken === true);
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: coords },
        properties: {
          name: text(p.name) || `Minnesota camera ${p.id ?? ''}`.trim(),
          state: 'MN',
          route: text(p.location?.routeId) || null,
          direction: null,
          status: anyBroken ? 'degraded' : 'online',
          imageUrl,
          videoUrl,
          videoType: videoUrl ? 'hls' : null,
          cameraType: 'Traffic',
          externalUrl: 'https://511mn.org/',
          attribution: source,
          stillAvailable: !!imageUrl,
          lastUpdated: isoFromMs(p.lastUpdated),
        },
      });
    }
    return { status: { state: 'MN', available: features.length > 0, count: features.length, source }, features };
  } catch (error) {
    return { status: { state: 'MN', available: false, count: 0, source, reason: (error as Error)?.message || 'unreachable' }, features: [] };
  }
}

async function newYork(): Promise<SourceResult> {
  const source = 'New York 511NY (NYSDOT / NYC DOT) traffic cameras';
  // 511NY runs on the same 511x platform as Minnesota 511. NYC DOT cameras
  // publish still images (nyctmc.org); NYSDOT cameras publish live HLS
  // streams (skyvdn.com) plus preview stills (public.carsprogram.org).
  try {
    const data = await fetchJson('https://api-511x-nysdot.carsprogram.org/cameras/map-features');
    const features: CameraFeature[] = [];
    for (const raw of Array.isArray(data?.features) ? data.features : []) {
      const p = raw?.properties || {};
      const coords = point(raw?.geometry?.coordinates?.[0], raw?.geometry?.coordinates?.[1]);
      if (!coords) continue;
      const views = Array.isArray(p.views) ? p.views : [];
      const stillView = views.find((v: any) => v && v.type === 'STILL_IMAGE' && v.url);
      const hlsView = views.find((v: any) => v && v.type === 'WMP' && v.url && /\.m3u8$/i.test(v.url));
      let imageUrl: string | null = null;
      let videoUrl: string | null = null;
      let videoType: 'hls' | 'dash' | 'mp4' | 'mjpeg' | null = null;
      if (stillView) {
        try {
          const vu = new URL(stillView.url);
          if (vu.protocol === 'https:' && vu.hostname === 'nyctmc.org') {
            imageUrl = `/api/cameras/regional/image?u=${encodeURIComponent(stillView.url)}`;
          }
        } catch { /* ignore invalid URL */ }
      } else if (hlsView) {
        try {
          const vu = new URL(hlsView.url);
          if (vu.protocol === 'https:') {
            videoUrl = `/api/cameras/regional/video?u=${encodeURIComponent(hlsView.url)}`;
            videoType = 'hls';
          }
        } catch { /* ignore invalid URL */ }
        const previewView = views.find((v: any) => v && v.videoPreviewUrl);
        if (previewView?.videoPreviewUrl) {
          try {
            const vu = new URL(previewView.videoPreviewUrl);
            if (vu.protocol === 'https:' && vu.hostname === 'public.carsprogram.org') {
              imageUrl = `/api/cameras/regional/image?u=${encodeURIComponent(previewView.videoPreviewUrl)}`;
            }
          } catch { /* ignore invalid URL */ }
        }
      }
      const anyBroken = views.some((v: any) => v && v.broken === true);
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: coords },
        properties: {
          name: text(p.name) || `New York camera ${p.id ?? ''}`.trim(),
          state: 'NY',
          route: null,
          direction: null,
          status: anyBroken ? 'degraded' : 'online',
          imageUrl,
          videoUrl,
          videoType,
          cameraType: 'Traffic',
          externalUrl: 'https://511ny.org/',
          attribution: source,
          stillAvailable: !!imageUrl,
          lastUpdated: null,
        },
      });
    }
    return { status: { state: 'NY', available: features.length > 0, count: features.length, source }, features };
  } catch (error) {
    return { status: { state: 'NY', available: false, count: 0, source, reason: (error as Error)?.message || 'unreachable' }, features: [] };
  }
}

async function northDakota(): Promise<SourceResult> {
  const source = 'North Dakota DOT travel cameras';
  // NDDOT publishes a public GeoJSON camera inventory at
  // travelfiles.dot.nd.gov/geojson/cameras/cameras.json. Each site carries
  // multiple directional still images (N/S/E/W/pavement) at www.dot.nd.gov.
  try {
    const data = await fetchJson('https://travelfiles.dot.nd.gov/geojson/cameras/cameras.json');
    const features: CameraFeature[] = [];
    for (const raw of Array.isArray(data?.features) ? data.features : []) {
      const p = raw?.properties || {};
      const coords = point(raw?.geometry?.coordinates?.[0], raw?.geometry?.coordinates?.[1]);
      if (!coords) continue;
      const cameras = Array.isArray(p.Cameras) ? p.Cameras : [];
      // One feature per directional view so each still can be proxied
      // independently through the host-restricted image proxy.
      for (const cam of cameras) {
        const image = text(cam.LinkPath || cam.FullPath);
        if (!image) continue;
        try {
          const vu = new URL(image);
          if (vu.protocol !== 'https:' || vu.hostname !== 'www.dot.nd.gov') continue;
        } catch { continue; }
        features.push({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: coords },
          properties: {
            name: text(cam.Description) || `North Dakota camera ${p.ObjectID ?? ''}`.trim(),
            state: 'ND',
            route: null,
            direction: text(cam.Direction),
            status: 'online',
            imageUrl: `/api/cameras/regional/image?u=${encodeURIComponent(image)}`,
            videoUrl: null,
            videoType: null,
            cameraType: 'Traffic',
            externalUrl: 'https://travel.dot.nd.gov/',
            attribution: source,
            stillAvailable: true,
            lastUpdated: null,
          },
        });
      }
    }
    return { status: { state: 'ND', available: features.length > 0, count: features.length, source }, features };
  } catch (error) {
    return { status: { state: 'ND', available: false, count: 0, source, reason: (error as Error)?.message || 'unreachable' }, features: [] };
  }
}

async function southDakota(): Promise<SourceResult> {
  const source = 'South Dakota 511 travel cameras';
  // SD 511 publishes camera metadata at
  // sd.cdn.iteris-atis.com/geojson/icons/metadata/icons.cameras.geojson.
  // Each site carries multi-directional still images with update times.
  try {
    const data = await fetchJson('https://sd.cdn.iteris-atis.com/geojson/icons/metadata/icons.cameras.geojson');
    const features: CameraFeature[] = [];
    for (const raw of Array.isArray(data?.features) ? data.features : []) {
      const p = raw?.properties || {};
      const coords = point(raw?.geometry?.coordinates?.[0], raw?.geometry?.coordinates?.[1]);
      if (!coords) continue;
      const cameras = Array.isArray(p.cameras) ? p.cameras : [];
      for (const cam of cameras) {
        const image = text(cam.image);
        if (!image) continue;
        try {
          const vu = new URL(image);
          if (vu.protocol !== 'https:' || !vu.hostname.endsWith('.iteris-atis.com')) continue;
        } catch { continue; }
        const updateTime = Number(cam.updateTime);
        features.push({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: coords },
          properties: {
            name: text(cam.name) || `South Dakota camera ${p.id ?? ''}`.trim(),
            state: 'SD',
            route: text(p.route) || null,
            direction: null,
            status: 'online',
            imageUrl: `/api/cameras/regional/image?u=${encodeURIComponent(image)}`,
            videoUrl: null,
            videoType: null,
            cameraType: 'Traffic',
            externalUrl: 'https://www.sd511.org/',
            attribution: source,
            stillAvailable: true,
            lastUpdated: Number.isFinite(updateTime) ? new Date(updateTime * 1000).toISOString() : null,
          },
        });
      }
    }
    return { status: { state: 'SD', available: features.length > 0, count: features.length, source }, features };
  } catch (error) {
    return { status: { state: 'SD', available: false, count: 0, source, reason: (error as Error)?.message || 'unreachable' }, features: [] };
  }
}

async function mississippi(): Promise<SourceResult> {
  const source = 'Mississippi DOT traffic cameras';
  // MDOT publishes camera site inventory via an ASP.NET JSON endpoint
  // (default.aspx/LoadCameraData, POST). Live HLS streams exist per site
  // (streaming*.mdottraffic.com/rtplive/<cam>.stream/playlist.m3u8) but the
  // stream cam-id is only discoverable by scraping each camerasite.aspx
  // page, so this build publishes locations plus the official viewer link
  // and classifies them as LOCATION ONLY.
  try {
    const resp = await fetch('https://www.mdottraffic.com/default.aspx/LoadCameraData', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8', Accept: 'application/json' },
      body: '{}',
      signal: AbortSignal.timeout(25_000),
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    const markers = Array.isArray(data?.d) ? data.d : [];
    const features: CameraFeature[] = [];
    for (const m of markers) {
      const lat = Number(m.lat);
      const lon = Number(m.lon);
      const coords = point(lon, lat);
      if (!coords) continue;
      const msSiteMatch = String(m.markerid || '').match(/camsite_(\d+)/i);
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: coords },
        properties: {
          name: text(m.tooltip) || `Mississippi camera ${m.markerid ?? ''}`.trim(),
          msSiteId: msSiteMatch ? Number(msSiteMatch[1]) : null,
          state: 'MS',
          route: null,
          direction: null,
          status: 'location only',
          imageUrl: null,
          videoUrl: null,
          videoType: null,
          cameraType: 'Traffic',
          externalUrl: 'https://www.mdottraffic.com/',
          attribution: source,
          stillAvailable: false,
          lastUpdated: null,
        },
      });
    }
    return {
      status: {
        state: 'MS',
        available: features.length > 0,
        count: features.length,
        source,
        reason: 'Locations verified; live HLS streams exist per site but per-camera stream URLs require per-site discovery.',
      },
      features,
    };
  } catch (error) {
    return { status: { state: 'MS', available: false, count: 0, source, reason: (error as Error)?.message || 'unreachable' }, features: [] };
  }
}

async function illinois(): Promise<SourceResult> {
  const source = 'Illinois DOT (IDOT) Gateway Traffic Cameras';
  // Illinois DOT publishes an ArcGIS FeatureServer with direct snapshot image
  // URLs at cctv.travelmidwest.com and www.lakecountypassage.com. No API key
  // is required.
  try {
    const data = await fetchJson('https://services2.arcgis.com/aIrBD8yn1TDTEXoz/arcgis/rest/services/TrafficCamerasTM_Public/FeatureServer/0/query?where=1%3D1&outFields=OBJECTID,CameraLocation,CameraDirection,SnapShot,ImgPath,x,y&outSR=4326&f=geojson&resultRecordCount=5000');
    const features: CameraFeature[] = [];
    for (const raw of Array.isArray(data?.features) ? data.features : []) {
      const p = raw?.properties || {};
      const coords = point(p.x, p.y);
      const image = text(p.SnapShot);
      if (!coords || !image) continue;
      let host = '';
      try { host = new URL(image).hostname; } catch { continue; }
      // Only lakecountypassage.com serves direct images; travelmidwest.com
      // snapshot URLs return 404 (they are HTML viewer pages, not images).
      if (host !== 'www.lakecountypassage.com') continue;
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: coords },
        properties: {
          name: text(p.CameraLocation) || `Illinois camera ${p.OBJECTID ?? ''}`.trim(),
          state: 'IL',
          route: null,
          direction: text(p.CameraDirection) || null,
          status: 'active',
          imageUrl: `/api/cameras/regional/image?u=${encodeURIComponent(image)}`,
          externalUrl: null,
          attribution: source,
          stillAvailable: true,
        },
      });
    }
    return { status: { state: 'IL', available: features.length > 0, count: features.length, source }, features };
  } catch (error) {
    return { status: { state: 'IL', available: false, count: 0, source, reason: (error as Error)?.message || 'unreachable' }, features: [] };
  }
}

async function alertCalifornia(): Promise<SourceResult> {
  const source = 'ALERTCalifornia (UC San Diego) hazard cameras';
  // UCSD ALERTCalifornia publishes a static GeoJSON feed of its PTZ fire/
  // hazard cameras (public-camera-data/all_cameras-v3.json, 1,310 cameras
  // verified 2026-12-31) with latest-{thumb}.jpg stills alongside. These are
  // periodically refreshed snapshots (PTZ presets), classified as such —
  // never video. Staleness comes from last_frame_ts (epoch seconds).
  try {
    const data = await fetchJson('https://cameras.alertcalifornia.org/public-camera-data/all_cameras-v3.json');
    const features: CameraFeature[] = [];
    for (const raw of Array.isArray(data?.features) ? data.features : []) {
      const p = raw?.properties || {};
      const coords = point(raw?.geometry?.coordinates?.[0], raw?.geometry?.coordinates?.[1]);
      const camId = text(p.id);
      if (!coords || !camId) continue;
      const az = Number(p.az_current);
      const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
      const direction = Number.isFinite(az) ? dirs[Math.round((((az % 360) + 360) % 360) / 45) % 8] : null;
      const lastFrameSec = Number(p.last_frame_ts);
      const lastUpdated = Number.isFinite(lastFrameSec) && lastFrameSec > 0
        ? new Date(lastFrameSec * 1000).toISOString()
        : null;
      const stale = lastUpdated ? Date.now() - Date.parse(lastUpdated) > 24 * 3600 * 1000 : true;
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: coords },
        properties: {
          name: text(p.name) || `ALERTCalifornia camera ${camId}`,
          state: 'CA',
          route: text(p.region) || null,
          direction,
          status: stale ? 'stale' : 'online',
          imageUrl: `/api/cameras/regional/image?u=${encodeURIComponent(`https://cameras.alertcalifornia.org/public-camera-data/${camId}/latest-thumb.jpg`)}`,
          videoUrl: null,
          videoType: null,
          cameraType: 'Hazard',
          externalUrl: 'https://cameras.alertcalifornia.org/',
          attribution: source,
          stillAvailable: !stale,
          lastUpdated,
        },
      });
    }
    return { status: { state: 'CA', available: features.length > 0, count: features.length, source }, features };
  } catch (error) {
    return { status: { state: 'CA', available: false, count: 0, source, reason: (error as Error)?.message || 'unreachable' }, features: [] };
  }
}

async function nebraska(): Promise<SourceResult> {
  const source = 'Nebraska DOT (NDOT) travel cameras';
  // Nebraska DOT publishes camera locations via an ArcGIS FeatureServer.
  // No direct image URLs are published, so cameras are location-only with
  // an official viewer link.
  try {
    const data = await fetchJson('https://services1.arcgis.com/wpJGOi6N4Rq5cqFv/arcgis/rest/services/Cameras112421/FeatureServer/0/query?where=1%3D1&outFields=Name,Camera_ID,Lat,Long&outSR=4326&f=geojson&resultRecordCount=5000');
    const features: CameraFeature[] = [];
    for (const raw of Array.isArray(data?.features) ? data.features : []) {
      const p = raw?.properties || {};
      const coords = point(p.Long, p.Lat);
      if (!coords) continue;
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: coords },
        properties: {
          name: text(p.Name) || `Nebraska camera ${p.Camera_ID ?? ''}`.trim(),
          state: 'NE',
          route: null,
          direction: null,
          status: 'active',
          imageUrl: null,
          externalUrl: 'https://511.nebraska.gov/',
          attribution: source,
          stillAvailable: false,
        },
      });
    }
    return { status: { state: 'NE', available: features.length > 0, count: features.length, source }, features };
  } catch (error) {
    return { status: { state: 'NE', available: false, count: 0, source, reason: (error as Error)?.message || 'unreachable' }, features: [] };
  }
}

const SOURCES: Record<string, () => Promise<SourceResult>> = {
  ar: arkansas,
  tx: texas,
  tn: tennessee,
  mo: missouri,
  ok: oklahoma,
  ia: iowa,
  fl: florida,
  ky: kentucky,
  ga: georgia,
  mn: minnesota,
  ny: newYork,
  nd: northDakota,
  sd: southDakota,
  ms: mississippi,
  il: illinois,
  ne: nebraska,
  ca: alertCalifornia,
};

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const requested = (searchParams.get('states') || 'ar,tx,tn,mo,ok,ia,fl,ky,ga,mn,ny,nd,sd,ms,il,ne,ca')
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter((value) => value in SOURCES);
  const keys = requested.length ? requested : Object.keys(SOURCES);

  const results = await Promise.all(keys.map((key) => SOURCES[key]()));
  const features = results.flatMap((result) => result.features);
  // Spec §3 media classification, derived from what each provider actually
  // publishes: a published stream URL is a continuous feed (LIVE_VIDEO); a
  // published still is a periodically refreshed snapshot; location-only
  // cameras are UNKNOWN (media exists at the official viewer but is not
  // verified embeddable here). Stills are never labeled as video.
  for (const f of features) {
    const p = f.properties as any;
    if (!p.mediaClass) {
      p.mediaClass = p.videoUrl ? 'LIVE_VIDEO' : p.imageUrl ? 'REFRESHING_SNAPSHOT' : 'UNKNOWN';
    }
  }
  const statuses = results.map((result) => result.status);
  return NextResponse.json(
    {
      type: 'FeatureCollection',
      features,
      meta: {
        count: features.length,
        fetchedAt: new Date().toISOString(),
        sources: statuses,
        attribution: 'State DOT camera services (AR/TX/TN/MO/OK/IA/FL/KY/GA/MN/NY/ND/SD/MS/IL/NE) and ALERTCalifornia (CA); images and streams remain © their owners.',
      },
    },
    { headers: { 'Cache-Control': 'public, max-age=120, stale-while-revalidate=300' } },
  );
}
