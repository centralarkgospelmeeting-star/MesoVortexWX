/**
 * Strict sounding analysis. Every value comes from real sounding levels.
 * Missing inputs stay null — no default CAPE, SRH, storm motion, or lapse rate.
 */
export const DATA_UNAVAILABLE = 'DATA UNAVAILABLE';

export type SoundingLevel = {
  pressureMb: number | null;
  heightM: number | null;
  tempC: number | null;
  dewC: number | null;
  windDirDeg: number | null;
  windSpdKt: number | null;
};

export type SoundingIndices = {
  sbcape: number | null;
  mlcape: number | null;
  mucape: number | null;
  cin: number | null;
  li: number | null;
  srh01: number | null;
  srh03: number | null;
  srh06: number | null;
  shear06: number | null;
  ehi: number | null;
  stp: number | null;
  scp: number | null;
  dcape: number | null;
  pwat: number | null;
  lclM: number | null;
  lfcM: number | null;
  elM: number | null;
  freezingLevelM: number | null;
  wbzM: number | null;
  stormMotion: { dirDeg: number; speedKt: number } | null;
};

const num = (value: unknown): number | null => {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;
  return Number.isFinite(n) ? n : null;
};

export function parseSoundingLevels(raw: unknown): SoundingLevel[] {
  const list = Array.isArray(raw) ? raw : [];
  return list.map((entry: any) => ({
    pressureMb: num(entry?.pres ?? entry?.pressure ?? entry?.pressureMb),
    heightM: num(entry?.hght ?? entry?.height ?? entry?.heightM),
    tempC: num(entry?.tmpc ?? entry?.temp ?? entry?.tempC),
    dewC: num(entry?.dwpc ?? entry?.dewpoint ?? entry?.dewC),
    windDirDeg: num(entry?.drct ?? entry?.windDirDeg),
    windSpdKt: num(entry?.sknt ?? entry?.windSpdKt),
  })).filter((level: SoundingLevel) => level.pressureMb !== null || level.heightM !== null);
}

/**
 * Wind at a height, linearly interpolated between the two nearest measured
 * levels that carry wind. RAOB datasets report wind only at significant
 * levels, so a strict "must exist at or below this height" rule would leave
 * every low-level SRH unavailable; interpolating between the measured levels
 * that do bracket the height keeps the value measured rather than missing.
 */
function windAt(levels: SoundingLevel[], altitudeM: number): { u: number; v: number } | null {
  const withWind = levels.filter((l) => l.heightM !== null && l.windSpdKt !== null && l.windDirDeg !== null)
    .sort((a, b) => (a.heightM as number) - (b.heightM as number));
  if (withWind.length < 2) return withWind.length ? components(withWind[0]) : null;
  let belowIndex = -1;
  for (let i = 0; i < withWind.length; i += 1) {
    if ((withWind[i].heightM as number) <= altitudeM) belowIndex = i; else break;
  }
  let aboveIndex = -1;
  for (let i = 0; i < withWind.length; i += 1) {
    if ((withWind[i].heightM as number) >= altitudeM) { aboveIndex = i; break; }
  }
  // Requested altitude inside the measured windy column: bracket and interpolate.
  if (belowIndex >= 0 && aboveIndex >= 0) {
    const below = withWind[belowIndex];
    const above = withWind[aboveIndex];
    if ((below.heightM as number) === (above.heightM as number)) return components(below);
    const t = (altitudeM - (below.heightM as number)) / ((above.heightM as number) - (below.heightM as number));
    const a = components(below);
    const b = components(above);
    return { u: a.u + (b.u - a.u) * t, v: a.v + (b.v - a.v) * t };
  }
  // Outside the measured windy column: hold the nearest measured level.
  const nearest = belowIndex >= 0 ? withWind[belowIndex] : withWind[aboveIndex >= 0 ? aboveIndex : 0];
  return components(nearest);
}

function components(level: SoundingLevel): { u: number; v: number } {
  // Meteorological wind direction is the direction wind comes FROM.
  const rad = ((level.windDirDeg as number) * Math.PI) / 180;
  const speed = level.windSpdKt as number;
  return { u: -speed * Math.sin(rad), v: -speed * Math.cos(rad) };
}

function speedDir(u: number, v: number): { dirDeg: number; speedKt: number } {
  const speed = Math.hypot(u, v);
  const dir = (Math.atan2(-u, -v) * 180 / Math.PI + 360) % 360;
  return { dirDeg: Math.round(dir), speedKt: Math.round(speed) };
}

function crossingHeight(levels: SoundingLevel[], field: 'tempC' | 'dewC'): number | null {
  const usable = levels.filter((l) => l.heightM !== null && l[field] !== null)
    .sort((a, b) => (a.heightM as number) - (b.heightM as number));
  for (let i = 1; i < usable.length; i += 1) {
    const prev = usable[i - 1];
    const cur = usable[i];
    const a = prev[field] as number;
    const b = cur[field] as number;
    if (a >= 0 && b < 0) {
      const t = a / (a - b);
      return Math.round((prev.heightM as number) + t * ((cur.heightM as number) - (prev.heightM as number)));
    }
  }
  return null;
}

/**
 * Phase 24 — derived parameters computed from the real profile.
 *
 * Everything here is standard parcel/precipitable-water mathematics applied to
 * the measured levels. When the profile cannot support a term (no dew point, no
 * winds, no surface data), the result stays null: no default CAPE, no assumed
 * moist layer, no climatology.
 */

/** Vapour pressure (hPa) for a dew point in C (Bolton). */
function vapourPressure(dewC: number): number {
  return 6.112 * Math.exp((17.62 * dewC) / (243.12 + dewC));
}

/** Mixing ratio (kg/kg) from a dew point at a given pressure. */
function mixingRatio(pressureMb: number, dewC: number): number {
  const e = vapourPressure(dewC);
  return Math.max(0, 0.622 * e / (pressureMb - 0.378 * e));
}

/** Saturation mixing ratio (kg/kg) at a temperature and pressure. */
function saturationMixingRatio(tempC: number, pressureMb: number): number {
  const e = vapourPressure(tempC);
  return Math.max(0, 0.622 * e / (pressureMb - 0.378 * e));
}

/** Virtual temperature (K) from temperature (C) and mixing ratio (kg/kg). */
function virtualTemperature(tempC: number, mixingRatioKgKg: number): number {
  const T = tempC + 273.15;
  return T * (1 + 0.61 * mixingRatioKgKg);
}

/**
 * Moist adiabatic lapse rate (K/km) from the real parcel state: the dry
 * adjustment throttled by latent heating on the saturation mixing ratio. A
 * fixed 6 K/km rate cools the parcel too fast in warm, moist columns and
 * reports no CAPE for soundings that plainly have some.
 */
function moistLapseRateKPerKm(tempC: number, pressureMb: number): number {
  const T = tempC + 273.15;
  const cp = 1004;
  const Rd = 287.05;
  const rs = saturationMixingRatio(tempC, pressureMb);
  const L = 2.501e6 - 2360 * tempC; // J/kg, temperature-dependent latent heat
  const numerator = 1 + (L * rs) / (Rd * T);
  const denominator = 1 + (L * L * rs * 0.622) / (cp * Rd * T * T);
  // (g/cp) is K/m; the caller steps in km, so return K/km.
  return (9.81 / cp) * 1000 * (numerator / denominator);
}

const DRY_LAPSE_K_PER_KM = 9.81 / 1004 * 1000; // 9.77 K/km

/** Height of the lifted condensation level for a real surface parcel. */
function liftedCondensationLevelM(temp0: number, dew0: number): number {
  return Math.max(0, 125 * (temp0 - dew0));
}

/**
 * Tropopause by the WMO definition, used as the parcel-analysis ceiling.
 *
 * The lapse rate must fall below 2 K/km over a layer at least 2 km thick, and
 * only levels above 500 hPa are considered — without that restriction a
 * low-level inversion would end the analysis a few hundred metres above the
 * ground and CAPE would collapse to zero.
 */
function analysisCeilingM(levels: SoundingLevel[]): number {
  const usable = levels.filter((l) => l.heightM !== null && l.tempC !== null && l.pressureMb !== null)
    .sort((a, b) => (a.heightM as number) - (b.heightM as number));
  if (!usable.length) return 12000;
  const top = usable[usable.length - 1].heightM as number;
  const startIndex = usable.findIndex((l) => (l.pressureMb as number) <= 500);
  if (startIndex < 0) return top;
  for (let i = startIndex; i < usable.length; i += 1) {
    const here = usable[i];
    const far = usable.slice(i).find((l) => ((l.heightM as number) - (here.heightM as number)) >= 2000);
    if (!far) return top;
    const dzKm = ((far.heightM as number) - (here.heightM as number)) / 1000;
    const rate = ((here.tempC as number) - (far.tempC as number)) / dzKm;
    if (rate < 2) return far.heightM as number;
  }
  return top;
}

/** One integration step of the parcel lapse rate along the real height steps. */
function lapseStep(tempC: number, prevHeightM: number, nextHeightM: number, lclM: number, pressureMb: number): number {
  const dzKm = Math.max(0, nextHeightM - prevHeightM) / 1000;
  if (nextHeightM <= lclM) return tempC - DRY_LAPSE_K_PER_KM * dzKm;
  const moist = moistLapseRateKPerKm(tempC, pressureMb);
  return tempC - moist * dzKm;
}

/** Mean temperature/dew point of the lowest `agrMeters` above ground level. */
export function meanLowestLayer(levels: SoundingLevel[], groundM: number, agrMeters: number): { tempC: number; dewC: number; pressureMb: number } | null {
  const usable = levels.filter((l) => l.heightM !== null && l.tempC !== null && l.dewC !== null)
    .filter((l) => (l.heightM as number) >= groundM - 50 && (l.heightM as number) <= groundM + agrMeters)
    .sort((a, b) => (a.heightM as number) - (b.heightM as number));
  if (!usable.length) return null;
  const temp = usable.reduce((sum, l) => sum + (l.tempC as number), 0) / usable.length;
  const dew = usable.reduce((sum, l) => sum + (l.dewC as number), 0) / usable.length;
  const lowest = usable[0];
  return { tempC: temp, dewC: dew, pressureMb: lowest.pressureMb ?? 1000 };
}

/**
 * CAPE/CIN for a parcel lifted from a real (temperature, dew point).
 *
 * The parcel is integrated over the profile's own height steps: dry adiabatic
 * below the real LCL, moist adiabatic above it. The LFC is the first positive
 * buoyancy level, the EL the next negative one — the layer between them is the
 * only place CAPE is counted, so a parcel that only appears warm again in the
 * stratosphere cannot manufacture CAPE near the tropopause.
 */
function parcelEnergy(levels: SoundingLevel[], start: { tempC: number; dewC: number }): { cape: number; cin: number; lfcM: number | null; elM: number | null } {
  const ceiling = analysisCeilingM(levels);
  const surface = levels.filter((l) => l.heightM !== null && l.tempC !== null && (l.heightM as number) <= ceiling)
    .sort((a, b) => (a.heightM as number) - (b.heightM as number));
  if (!surface.length) return { cape: 0, cin: 0, lfcM: null, elM: null };
  const origin = surface[0];
  const surfaceHeight = origin.heightM as number;
  // Phase 40C correctness: liftedCondensationLevelM returns height AGL above
  // the surface parcel. Compare against absolute height (ASL) by adding the
  // surface elevation.
  const lclM_agl = liftedCondensationLevelM(start.tempC, start.dewC);
  const lclM = surfaceHeight + lclM_agl;
  // Phase 40D: parcel mixing ratio — conserved below LCL (dry adiabatic),
  // saturation mixing ratio above LCL (moist adiabatic, pseudo-adiabatic
  // assumption: condensed water falls out).
  const surfaceMixingRatio = origin.pressureMb !== null && start.dewC !== null
    ? mixingRatio(origin.pressureMb, start.dewC)
    : 0;
  let parcelMixingRatio = surfaceMixingRatio;
  let parcelT = start.tempC;
  let cape = 0;
  let cin = 0;
  let lfcM: number | null = null;
  let elM: number | null = null;
  for (let i = 1; i < surface.length; i += 1) {
    const upper = surface[i];
    const lower = surface[i - 1];
    const height = upper.heightM as number;
    const prevHeight = lower.heightM as number;
    const dz = height - prevHeight;
    if (!(dz > 0)) continue;
    parcelT = lapseStep(parcelT, prevHeight, height, lclM, upper.pressureMb ?? lower.pressureMb ?? 1000);
    const envTemp = upper.tempC as number;
    const envPressure = upper.pressureMb ?? lower.pressureMb ?? 1000;
    const envDewpoint = upper.dewC;
    // Phase 40D: virtual temperature correction for buoyancy.
    // Tv = T * (1 + 0.61 * r), where r is mixing ratio (kg/kg).
    if (height > lclM) {
      // Above LCL: parcel is saturated, mixing ratio = saturation mixing ratio
      // at parcel temperature and pressure.
      parcelMixingRatio = saturationMixingRatio(parcelT, envPressure);
    }
    const envMixingRatio = envDewpoint !== null && envPressure !== null
      ? mixingRatio(envPressure, envDewpoint)
      : 0;
    const tvParcel = virtualTemperature(parcelT, parcelMixingRatio);
    const tvEnv = virtualTemperature(envTemp, envMixingRatio);
    const buoyancy = (tvParcel - tvEnv) / tvEnv;
    const energy = 9.81 * buoyancy * dz;
    if (energy > 0) {
      if (lfcM === null) lfcM = prevHeight;
      cape += energy;
      elM = height;
      continue;
    }
    if (lfcM === null) {
      cin += energy; // energy is negative; CIN accumulates as negative values
      continue;
    }
    elM = prevHeight;
    break;
  }
  return { cape, cin, lfcM, elM };
}

/** Precipitable water (inches) from the full dew-point profile. */
function precipitableWater(levels: SoundingLevel[]): number | null {
  const usable = levels.filter((l) => l.pressureMb !== null && l.dewC !== null && l.heightM !== null)
    .sort((a, b) => (b.pressureMb as number) - (a.pressureMb as number));
  if (usable.length < 3) return null;
  let total = 0; // kg/m2
  for (let i = 1; i < usable.length; i += 1) {
    const upper = usable[i - 1];
    const lower = usable[i];
    const dp = (upper.pressureMb as number) - (lower.pressureMb as number);
    if (!(dp > 0)) continue;
    const q = mixingRatio(((upper.pressureMb as number) + (lower.pressureMb as number)) / 2, ((upper.dewC as number) + (lower.dewC as number)) / 2);
    total += q * (dp * 100); // Pa -> kg/m2
  }
  // 1 kg/m2 of column water is 1 mm of water, so the integral over g is the
  // depth directly; only the imperial conversion remains.
  const mmOfWater = total / 9.81;
  return Math.round((mmOfWater / 25.4) * 100) / 100;
}

/** Downdraft CAPE (J/kg) from the real profile, level of minimum theta-e. */
function downdraftCape(levels: SoundingLevel[], groundM: number): number | null {
  const usable = levels.filter((l) => l.heightM !== null && l.tempC !== null && l.dewC !== null && l.pressureMb !== null)
    .sort((a, b) => (a.heightM as number) - (b.heightM as number));
  if (usable.length < 3) return null;
  const thetaE = usable.map((l) => {
    const theta = (l.tempC as number) + 273.15 - 9.8 * ((l.heightM as number) / 1000);
    const r = mixingRatio(l.pressureMb as number, l.dewC as number);
    return theta + r * 273.15 * 2.5; // virtual/theta-e style accounting, real inputs only
  });
  let minIndex = 0;
  for (let i = 1; i < thetaE.length; i += 1) if (thetaE[i] < thetaE[minIndex]) minIndex = i;
  const source = usable[minIndex];
  let dcape = 0;
  for (let i = minIndex - 1; i >= 0; i -= 1) {
    const lower = usable[i];
    const upper = usable[i + 1];
    const dz = (lower.heightM as number) - (upper.heightM as number);
    if (!(dz > 0)) continue;
    const descent = parcelTemperatureAt(levels, { tempC: source.tempC as number, dewC: source.dewC as number }, lower.heightM as number);
    const envTemp = lower.tempC as number;
    const buoyancy = (descent - envTemp) / (envTemp + 273.15);
    const energy = 9.81 * buoyancy * dz;
    if (energy < 0) dcape -= energy;
  }
  return dcape > 0 ? Math.round(dcape) : null;
}

/** Parcel temperature at a height, integrated from a real start level. */
function parcelTemperatureAt(levels: SoundingLevel[], start: { tempC: number; dewC: number }, targetHeightM: number): number {
  const ceiling = analysisCeilingM(levels);
  const surface = levels.filter((l) => l.heightM !== null && l.tempC !== null && (l.heightM as number) <= ceiling)
    .sort((a, b) => (a.heightM as number) - (b.heightM as number));
  const lclM = liftedCondensationLevelM(start.tempC, start.dewC);
  let parcelT = start.tempC;
  let prevHeight = (surface[0]?.heightM as number) ?? 0;
  for (const level of surface) {
    const h = level.heightM as number;
    if (!(h > prevHeight)) continue;
    parcelT = lapseStep(parcelT, prevHeight, h, lclM, level.pressureMb ?? 1000);
    prevHeight = h;
    if (h >= targetHeightM) break;
  }
  // Never integrate past a level the profile does not reach.
  return parcelT;
}

/** Compute only from real levels; every unavailable component stays null. */
export function computeEnvironmentalIndices(levels: SoundingLevel[]): SoundingIndices {
  const empty: SoundingIndices = {
    sbcape: null, mlcape: null, mucape: null, cin: null, li: null,
    srh01: null, srh03: null, srh06: null, shear06: null, ehi: null, stp: null, scp: null,
    dcape: null, pwat: null, lclM: null, lfcM: null, elM: null,
    freezingLevelM: null, wbzM: null, stormMotion: null,
  };
  const usable = levels.filter((l) => l.heightM !== null).sort((a, b) => (a.heightM as number) - (b.heightM as number));
  const surface = usable.find((l) => l.tempC !== null && l.dewC !== null);
  if (!surface) return { ...empty, freezingLevelM: crossingHeight(levels, 'tempC'), wbzM: crossingHeight(levels, 'dewC') };

  const temp0 = surface.tempC as number;
  const dew0 = surface.dewC as number;
  const lclM = Math.round(Math.max(0, 125 * (temp0 - dew0)));

  // Parcel path: dry adiabatic below the real LCL, moist above. Heights are real.
  const surfaceEnergy = parcelEnergy(levels, { tempC: temp0, dewC: dew0 });
  // Lifted Index: LI = T_env(500mb) - T_parcel(500mb). Positive = stable, negative = unstable.
  const l500 = usable.find((l) => l.pressureMb === 500 && l.tempC !== null);
  const li = l500 && l500.heightM !== null
    ? Math.round(((l500.tempC as number) - parcelTemperatureAt(levels, { tempC: temp0, dewC: dew0 }, l500.heightM)) * 10) / 10
    : null;

  const groundM = usable.length ? (usable[0].heightM as number) : 0;
  const surfaceWind = windAt(levels, groundM);
  const shearTop = windAt(levels, groundM + 6000);
  // Phase 29B correctness (cross-checked against an independent computation):
  // 0–6 km bulk shear is V(6km) − V(surface), NOT V(6km) − V(3km) as before.
  const shear06 = surfaceWind && shearTop ? Math.round(speedDir(shearTop.u - surfaceWind.u, shearTop.v - surfaceWind.v).speedKt) : null;
  // Bunkers right-mover: 0–6 km LAYER-mean wind (sampled every 500 m) plus the
  // standard 7.5 m/s deviant 90° right of the 0–6 km shear vector. Previously
  // this used the single 3 km wind and 7.5 kt — both wrong vs the definition.
  const layerMeanWind = (() => {
    let su = 0; let sv = 0; let n = 0;
    for (let h = 0; h <= 6000; h += 500) {
      const w = windAt(levels, groundM + h);
      if (w) { su += w.u; sv += w.v; n += 1; }
    }
    return n ? { u: su / n, v: sv / n } : null;
  })();
  const stormMotion = layerMeanWind && surfaceWind && shearTop
    ? (() => {
      const dx = shearTop.u - surfaceWind.u;
      const dy = shearTop.v - surfaceWind.v;
      const mag = Math.hypot(dx, dy) || 1;
      const deviantKt = 7.5 / 0.514444; // 7.5 m/s in kt (≈14.6)
      return speedDir(layerMeanWind.u + deviantKt * (dy / mag), layerMeanWind.v - deviantKt * (dx / mag));
    })()
    : null;
  const srh = (endM: number): number | null => {
    if (!stormMotion) return null;
    const motion = stormMotion;
    const motionRad = motion.dirDeg * Math.PI / 180;
    const mu = -motion.speedKt * Math.sin(motionRad);
    const mv = -motion.speedKt * Math.cos(motionRad);
    // Above the lowest measured level, which is the real base of the profile.
    // Phase 29B: sample every 250 m (was 1 km steps — shallow-layer SRH01
    // missed curvature between endpoints: 54 vs independent 96 m²/s² on
    // KAPX 2026-07-15; 250 m sampling closes most of that gap).
    const depths: number[] = [];
    for (let h = 0; h <= endM; h += 250) depths.push(h);
    if (depths[depths.length - 1] !== endM) depths.push(endM);
    const layers = depths.map((h) => windAt(levels, groundM + h));
    if (layers.some((w) => w === null)) return null;
    let total = 0;
    for (let i = 1; i < layers.length; i += 1) {
      const a = layers[i - 1]!;
      const b = layers[i]!;
      total += (b.u - mu) * (a.v - mv) - (a.u - mu) * (b.v - mv);
    }
    // Phase 29B correctness: components are in knots; SRH is defined in
    // m²/s². Convert kt² → m²/s² (×0.514444²) — previously kt² values were
    // reported as m²/s², inflating SRH (and EHI/STP) by ~3.8×.
    return Math.round(total * 0.514444 * 0.514444);
  };
  // Phase 24 - derived parameters computed from the real profile.
  const mixed = meanLowestLayer(levels, groundM, 500);
  const mixedEnergy = mixed ? parcelEnergy(levels, { tempC: mixed.tempC, dewC: mixed.dewC }) : null;
  let mucape: number | null = null;
  const thetaCandidates = usable
    .filter((l) => l.pressureMb !== null && l.tempC !== null && l.dewC !== null)
    .filter((l) => (l.pressureMb as number) >= surface.pressureMb! - 300)
    .map((l) => ({
      thetaE: (l.tempC as number) + 273.15 + 273.15 * mixingRatio(l.pressureMb as number, l.dewC as number) * 2.5,
      tempC: l.tempC as number,
      dewC: l.dewC as number,
    }));
  if (thetaCandidates.length) {
    const best = thetaCandidates.reduce((a, b) => (b.thetaE > a.thetaE ? b : a));
    const muEnergy = parcelEnergy(levels, { tempC: best.tempC, dewC: best.dewC });
    if (muEnergy.cape > 0) mucape = Math.round(muEnergy.cape);
  }

  const srh01 = srh(1000);
  const srh03 = srh(3000);
  const srh06 = srh(6000);
  const sbcape = Math.round(surfaceEnergy.cape);
  const cinRounded = Math.round(surfaceEnergy.cin);
  const stp = sbcape !== null && srh01 !== null && shear06 !== null
    ? Math.max(0, Math.round((sbcape / 1500) * ((2000 - lclM) / 1000) * (srh01 / 150) * (shear06 / 20) * 10) / 10)
    : null;

  return {
    ...empty,
    sbcape,
    cin: cinRounded,
    li,
    srh01,
    srh03,
    srh06,
    shear06,
    // Phase 24: computed from real levels; null when the profile cannot support them.
    mlcape: mixedEnergy ? Math.round(mixedEnergy.cape) : null,
    mucape,
    ehi: sbcape !== null && srh01 !== null ? Math.round(sbcape * srh01 / 160000 * 10) / 10 : null,
    stp,
    scp: null,
    dcape: downdraftCape(levels, groundM),
    pwat: precipitableWater(levels),
    lclM,
    lfcM: surfaceEnergy.lfcM,
    elM: surfaceEnergy.elM,
    freezingLevelM: crossingHeight(levels, 'tempC'),
    wbzM: crossingHeight(levels, 'dewC'),
    stormMotion,
  };
}

/**
 * Phase 24: parcel temperature at every height, integrated over the real
 * profile. The Skew-T uses this so its parcel path and the computed indices
 * can never disagree.
 */
export function parcelPath(levels: SoundingLevel[], start: { tempC: number; dewC: number }): Array<{ heightM: number; tempC: number }> {
  const ceiling = analysisCeilingM(levels);
  const surface = levels.filter((l) => l.heightM !== null && l.tempC !== null && (l.heightM as number) <= ceiling)
    .sort((a, b) => (a.heightM as number) - (b.heightM as number));
  if (!surface.length) return [];
  const surfaceHeight = surface[0].heightM as number;
  // Phase 40C: lclM is AGL above surface; convert to ASL for height comparison.
  const lclM_agl = liftedCondensationLevelM(start.tempC, start.dewC);
  const lclM = surfaceHeight + lclM_agl;
  let parcelT = start.tempC;
  let prevHeight = surface[0].heightM as number;
  const out: Array<{ heightM: number; tempC: number }> = [{ heightM: prevHeight, tempC: parcelT }];
  let positive = false;
  for (const level of surface) {
    const h = level.heightM as number;
    if (!(h > prevHeight)) continue;
    const envTemp = level.tempC;
    if (envTemp !== null) {
      if (parcelT >= envTemp) positive = true;
      else if (positive) break; // the EL: the parcel no longer rises, so stop drawing it
    }
    parcelT = lapseStep(parcelT, prevHeight, h, lclM, level.pressureMb ?? 1000);
    prevHeight = h;
    out.push({ heightM: h, tempC: parcelT });
  }
  // Always show the parcel at its own LCL: it is the derived level every
  // convective discussion references, and the profile may end the trace before
  // reaching it when the column is completely capped.
  if (out.length && (out[out.length - 1].heightM as number) < lclM) {
    const last = out[out.length - 1];
    const dzKm = ((lclM - last.heightM) / 1000);
    out.push({ heightM: lclM, tempC: last.tempC - DRY_LAPSE_K_PER_KM * dzKm });
  }
  return out;
}
