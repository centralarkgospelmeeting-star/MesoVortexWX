export const FAVORITE_STATIONS_KEY = 'mesovortex_favorite_stations_v1';

export type FavoriteStation = {
  id: string;
  stationId: string;
  name: string | null;
  icao: string | null;
  network: string;
  lat: number;
  lon: number;
  kind: 'station' | 'airport' | 'observation';
};

export function loadFavoriteStations(): FavoriteStation[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(FAVORITE_STATIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((f: unknown): f is FavoriteStation => Boolean(f) && typeof (f as FavoriteStation).id === 'string').slice(0, 100) : [];
  } catch { return []; }
}

export function saveFavoriteStations(favorites: FavoriteStation[]): void {
  if (typeof window === 'undefined') return;
  try { window.localStorage.setItem(FAVORITE_STATIONS_KEY, JSON.stringify(favorites.slice(0, 100))); } catch {}
}

export function favoriteKindFor(network: string, icao: string | null): FavoriteStation['kind'] {
  if (icao) return 'airport';
  if (network === 'mesonet' || network === 'pws' || network === 'coop' || network === 'buoy' || network === 'marine') return 'observation';
  return 'station';
}
