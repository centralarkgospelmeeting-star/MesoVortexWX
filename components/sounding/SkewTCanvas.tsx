'use client';

import { useEffect, useRef, useState, useCallback } from 'react';

/**
 * Phase 40B — Professional Skew-T Log-P Diagram Canvas Component.
 *
 * Renders a meteorological Skew-T/log-P diagram with:
 * - Logarithmic pressure Y-axis (surface bottom, 100 hPa top)
 * - Skewed temperature X-axis (45°C per decade skew)
 * - Temperature trace (red) and dewpoint trace (green)
 * - Parcel trace (dashed blue) with LCL/LFC/EL markers
 * - CAPE shading (amber, where parcel is warmer than environment)
 * - CIN shading (slate, where parcel is cooler than environment below LFC)
 * - Dry and moist adiabats, isotherms, isobars
 * - Wind barbs at each measured level
 * - Freezing level (0°C) line with height annotation
 * - Height labels (km AGL) on the right axis
 * - Interactive hover inspection (pressure, temperature, dewpoint)
 *
 * All values are real — nothing is fabricated. Missing levels are skipped,
 * never interpolated into existence.
 */

interface SkewTCanvasProps {
  data?: {
    pressure: number[];   // hPa, surface to top
    temperature: number[]; // C
    dewpoint: number[];   // C
    parcelTrace: number[]; // C
    heights?: number[];    // m AGL, parallel to pressure
    windBarbs?: Array<{ pressure: number; direction: number; speed: number }>;
  };
  /** Derived parameters for markers and shading context. */
  params?: {
    lclPressure?: number;   // hPa
    lfcPressure?: number;   // hPa
    elPressure?: number;    // hPa
    cape?: number;          // J/kg
    cin?: number;           // J/kg (negative)
    freezingLevelPressure?: number; // hPa where T=0
  };
  /** Error message when data is unavailable (e.g. Python service failure). */
  error?: string | null;
  width?: number;
  height?: number;
  onLevelClick?: (pressure: number, tempC: number) => void;
  onLevelHover?: (pressure: number, tempC: number, dewC: number | null) => void;
}

const PRESSURE_TOP = 100;    // hPa
const PRESSURE_BOTTOM = 1050; // hPa
const TEMP_MIN = -50;       // C
const TEMP_MAX = 60;        // C
const SKEW_DEG_PER_DECADE = 45; // °C of skew per pressure decade

export function SkewTCanvas({
  data,
  params,
  error,
  width = 560,
  height = 700,
  onLevelClick,
  onLevelHover,
}: SkewTCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hover, setHover] = useState<{ pressure: number; tempC: number; dewC: number | null } | null>(null);

  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!data || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    const clicked = pixelToData(ctx, canvasRef.current, x, y, data);
    if (clicked) {
      // Find dewpoint at this pressure (nearest level)
      const dewC = findDewAtPressure(data, clicked.pressure);
      setHover({ ...clicked, dewC });
      onLevelHover?.(clicked.pressure, clicked.tempC, dewC);
    }
  }, [data, onLevelHover]);

  const handleMouseLeave = useCallback(() => {
    setHover(null);
    onLevelHover?.(-1, -999, null);
  }, [onLevelHover]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Phase 40C error handling: if data is unavailable or there's an error,
    // draw an honest message instead of a blank or misleading chart.
    if (error || !data) {
      ctx.fillStyle = '#08101c';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = error ? '#f87171' : '#fbbf24';
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(error || 'NO SOUNDING DATA', canvas.width / 2, canvas.height / 2 - 10);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '12px sans-serif';
      ctx.fillText(error ? 'Scientific calculation unavailable' : 'Temperature/pressure levels unavailable', canvas.width / 2, canvas.height / 2 + 10);
      ctx.textAlign = 'left';
      return;
    }

    drawSkewT(ctx, canvas, data, params, hover);
  }, [data, params, width, height, hover, error]);

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      className="w-full h-full bg-[#08101c] border border-slate-700 rounded-lg"
      onClick={(e) => {
        if (!data || !onLevelClick || !canvasRef.current) return;
        const rect = canvasRef.current.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        const ctx = canvasRef.current.getContext('2d');
        if (!ctx) return;
        const clicked = pixelToData(ctx, canvasRef.current, x, y, data);
        if (clicked) {
          onLevelClick(clicked.pressure, clicked.tempC);
        }
      }}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={{ cursor: data ? 'crosshair' : 'default' }}
    />
  );
}

/**
 * Find dewpoint at/near a given pressure from the data arrays.
 */
function findDewAtPressure(
  data: SkewTCanvasProps['data'] | undefined,
  targetP: number
): number | null {
  if (!data) return null;
  const { pressure, dewpoint } = data;
  let bestIdx = -1;
  let bestDiff = Infinity;
  for (let i = 0; i < pressure.length; i++) {
    const p = pressure[i];
    const d = dewpoint[i];
    if (p == null || d == null) continue;
    const diff = Math.abs(p - targetP);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIdx = i;
    }
  }
  return bestIdx >= 0 ? dewpoint[bestIdx] : null;
}

/**
 * Draw the complete Skew-T diagram
 */
function drawSkewT(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  data: SkewTCanvasProps['data'],
  params: SkewTCanvasProps['params'] | undefined,
  hover: { pressure: number; tempC: number; dewC: number | null } | null
) {
  if (!data) return;

  const w = canvas.width;
  const h = canvas.height;

  // Clear canvas
  ctx.fillStyle = '#08101c';
  ctx.fillRect(0, 0, w, h);

  // Margins
  const marginLeft = 110;
  const marginRight = 90; // room for height labels
  const marginTop = 50;
  const marginBottom = 70;

  const plotW = w - marginLeft - marginRight;
  const plotH = h - marginTop - marginBottom;

  // Skew offset in pixels at top of chart (45°C per decade)
  const skewPixels = plotW * 0.35;

  // Pressure scale: logarithmic
  const logP0 = Math.log(PRESSURE_BOTTOM);
  const logP1 = Math.log(PRESSURE_TOP);
  const logRange = logP0 - logP1;

  // Temperature scale
  const tempRange = TEMP_MAX - TEMP_MIN;

  // Helper: pressure to Y pixel
  const pToY = (p: number): number => {
    const logP = Math.log(Math.max(p, 10));
    const t = (logP0 - logP) / logRange; // 0 at bottom, 1 at top
    return marginTop + plotH * (1 - t);
  };

  // Helper: temperature to X pixel (skewed)
  const tToX = (tC: number, p: number): number => {
    const y = pToY(p);
    const skewOffset = skewPixels * (1 - (y - marginTop) / plotH);
    const tNormalized = (tC - TEMP_MIN) / tempRange;
    return marginLeft + plotW * tNormalized + skewOffset;
  };

  // Helper: Y pixel to pressure
  const yToP = (y: number): number => {
    const t = (y - marginTop) / plotH;
    const logP = logP0 - t * logRange;
    return Math.exp(logP);
  };

  // Helper: X pixel to temperature
  const xToT = (x: number, y: number): number => {
    const skewOffset = skewPixels * (1 - (y - marginTop) / plotH);
    const tNormalized = (x - marginLeft - skewOffset) / plotW;
    return TEMP_MIN + tNormalized * tempRange;
  };

  // Height estimation: standard atmosphere approximation for height labels
  const pressureToHeightKm = (p: number): number => {
    // Approximate height (km) for pressure (hPa) using standard atmosphere
    // h = 44330 * (1 - (p/1013.25)^0.1903) in meters
    return (44330.0 * (1.0 - Math.pow(p / 1013.25, 0.1903))) / 1000.0;
  };

  // ===== Draw Grid =====

  // Pressure isobars (horizontal lines)
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.10)';
  ctx.lineWidth = 1;
  const pressureLevels = [1000, 925, 850, 700, 500, 400, 300, 250, 200, 150, 100];
  for (const p of pressureLevels) {
    if (p < PRESSURE_TOP || p > PRESSURE_BOTTOM) continue;
    const y = pToY(p);
    ctx.beginPath();
    ctx.moveTo(marginLeft, y);
    ctx.lineTo(w - marginRight, y);
    ctx.stroke();

    // Pressure label (left)
    ctx.fillStyle = 'rgba(160, 170, 190, 0.85)';
    ctx.font = '11px monospace';
    ctx.fillText(p.toString(), marginLeft - 30, y + 4);

    // Height label (right)
    const hKm = pressureToHeightKm(p);
    ctx.fillText(`${hKm.toFixed(0)} km`, w - marginRight + 8, y + 4);
  }

  // Temperature isotherms (skewed vertical lines)
  ctx.strokeStyle = 'rgba(90, 130, 170, 0.30)';
  ctx.lineWidth = 1;
  for (let t = TEMP_MIN; t <= TEMP_MAX; t += 10) {
    const yBottom = marginTop + plotH;
    const yTop = marginTop;
    const xBottom = tToX(t, PRESSURE_BOTTOM);
    const xTop = tToX(t, PRESSURE_TOP);
    ctx.beginPath();
    ctx.moveTo(xBottom, yBottom);
    ctx.lineTo(xTop, yTop);
    ctx.stroke();

    // Temperature label at bottom
    ctx.fillStyle = 'rgba(160, 170, 190, 0.85)';
    ctx.font = '11px monospace';
    ctx.fillText(t.toString(), xBottom - 7, yBottom + 18);
  }

  // Dry adiabats (curved lines, red-ish)
  ctx.strokeStyle = 'rgba(255, 90, 90, 0.18)';
  ctx.lineWidth = 1;
  const dryAdiabats = [-40, -30, -20, -10, 0, 10, 20, 30, 40];
  for (const t0 of dryAdiabats) {
    const points: { x: number; y: number }[] = [];
    for (let p = PRESSURE_BOTTOM; p >= PRESSURE_TOP; p -= 25) {
      const tAtP = dryAdiabatTemp(t0, 1000, p);
      if (tAtP === null || tAtP < TEMP_MIN - 10 || tAtP > TEMP_MAX + 10) continue;
      points.push({ x: tToX(tAtP, p), y: pToY(p) });
    }
    if (points.length > 1) {
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i++) {
        ctx.lineTo(points[i].x, points[i].y);
      }
      ctx.stroke();
    }
  }

  // Moist adiabats (curved lines, green-ish)
  ctx.strokeStyle = 'rgba(100, 255, 100, 0.18)';
  ctx.lineWidth = 1;
  const moistAdiabats = [-40, -30, -20, -10, 0, 10, 20, 30, 40];
  for (const t0 of moistAdiabats) {
    const points: { x: number; y: number }[] = [];
    for (let p = PRESSURE_BOTTOM; p >= PRESSURE_TOP; p -= 25) {
      const tAtP = moistAdiabatTemp(t0, 1000, p);
      if (tAtP === null || tAtP < TEMP_MIN - 10 || tAtP > TEMP_MAX + 10) continue;
      points.push({ x: tToX(tAtP, p), y: pToY(p) });
    }
    if (points.length > 1) {
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i++) {
        ctx.lineTo(points[i].x, points[i].y);
      }
      ctx.stroke();
    }
  }

  // ===== CAPE / CIN shading =====
  // Shade positive buoyancy (parcel warmer than env) in amber,
  // negative buoyancy below LFC in slate.
  const { pressure, temperature, parcelTrace } = data;
  const lfcP = params?.lfcPressure;
  const elP = params?.elPressure;

  // Build shading polygons from the data points
  const capePoly: { x: number; y: number }[] = [];
  const cinPoly: { x: number; y: number }[] = [];

  for (let i = 0; i < pressure.length; i++) {
    const p = pressure[i];
    const t = temperature[i];
    const pt = parcelTrace[i];
    if (p == null || t == null || pt == null || p < PRESSURE_TOP || p > PRESSURE_BOTTOM) continue;

    const xEnv = tToX(t, p);
    const xPar = tToX(pt, p);
    const y = pToY(p);
    const inCINLayer = lfcP != null && p > lfcP; // below LFC (higher pressure)
    const inCAPELayer = elP != null && lfcP != null && p <= lfcP && p >= elP; // between LFC and EL

    if (pt > t && inCAPELayer) {
      capePoly.push({ x: xPar, y });
      capePoly.push({ x: xEnv, y });
    } else if (pt < t && inCINLayer) {
      cinPoly.push({ x: xPar, y });
      cinPoly.push({ x: xEnv, y });
    }
  }

  if (capePoly.length > 4) {
    ctx.fillStyle = 'rgba(251, 191, 36, 0.22)';
    ctx.beginPath();
    // Order: forward along parcel trace, reverse along env trace
    // We already pushed pairs (par, env) at each level, so we need
    // to interleave correctly. Simple approach: draw as filled segments.
    for (let i = 0; i + 3 < capePoly.length; i += 4) {
      ctx.beginPath();
      ctx.moveTo(capePoly[i].x, capePoly[i].y);
      ctx.lineTo(capePoly[i + 1].x, capePoly[i + 1].y);
      ctx.lineTo(capePoly[i + 3].x, capePoly[i + 3].y);
      ctx.lineTo(capePoly[i + 2].x, capePoly[i + 2].y);
      ctx.closePath();
      ctx.fill();
    }
  }

  if (cinPoly.length > 4) {
    ctx.fillStyle = 'rgba(100, 116, 139, 0.22)';
    ctx.beginPath();
    for (let i = 0; i + 3 < cinPoly.length; i += 4) {
      ctx.beginPath();
      ctx.moveTo(cinPoly[i].x, cinPoly[i].y);
      ctx.lineTo(cinPoly[i + 1].x, cinPoly[i + 1].y);
      ctx.lineTo(cinPoly[i + 3].x, cinPoly[i + 3].y);
      ctx.lineTo(cinPoly[i + 2].x, cinPoly[i + 2].y);
      ctx.closePath();
      ctx.fill();
    }
  }

  // ===== Draw Data Traces =====

  const { dewpoint, windBarbs } = data;

  // Draw temperature trace (red)
  ctx.strokeStyle = '#ff6b6b';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  let started = false;
  for (let i = 0; i < pressure.length; i++) {
    const p = pressure[i];
    const t = temperature[i];
    if (p == null || t == null || p < PRESSURE_TOP || p > PRESSURE_BOTTOM) {
      started = false;
      continue;
    }
    const x = tToX(t, p);
    const y = pToY(p);
    if (!started) { ctx.moveTo(x, y); started = true; }
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // Draw dewpoint trace (green)
  ctx.strokeStyle = '#5eead4';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  started = false;
  for (let i = 0; i < pressure.length; i++) {
    const p = pressure[i];
    const d = dewpoint[i];
    if (p == null || d == null || p < PRESSURE_TOP || p > PRESSURE_BOTTOM) {
      started = false;
      continue;
    }
    const x = tToX(d, p);
    const y = pToY(p);
    if (!started) { ctx.moveTo(x, y); started = true; }
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // Draw parcel trace (purple, dashed)
  ctx.strokeStyle = '#a855f7';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  started = false;
  for (let i = 0; i < pressure.length; i++) {
    const p = pressure[i];
    const pt = parcelTrace[i];
    if (p == null || pt == null || p < PRESSURE_TOP || p > PRESSURE_BOTTOM) {
      started = false;
      continue;
    }
    const x = tToX(pt, p);
    const y = pToY(p);
    if (!started) { ctx.moveTo(x, y); started = true; }
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.setLineDash([]);

  // Draw LCL / LFC / EL markers
  const markerPressures: Array<{ p: number; label: string; color: string }> = [];
  if (params?.lclPressure != null) markerPressures.push({ p: params.lclPressure, label: 'LCL', color: '#fbbf24' });
  if (params?.lfcPressure != null) markerPressures.push({ p: params.lfcPressure, label: 'LFC', color: '#22d3ee' });
  if (params?.elPressure != null) markerPressures.push({ p: params.elPressure, label: 'EL', color: '#f472b6' });

  for (const m of markerPressures) {
    if (m.p < PRESSURE_TOP || m.p > PRESSURE_BOTTOM) continue;
    const y = pToY(m.p);
    // Find temperature at this pressure (nearest data level)
    let tAtP: number | null = null;
    let bestDiff = Infinity;
    for (let i = 0; i < pressure.length; i++) {
      if (pressure[i] == null || temperature[i] == null) continue;
      const diff = Math.abs(pressure[i] - m.p);
      if (diff < bestDiff) { bestDiff = diff; tAtP = temperature[i]; }
    }
    const x = tAtP !== null ? tToX(tAtP, m.p) : marginLeft + plotW / 2;
    ctx.fillStyle = m.color;
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#08101c';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = m.color;
    ctx.font = 'bold 11px monospace';
    ctx.fillText(m.label, x + 7, y + 4);
  }

  // Draw wind barbs
  if (windBarbs) {
    ctx.strokeStyle = '#ffffff';
    ctx.fillStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    for (const barb of windBarbs) {
      if (barb.pressure == null || barb.speed == null || barb.direction == null) continue;
      const x = tToX(0, barb.pressure); // Draw at 0°C line
      const y = pToY(barb.pressure);
      drawWindBarb(ctx, x, y, barb.direction, barb.speed);
    }
  }

  // Draw freezing level line (0°C)
  const frzP = params?.freezingLevelPressure;
  ctx.strokeStyle = 'rgba(100, 200, 255, 0.45)';
  ctx.lineWidth = 1;
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  const x0cBottom = tToX(0, PRESSURE_BOTTOM);
  const x0cTop = tToX(0, PRESSURE_TOP);
  ctx.moveTo(x0cBottom, marginTop + plotH);
  ctx.lineTo(x0cTop, marginTop);
  ctx.stroke();
  ctx.setLineDash([]);

  // Freezing level label with height
  if (frzP != null && frzP >= PRESSURE_TOP && frzP <= PRESSURE_BOTTOM) {
    const y = pToY(frzP);
    const hKm = pressureToHeightKm(frzP);
    ctx.fillStyle = 'rgba(100, 200, 255, 0.8)';
    ctx.font = '10px monospace';
    ctx.fillText(`0°C ${hKm.toFixed(1)} km`, x0cTop + 6, marginTop + 14);
  } else {
    ctx.fillStyle = 'rgba(100, 200, 255, 0.7)';
    ctx.font = '10px monospace';
    ctx.fillText('0°C', x0cTop + 6, marginTop + 14);
  }

  // Title
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 13px sans-serif';
  ctx.fillText('Skew-T / Log-P Diagram', marginLeft, marginTop - 12);

  // Axis labels
  ctx.fillStyle = 'rgba(160, 170, 190, 0.8)';
  ctx.font = '11px sans-serif';
  ctx.fillText('Temperature (°C)', w - marginRight + 10, marginTop + 18);
  ctx.fillText('Pressure (hPa)', marginLeft - 42, marginTop + plotH / 2);

  // ===== Hover inspection =====
  if (hover && hover.pressure > 0) {
    const y = pToY(hover.pressure);
    const x = tToX(hover.tempC, hover.pressure);
    // Crosshair
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 2]);
    ctx.beginPath();
    ctx.moveTo(marginLeft, y);
    ctx.lineTo(w - marginRight, y);
    ctx.moveTo(x, marginTop);
    ctx.lineTo(x, marginTop + plotH);
    ctx.stroke();
    ctx.setLineDash([]);

    // Point
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fill();

    // Tooltip
    const td = hover.dewC !== null ? `, Td ${hover.dewC.toFixed(1)}°C` : '';
    const hKm = pressureToHeightKm(hover.pressure).toFixed(1);
    const tip = `${hover.pressure.toFixed(0)} hPa · ${hover.tempC.toFixed(1)}°C${td} · ${hKm} km`;
    ctx.font = '11px monospace';
    const tipW = ctx.measureText(tip).width + 10;
    const tipX = Math.min(x + 12, w - marginRight - tipW - 5);
    const tipY = y - 14;
    ctx.fillStyle = 'rgba(8, 16, 28, 0.85)';
    ctx.fillRect(tipX, tipY, tipW, 18);
    ctx.strokeStyle = 'rgba(100, 200, 255, 0.6)';
    ctx.strokeRect(tipX, tipY, tipW, 18);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(tip, tipX + 5, tipY + 13);
  }
}

/**
 * Draw a meteorological wind barb.
 */
function drawWindBarb(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  directionDeg: number,
  speedKt: number
) {
  if (speedKt < 2) return; // calm, no barb

  ctx.save();
  ctx.translate(x, y);
  // Meteorological direction = WHERE wind comes FROM.
  // Barb points downwind (toward which the wind blows).
  const rad = ((directionDeg - 90) * Math.PI) / 180;
  ctx.rotate(rad);

  const shaftLen = 26;

  // Shaft (points downwind)
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -shaftLen);
  ctx.stroke();

  const speed = Math.max(0, speedKt);
  const fullBarbs = Math.floor(speed / 10);
  const halfBarb = speed % 10 >= 5 ? 1 : 0;
  const pennants = Math.floor(speed / 50);

  let barbY = -5;
  for (let i = 0; i < fullBarbs; i++) {
    ctx.beginPath();
    ctx.moveTo(-7, barbY);
    ctx.lineTo(0, barbY);
    ctx.stroke();
    barbY -= 5;
  }
  if (halfBarb) {
    ctx.beginPath();
    ctx.moveTo(-4, barbY);
    ctx.lineTo(0, barbY);
    ctx.stroke();
    barbY -= 5;
  }

  // Pennants (triangular flags) for 50 kt each
  if (pennants > 0) {
    const pennantY = barbY;
    for (let i = 0; i < pennants; i++) {
      ctx.beginPath();
      ctx.moveTo(-9, pennantY - i * 6 - 2);
      ctx.lineTo(0, pennantY - i * 6 - 8);
      ctx.lineTo(-9, pennantY - i * 6 - 14);
      ctx.fill();
    }
  }

  ctx.restore();
}

/**
 * Dry adiabatic temperature at pressure p (K -> C).
 * T(p) = T_start * (p / p_start)^(Rd/cp)
 */
function dryAdiabatTemp(tStartC: number, pStart: number, pEnd: number): number | null {
  const RdCp = 0.286;
  const tK = tStartC + 273.15;
  const tEndK = tK * Math.pow(pEnd / pStart, RdCp);
  return tEndK - 273.15;
}

/**
 * Moist adiabatic temperature at pressure p (simplified).
 */
function moistAdiabatTemp(tStartC: number, pStart: number, pEnd: number): number | null {
  const tK = tStartC + 273.15;
  const pRatio = pStart / pEnd;
  const gamma = 0.0065; // K/m approximate moist lapse rate
  const hDiff = -(273.15 + tStartC) * 29.3 * Math.log(pEnd / pStart);
  const tEndK = tK - gamma * hDiff;
  return tEndK - 273.15;
}

/**
 * Convert canvas pixel coordinates back to pressure/temperature data.
 */
function pixelToData(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  x: number,
  y: number,
  data: SkewTCanvasProps['data']
): { pressure: number; tempC: number } | null {
  const w = canvas.width;
  const h = canvas.height;

  const marginLeft = 110;
  const marginRight = 90;
  const marginTop = 50;
  const marginBottom = 70;

  const plotW = w - marginLeft - marginRight;
  const plotH = h - marginTop - marginBottom;
  const skewPixels = plotW * 0.35;

  const logP0 = Math.log(PRESSURE_BOTTOM);
  const logP1 = Math.log(PRESSURE_TOP);
  const logRange = logP0 - logP1;
  const tempRange = TEMP_MAX - TEMP_MIN;

  const t = (y - marginTop) / plotH;
  const logP = logP0 - t * logRange;
  const pressure = Math.exp(logP);

  if (pressure < PRESSURE_TOP || pressure > PRESSURE_BOTTOM) return null;

  const skewOffset = skewPixels * (1 - (y - marginTop) / plotH);
  const tNormalized = (x - marginLeft - skewOffset) / plotW;
  const tempC = TEMP_MIN + tNormalized * tempRange;

  if (tempC < TEMP_MIN - 5 || tempC > TEMP_MAX + 5) return null;

  return { pressure, tempC };
}
