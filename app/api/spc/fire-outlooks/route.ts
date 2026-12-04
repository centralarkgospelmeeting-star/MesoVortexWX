import { NextResponse } from 'next/server';
import { fetchJsonWithTimeout, errorPayload } from '../../../../lib/api-utils';

export const dynamic = 'force-dynamic';

const SERVICE_BASE = 'https://mapservices.weather.noaa.gov/vector/rest/services/fire_weather/SPC_firewx/MapServer';

function queryUrl(layerId: number): string {
  return `${SERVICE_BASE}/${layerId}/query?where=1%3D1&outFields=*&returnGeometry=true&outSR=4326&f=geojson`;
}

/** NOAA SPC_firewx uses paired child layers for each outlook day:
 * Day 1 = 1/2, Day 2 = 4/5, Day 3 = 7/8, ... Day 8 = 22/23. */
function layerIdsForDay(day: number): [number, number] {
  const first = 3 * (day - 1) + 1;
  return [first, first + 1];
}

const LAYER_NAMES: Record<number, string> = {
  1: 'Day 1 Outlook',
  2: 'Day 1 Outlook Dry Thunderstorm',
  4: 'Day 2 Outlook',
  5: 'Day 2 Outlook Dry Thunderstorm',
  7: 'Day 3 Dry Thunderstorm',
  8: 'Day 3 Winds and Low Humidity',
  10: 'Day 4 Dry Thunderstorm',
  11: 'Day 4 Winds and Low Humidity',
  13: 'Day 5 Dry Thunderstorm',
  14: 'Day 5 Winds and Low Humidity',
  16: 'Day 6 Dry Thunderstorm',
  17: 'Day 6 Winds and Low Humidity',
  19: 'Day 7 Dry Thunderstorm',
  20: 'Day 7 Winds and Low Humidity',
  22: 'Day 8 Dry Thunderstorm',
  23: 'Day 8 Winds and Low Humidity',
};

export async function GET(req: Request) {
  const rawDay = new URL(req.url).searchParams.get('day') || '1';
  const day = Number(rawDay);
  if (!Number.isInteger(day) || day < 1 || day > 8) {
    return NextResponse.json(errorPayload({ type: 'FeatureCollection', features: [] }, `${SERVICE_BASE}/`, `Invalid day ${rawDay}. Use 1-8.`), {
      status: 400,
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  const layerIds = layerIdsForDay(day);
  const results = await Promise.all(layerIds.map((layerId) => (
    fetchJsonWithTimeout(queryUrl(layerId), {
      headers: { 'User-Agent': 'MesoVortexWX/2.0' },
      timeoutMs: 15000,
    })
  )));

  const failed = results.find((result) => !result.ok);
  if (failed) {
    return NextResponse.json(errorPayload({ type: 'FeatureCollection', features: [] }, `${SERVICE_BASE}/`, failed.error), {
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  const features = results.flatMap((result) => {
    const data = result.ok ? result.data : null;
    const collection = Array.isArray(data?.features) ? data.features : [];
    // The NOAA service returns a no-area placeholder feature with null geometry.
    return collection.filter((feature: any) => feature?.geometry);
  });

  return NextResponse.json(
    {
      type: 'FeatureCollection',
      features,
      _meta: {
        fetchedAt: new Date().toISOString(),
        source: `${SERVICE_BASE}/`,
        ok: true,
        product: 'SPC Fire Weather Outlook',
        day,
        layers: layerIds.map((layerId) => ({ id: layerId, name: LAYER_NAMES[layerId] || `Layer ${layerId}` })),
        featureCount: features.length,
        note: features.length
          ? 'Real NOAA SPC fire weather outlook polygons.'
          : 'NOAA SPC_firewx returned no active fire weather risk areas for this day.',
      },
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}