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
    externalUrl?: string | null;
    attribution: string;
    stillAvailable: boolean;
    lastUpdated?: string | null;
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
    timeoutMs: 25_000,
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
    const data = await fetchJson(`https://services7.arcgis.com/bF49JeI2xZRhCsD9/arcgis/rest/services/TxDoT_Cameras/FeatureServer/0/query?where=${where}&outFields=${fields}&outSR=4326&f=geojson&resultRecordCount=3200`);
    const features: CameraFeature[] = [];
    for (const raw of Array.isArray(data?.features) ? data.features : []) {
      const p = raw?.properties || {};
      const coords = point(raw?.geometry?.coordinates?.[0] ?? p.longitude, raw?.geometry?.coordinates?.[1] ?? p.latitude);
      const image = text(p.url);
      if (!coords || !image) continue;
      let host = '';
      try { host = new URL(image).hostname; } catch { continue; }
      if (host !== 'images-webcams.windy.com') continue;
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

async function louisiana(): Promise<SourceResult> {
  const source = 'Louisiana DOT (iDrive Louisiana / 511LA) traffic cameras';
  try {
    const data = await fetchJson('https://511la.org/api/v2/get/cameras');
    const features: CameraFeature[] = [];
    for (const raw of Array.isArray(data) ? data : []) {
      const p = raw?.properties || {};
      const coords = point(p.Longitude, p.Latitude);
      if (!coords) continue;
      const image = text(p.Views?.[0]?.Url);
      const video = text(p.Views?.[0]?.VideoUrl);
      let videoUrl: string | null = null;
      let videoType: 'hls' | 'dash' | 'mp4' | 'mjpeg' | null = null;
      if (video) {
        try {
          const vu = new URL(video);
          if (vu.protocol === 'https:') {
            if (video.toLowerCase().endsWith('.m3u8')) videoType = 'hls';
            else if (video.toLowerCase().endsWith('.mpd')) videoType = 'dash';
            else if (video.toLowerCase().match(/\.(mp4|webm|ogg)(\?|$)/i)) videoType = 'mp4';
            else if (/\.amp(\?|$)/i.test(video)) videoType = 'mjpeg';
            else videoType = 'mp4';
            videoUrl = `/api/cameras/regional/video?u=${encodeURIComponent(video)}`;
          }
        } catch { /* ignore invalid URL */ }
      }
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: coords },
        properties: {
          name: text(p.Location) || `Louisiana camera ${p.Id ?? ''}`.trim(),
          state: 'LA',
          route: text(p.Roadway),
          direction: text(p.Direction),
          status: text(p.Views?.[0]?.Status),
          imageUrl: image ? `/api/cameras/regional/image?u=${encodeURIComponent(image)}` : null,
          videoUrl,
          videoType,
          externalUrl: 'https://idrivearkansas.com/', // AR site shared - use LA DOT site instead
          attribution: source,
          stillAvailable: !!image,
        },
      });
    }
    return { status: { state: 'LA', available: true, count: features.length, source }, features };
  } catch (error) {
    return { status: { state: 'LA', available: false, count: 0, source, reason: (error as Error)?.message || 'unreachable' }, features: [] };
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
  la: louisiana,
};

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const requested = (searchParams.get('states') || 'ar,tx,tn,mo,ok,ia,fl,ky,ga,la')
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter((value) => value in SOURCES);
  const keys = requested.length ? requested : Object.keys(SOURCES);

  const results = await Promise.all(keys.map((key) => SOURCES[key]()));
  const features = results.flatMap((result) => result.features);
  const statuses = results.map((result) => result.status);
  return NextResponse.json(
    {
      type: 'FeatureCollection',
      features,
      meta: {
        count: features.length,
        fetchedAt: new Date().toISOString(),
        sources: statuses,
        attribution: 'State DOT camera services (AR/TX/TN/MO/OK/IA/FL/KY/GA/LA); images remain © their owners.',
      },
    },
    { headers: { 'Cache-Control': 'public, max-age=120, stale-while-revalidate=300' } },
  );
}
