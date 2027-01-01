import { NextResponse } from 'next/server';
import { fetchFaaPanoramas, fetchFaaSites, faaSiteDetailUrl, type FaaSite } from '@/lib/cameras/faa';

export const dynamic = 'force-dynamic';

/**
 * FAA WeatherCams (weathercams.faa.gov) — directional still cameras.
 *
 * Emits one GeoJSON feature per directional camera (North/East/South/West…)
 * so the existing camera layer/popup work unchanged. Imagery is resolved
 * lazily on popup open via ./image?cameraId=… (FAA stills refresh every few
 * minutes; they are REFRESHING_SNAPSHOTs, never continuous video).
 *
 * Classification (spec §3): REFRESHING_SNAPSHOT normally; OFFLINE when the
 * provider reports the camera out of order/in maintenance or its last
 * successful image is over 24 h old. Sites with 360° panoramas carry
 * `panoramaUrl` (official FAA viewer) — the directional stills keep their
 * snapshot classification; the panorama itself is clear-day imagery and is
 * never mislabeled as a live directional feed.
 *
 * Attribution: FAA WeatherCams; third-party sites (e.g. NAV CANADA, UCSD)
 * keep their operator attribution in every feature.
 */

const STALE_OFFLINE_MS = 24 * 3600 * 1000;

type MediaClass = 'LIVE_VIDEO' | 'LIVE_PANORAMA' | 'REFRESHING_SNAPSHOT' | 'TIMELAPSE' | 'OFFLINE' | 'RESTRICTED' | 'UNKNOWN';

function classifyCamera(site: FaaSite, cam: FaaSite['cameras'][number]): { mediaClass: MediaClass; status: string } {
  const lastMs = cam.cameraLastSuccess ? Date.parse(cam.cameraLastSuccess) : NaN;
  const stale = Number.isFinite(lastMs) && Date.now() - lastMs > STALE_OFFLINE_MS;
  if (!site.siteActive || site.siteInMaintenance || cam.cameraInMaintenance) {
    return { mediaClass: 'OFFLINE', status: 'maintenance' };
  }
  if (cam.cameraOutOfOrder || stale) {
    return { mediaClass: 'OFFLINE', status: cam.cameraOutOfOrder ? 'out of order' : 'stale — no recent image' };
  }
  return { mediaClass: 'REFRESHING_SNAPSHOT', status: 'online' };
}

export async function GET() {
  try {
    const [sites, panoramas] = await Promise.all([
      fetchFaaSites(),
      fetchFaaPanoramas().catch(() => []),
    ]);
    const panoSiteIds = new Set(panoramas.map((p) => p.siteId));

    const features: any[] = [];
    for (const site of sites) {
      if (site.latitude === null || site.longitude === null) continue;
      const hasPano = panoSiteIds.has(site.siteId);
      const attribution = site.operatedBy
        ? `FAA WeatherCams (${site.operatedBy})`
        : 'FAA WeatherCams';
      for (const cam of site.cameras) {
        if (!Number.isFinite(cam.cameraId)) continue;
        const { mediaClass, status } = classifyCamera(site, cam);
        features.push({
          type: 'Feature',
          geometry: {
            type: 'Point',
            coordinates: [cam.longitude ?? site.longitude, cam.latitude ?? site.latitude],
          },
          properties: {
            name: cam.cameraDirection
              ? `${site.siteName} — ${cam.cameraDirection}`
              : site.siteName,
            state: site.state || site.country || '',
            route: site.icao || site.siteIdentifier || null,
            direction: cam.cameraDirection || null,
            status,
            imageUrl: null,
            videoUrl: null,
            videoType: null,
            cameraType: 'Weather',
            externalUrl: faaSiteDetailUrl(site),
            panoramaUrl: hasPano ? faaSiteDetailUrl(site) : null,
            attribution,
            stillAvailable: mediaClass === 'REFRESHING_SNAPSHOT',
            lastUpdated: cam.cameraLastSuccess,
            mediaClass,
            faaCameraId: cam.cameraId,
            faaSiteId: site.siteId,
          },
        });
      }
    }

    return NextResponse.json(
      {
        type: 'FeatureCollection',
        features,
        meta: {
          count: features.length,
          fetchedAt: new Date().toISOString(),
          sources: [
            {
              state: 'FAA',
              available: true,
              count: features.length,
              source: 'FAA WeatherCams (weathercams.faa.gov)',
            },
          ],
          attribution:
            'FAA WeatherCams — imagery remains © FAA and the listed operators (incl. NAV CANADA for Canadian sites).',
        },
      },
      { headers: { 'Cache-Control': 'public, max-age=300, stale-while-revalidate=600' } },
    );
  } catch (error) {
    return NextResponse.json(
      {
        error: 'DATA UNAVAILABLE - FAA WeatherCams unavailable',
        detail: (error as Error)?.message || 'unreachable',
      },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
