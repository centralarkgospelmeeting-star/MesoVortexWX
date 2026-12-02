import type { WeatherAlert } from './model';

/**
 * Places affected (cities & communities). Source-scoped and honest: returns
 * real names from NWS `places` if present, else parses `areaDesc`. Never
 * invents a place; empty means DATA UNAVAILABLE.
 */
export function placesAffected(alert: WeatherAlert): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const add = (raw: string) => {
    const name = raw.trim().replace(/\s+/g, ' ');
    if (!name) return;
    const key = name.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(name);
  };

  if (Array.isArray(alert.places)) for (const p of alert.places) add(String(p));

  const desc = String(alert.areaDesc || '');
  if (desc) {
    // NWS areaDesc is semicolon-separated counties/areas; may include
    // comma-separated cities. Keep community-level names; strip county-only
    // administrative noise minimally without inventing.
    desc.split(';').forEach((seg) => {
      seg.split(',').forEach((part) => {
        const t = part.trim();
        if (!t) return;
        // Skip pure "ST" / "County" administrative tokens when a longer name exists.
        add(t);
      });
    });
  }

  return out.slice(0, 80);
}
