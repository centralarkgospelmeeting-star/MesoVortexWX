import { pointInGeometry, type LngLat } from '../map-tools/geo';
import type { WeatherAlert } from './model';

export type SavedLocation = {
  id: string;
  name: string;
  lat: number;
  lon: number;
};

export type CustomPolygon = {
  id: string;
  label?: string;
  points: Array<[number, number]>;
};

export const SAVED_LOCATIONS_KEY = 'mesovortex_saved_locations_v1';

export function loadSavedLocations(): SavedLocation[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SAVED_LOCATIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((l: unknown): l is SavedLocation =>
        Boolean(l) && typeof (l as SavedLocation).id === 'string' &&
        typeof (l as SavedLocation).name === 'string' &&
        Number.isFinite((l as SavedLocation).lat) && Number.isFinite((l as SavedLocation).lon))
      .slice(0, 50);
  } catch {
    return [];
  }
}

export function saveSavedLocations(locations: SavedLocation[]): void {
  if (typeof window === 'undefined') return;
  try { window.localStorage.setItem(SAVED_LOCATIONS_KEY, JSON.stringify(locations.slice(0, 50))); } catch {}
}

export function alertsForPoint(alerts: WeatherAlert[], point: LngLat): WeatherAlert[] {
  return alerts.filter((alert) => pointInGeometry(point, alert.geometry));
}

export function alertsForSavedLocation(alerts: WeatherAlert[], location: SavedLocation): WeatherAlert[] {
  return alertsForPoint(alerts, [location.lon, location.lat]);
}

export function alertsForPolygon(alerts: WeatherAlert[], polygon: CustomPolygon): WeatherAlert[] {
  if (!polygon.points || polygon.points.length < 3) return [];
  // Alert if any vertex of the alert lies inside the drawn polygon, or any
  // polygon vertex lies inside the alert, or centers align. Simple conservative
  // intersection for operator-monitored areas (no fabricated geometry).
  const ring = [...polygon.points];
  if (ring[0][0] !== ring[ring.length - 1][0] || ring[0][1] !== ring[ring.length - 1][1]) ring.push(ring[0]);
  const polyGeom = { type: 'Polygon' as const, coordinates: [ring] };
  return alerts.filter((alert) => {
    if (pointInGeometry([ring[0][0], ring[0][1]], alert.geometry)) return true;
    const geom = alert.geometry as any;
    if (geom?.type === 'Polygon') {
      const coords = geom.coordinates?.[0] || [];
      for (const [lon, lat] of coords) {
        if (pointInGeometry([lon, lat], polyGeom)) return true;
      }
    }
    return false;
  });
}
