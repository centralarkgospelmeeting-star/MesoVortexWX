/**
 * Phase 29C: sunrise/sunset solar calculation (NOAA fractional-year
 * approximation, ~1–2 min accuracy) for the Day/Night adaptive basemap.
 * Pure math on lat/lon/date — no external dataset or network call.
 */

export type SunTimes = {
  sunrise: Date;
  sunset: Date;
};

const RAD = Math.PI / 180;

function fractionalYearGamma(date: Date): number {
  const start = Date.UTC(date.getUTCFullYear(), 0, 0);
  const doy = Math.floor((date.getTime() - start) / 86_400_000);
  return (2 * Math.PI / 365) * (doy - 1 + (date.getUTCHours() - 12 + date.getUTCMinutes() / 60) / 24);
}

/** Returns sunrise/sunset UTC instants for the UTC date of `date`, or null
 *  during polar day/night (sun never sets/rises that day). */
export function sunTimes(lat: number, lon: number, date: Date): SunTimes | null {
  const gamma = fractionalYearGamma(date);
  const eqtime = 229.18 * (0.000075 + 0.001868 * Math.cos(gamma) - 0.032077 * Math.sin(gamma)
    - 0.014615 * Math.cos(2 * gamma) - 0.040849 * Math.sin(2 * gamma)); // minutes
  const decl = 0.006918 - 0.399912 * Math.cos(gamma) + 0.070257 * Math.sin(gamma)
    - 0.006758 * Math.cos(2 * gamma) + 0.000907 * Math.sin(2 * gamma)
    - 0.002697 * Math.cos(3 * gamma) + 0.00148 * Math.sin(3 * gamma); // radians
  const latRad = lat * RAD;
  const zenith = 90.833 * RAD;
  const cosHa = Math.cos(zenith) / (Math.cos(latRad) * Math.cos(decl)) - Math.tan(latRad) * Math.tan(decl);
  if (cosHa > 1 || cosHa < -1) return null; // polar night / polar day
  const ha = Math.acos(cosHa); // radians
  const sunriseMin = 720 - 4 * (lon + ha / RAD) - eqtime;
  const sunsetMin = 720 - 4 * (lon - ha / RAD) - eqtime;
  const dayStart = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  return {
    sunrise: new Date(dayStart + sunriseMin * 60000),
    sunset: new Date(dayStart + sunsetMin * 60000),
  };
}

/** True when the sun is above the horizon at (lat, lon, now). */
export function isDaytimeAt(lat: number, lon: number, now: Date): boolean {
  const times = sunTimes(lat, lon, now);
  if (!times) {
    // Polar day/night: decide by solar declination sign vs hemisphere.
    const gamma = fractionalYearGamma(now);
    const decl = 0.006918 - 0.399912 * Math.cos(gamma) + 0.070257 * Math.sin(gamma)
      - 0.006758 * Math.cos(2 * gamma) + 0.000907 * Math.sin(2 * gamma)
      - 0.002697 * Math.cos(3 * gamma) + 0.00148 * Math.sin(3 * gamma);
    return lat >= 0 ? decl > 0 : decl < 0;
  }
  return now >= times.sunrise && now <= times.sunset;
}
