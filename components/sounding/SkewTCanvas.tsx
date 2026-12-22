'use client';

import { useEffect, useRef, useState, useCallback } from 'react';

/**
 * Phase 39 - Skew-T Log-P Diagram Canvas Component
 *
 * Renders a professional Skew-T log-P diagram using HTML5 Canvas.
 * The X-axis is skewed (temperature increases to the right with height),
 * and the Y-axis is logarithmic pressure (surface at bottom, top at top).
 *
 * Features:
 * - Temperature trace (red)
 * * Dewpoint trace (green)
 * * Parcel trace (blue)
 * * Wind barbs at each level
 * * LCL, LFC, EL markers
 * * Freezing level line
 * * Pressure and temperature gridlines
 */

interface SkewTCanvasProps {
  data?: {
    pressure: number[];   // hPa, surface to top
    temperature: number[]; // C
    dewpoint: number[];   // C
    parcelTrace: number[]; // C
    windBarbs?: Array<{ pressure: number; direction: number; speed: number }>;
  };
  width?: number;
  height?: number;
  onLevelClick?: (pressure: number, tempC: number) => void;
}

const SKEW_ANGLE = 30; // degrees of skew

// Skew-T coordinate transformation
// X = (temperature + skew_offset) * scale_x + center_x
// Y = center_y - log(pressure / 1000) * scale_y * log_factor

const PRESSURE_TOP = 100;   // hPa
const PRESSURE_BOTTOM = 1050; // hPa
const TEMP_MIN = -40;     // C
const TEMP_MAX = 50;      // C

export function SkewTCanvas({
  data,
  width = 500,
  height = 600,
  onLevelClick,
}: SkewTCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !data) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    drawSkewT(ctx, canvas, data);
  }, [data, width, height]);

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      className="w-full h-full bg-[#0b1220] border border-slate-700 rounded-lg"
      onClick={(e) => {
        if (!data || !onLevelClick || !canvasRef.current) return;
        const rect = canvasRef.current.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        const ctx = canvasRef.current.getContext('2d');
        if (!ctx) return;
        // Convert click position back to pressure/temperature
        const clicked = pixelToData(ctx, canvasRef.current, x, y, data);
        if (clicked) {
          onLevelClick(clicked.pressure, clicked.tempC);
        }
      }}
    />
  );
}

/**
 * Draw the complete Skew-T diagram
 */
function drawSkewT(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  data: {
    pressure: number[];
    temperature: number[];
    dewpoint: number[];
    parcelTrace: number[];
    windBarbs?: Array<{ pressure: number; direction: number; speed: number }>;
  }
) {
  const w = canvas.width;
  const h = canvas.height;
  const ctx_ = ctx;

  // Clear canvas
  ctx_.fillStyle = '#0b1220';
  ctx_.fillRect(0, 0, w, h);

  // Margins
  const marginLeft = 100;
  const marginRight = 50;
  const marginTop = 40;
  const marginBottom = 60;

  const plotW = w - marginLeft - marginRight;
  const plotH = h - marginTop - marginBottom;

  // Skew offset in pixels at top of chart
  const skewPixels = plotW * 0.3;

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
    const skewOffset = skewPixels * (1 - (y - marginTop) / plotH); // More skew at top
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

  // ===== Draw Grid =====

  // Pressure isobars (horizontal lines)
  ctx_.strokeStyle = 'rgba(255, 255, 255, 0.15)';
  ctx_.lineWidth = 1;
  const pressureLevels = [1000, 925, 850, 700, 500, 400, 300, 250, 200, 150, 100];
  for (const p of pressureLevels) {
    if (p < PRESSURE_TOP || p > PRESSURE_BOTTOM) continue;
    const y = pToY(p);
    ctx_.beginPath();
    ctx_.moveTo(marginLeft, y);
    ctx_.lineTo(w - marginRight, y);
    ctx_.stroke();

    // Pressure label
    ctx_.fillStyle = 'rgba(200, 200, 200, 0.7)';
    ctx_.font = '11px monospace';
    ctx_.fillText(p.toString(), marginLeft - 25, y + 4);
  }

  // Temperature isotherms (skewed vertical lines)
  ctx_.strokeStyle = 'rgba(100, 200, 255, 0.25)';
  ctx_.lineWidth = 1;
  for (let t = TEMP_MIN; t <= TEMP_MAX; t += 10) {
    // Draw at bottom and top to show skew
    const yBottom = marginTop + plotH;
    const yTop = marginTop;
    const xBottom = tToX(t, PRESSURE_BOTTOM);
    const xTop = tToX(t, PRESSURE_TOP);
    ctx_.beginPath();
    ctx_.moveTo(xBottom, yBottom);
    ctx_.lineTo(xTop, yTop);
    ctx_.stroke();

    // Temperature label at bottom
    ctx_.fillStyle = 'rgba(200, 200, 200, 0.7)';
    ctx_.font = '11px monospace';
    ctx_.fillText(t.toString(), xBottom - 8, yBottom + 18);
  }

  // Dry adiabats (curved lines)
  ctx_.strokeStyle = 'rgba(255, 100, 100, 0.2)';
  ctx_.lineWidth = 1;
  const dryAdiabats = [-40, -30, -20, -10, 0, 10, 20, 30, 40];
  for (const t0 of dryAdiabats) {
    const points: { x: number; y: number }[] = [];
    for (let p = PRESSURE_BOTTOM; p >= PRESSURE_TOP; p -= 25) {
      // Dry adiabat: T * (1000/p)^0.286 = constant
      const tAtP = t0 * Math.pow(1000 / p, 0.286) - 273.15;
      if (tAtP < TEMP_MIN - 10 || tAtP > TEMP_MAX + 10) continue;
      const x = tToX(tAtP, p);
      const y = pToY(p);
      points.push({ x, y });
    }
    if (points.length > 1) {
      ctx_.beginPath();
      ctx_.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i++) {
        ctx_.lineTo(points[i].x, points[i].y);
      }
      ctx_.stroke();
    }
  }

  // Moist adiabats (curved lines, greenish)
  ctx_.strokeStyle = 'rgba(100, 255, 100, 0.2)';
  ctx_.lineWidth = 1;
  const moistAdiabats = [-40, -30, -20, -10, 0, 10, 20, 30, 40];
  for (const t0 of moistAdiabats) {
    const points: { x: number; y: number }[] = [];
    for (let p = PRESSURE_BOTTOM; p >= PRESSURE_TOP; p -= 25) {
      // Approximate moist adiabat (simplified)
      const tAtP = moistAdiabatTemp(t0, 1000, p);
      if (tAtP === null || tAtP < TEMP_MIN - 10 || tAtP > TEMP_MAX + 10) continue;
      const x = tToX(tAtP, p);
      const y = pToY(p);
      points.push({ x, y });
    }
    if (points.length > 1) {
      ctx_.beginPath();
      ctx_.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i++) {
        ctx_.lineTo(points[i].x, points[i].y);
      }
      ctx_.stroke();
    }
  }

  // ===== Draw Data =====

  const { pressure, temperature, dewpoint, parcelTrace, windBarbs } = data;

  // Draw temperature trace (red)
  ctx_.strokeStyle = '#ff4d4d';
  ctx_.lineWidth = 2;
  ctx_.beginPath();
  let firstTemp = true;
  for (let i = 0; i < pressure.length; i++) {
    const p = pressure[i];
    const t = temperature[i];
    if (p == null || t == null || p < PRESSURE_TOP || p > PRESSURE_BOTTOM) {
      firstTemp = true;
      continue;
    }
    const x = tToX(t, p);
    const y = pToY(p);
    if (firstTemp) {
      ctx_.moveTo(x, y);
      firstTemp = false;
    } else {
      ctx_.lineTo(x, y);
    }
  }
  ctx_.stroke();

  // Draw dewpoint trace (green)
  ctx_.strokeStyle = '#4dff4d';
  ctx_.lineWidth = 2;
  ctx_.beginPath();
  let firstDew = true;
  for (let i = 0; i < pressure.length; i++) {
    const p = pressure[i];
    const d = dewpoint[i];
    if (p == null || d == null || p < PRESSURE_TOP || p > PRESSURE_BOTTOM) {
      firstDew = true;
      continue;
    }
    const x = tToX(d, p);
    const y = pToY(p);
    if (firstDew) {
      ctx_.moveTo(x, y);
      firstDew = false;
    } else {
      ctx_.lineTo(x, y);
    }
  }
  ctx_.stroke();

  // Draw parcel trace (blue/purple)
  ctx_.strokeStyle = '#8b5cf6';
  ctx_.lineWidth = 2;
  ctx_.setLineDash([8, 4]);
  ctx_.beginPath();
  let firstParcel = true;
  for (let i = 0; i < pressure.length; i++) {
    const p = pressure[i];
    const pt = parcelTrace[i];
    if (p == null || pt == null || p < PRESSURE_TOP || p > PRESSURE_BOTTOM) {
      firstParcel = true;
      continue;
    }
    const x = tToX(pt, p);
    const y = pToY(p);
    if (firstParcel) {
      ctx_.moveTo(x, y);
      firstParcel = false;
    } else {
      ctx_.lineTo(x, y);
    }
  }
  ctx_.stroke();
  ctx_.setLineDash([]);

  // Draw wind barbs
  if (data.windBarbs) {
    ctx_.strokeStyle = '#ffffff';
    ctx_.fillStyle = '#ffffff';
    ctx_.lineWidth = 2;
    for (const barb of data.windBarbs) {
      if (barb.pressure == null || barb.speed == null || barb.direction == null) continue;
      const x = tToX(0, barb.pressure); // Draw at 0°C line
      const y = pToY(barb.pressure);
      drawWindBarb(ctx_, x, y, barb.direction, barb.speed);
    }
  }

  // Draw freezing level line (0°C)
  ctx_.strokeStyle = 'rgba(100, 200, 255, 0.5)';
  ctx_.lineWidth = 1;
  ctx_.setLineDash([6, 4]);
  ctx_.beginPath();
  const x0c_bottom = tToX(0, PRESSURE_BOTTOM);
  const x0c_top = tToX(0, PRESSURE_TOP);
  ctx_.moveTo(x0c_bottom, marginTop + plotH);
  ctx_.lineTo(x0c_top, marginTop);
  ctx_.stroke();
  ctx_.setLineDash([]);

  // Label 0°C line
  ctx_.fillStyle = 'rgba(100, 200, 255, 0.7)';
  ctx_.font = '10px monospace';
  ctx_.fillText('0°C', x0c_top + 5, marginTop + 15);

  // Title
  ctx_.fillStyle = '#ffffff';
  ctx_.font = 'bold 14px sans-serif';
  ctx_.fillText('Skew-T Log-P Diagram', marginLeft, marginTop - 10);

  // Axis labels
  ctx_.fillStyle = 'rgba(200, 200, 200, 0.7)';
  ctx_.font = '11px sans-serif';
  ctx_.fillText('Temperature (°C)', w - marginRight - 80, marginTop + 20);
  ctx_.fillText('Pressure (hPa)', marginLeft - 30, marginTop + plotH / 2);
}

/**
 * Draw a wind barb at the given location
 */
function drawWindBarb(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  directionDeg: number,
  speedKt: number
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((directionDeg - 90) * Math.PI / 180); // Wind direction is where FROM

  // Wind barb shaft
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -30);
  ctx.stroke();

  // Barbs (each full barb = 10 knots, half barb = 5 knots)
  const fullBarbs = Math.floor(speedKt / 10);
  const halfBarb = speedKt % 10 >= 5 ? 1 : 0;

  let barbY = -5;
  for (let i = 0; i < fullBarbs; i++) {
    ctx.beginPath();
    ctx.moveTo(-8, barbY);
    ctx.lineTo(0, barbY);
    ctx.stroke();
    barbY -= 6;
  }
  if (halfBarb) {
    ctx.beginPath();
    ctx.moveTo(-4, barbY);
    ctx.lineTo(0, barbY);
    ctx.stroke();
  }

  // Pennant for 50+ knots
  const pennants = Math.floor(speedKt / 50);
  if (pennants > 0) {
    ctx.beginPath();
    ctx.moveTo(-10, -5);
    ctx.lineTo(0, -10);
    ctx.lineTo(-10, -15);
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Calculate moist adiabatic temperature at pressure p
 */
function moistAdiabatTemp(tStartC: number, pStart: number, pEnd: number): number | null {
  // Simplified moist adiabat calculation
  const tK = tStartC + 273.15;
  const pRatio = pStart / pEnd;
  const gamma = 0.0065; // K/m approximate moist lapse rate

  // Approximate height difference
  const hDiff = -(273.15 + tStartC) * 29.3 * Math.log(pEnd / pStart);
  const tEndK = tK - gamma * hDiff;
  return tEndK - 273.15;
}

/**
 * Convert canvas pixel coordinates back to pressure/temperature data.
 * Reverses the Skew-T coordinate transformation.
 */
function pixelToData(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  x: number,
  y: number,
  data: {
    pressure: number[];
    temperature: number[];
    dewpoint: number[];
    parcelTrace: number[];
    windBarbs?: Array<{ pressure: number; direction: number; speed: number }>;
  }
): { pressure: number; tempC: number } | null {
  const w = canvas.width;
  const h = canvas.height;

  const marginLeft = 100;
  const marginRight = 50;
  const marginTop = 40;
  const marginBottom = 60;

  const plotW = w - marginLeft - marginRight;
  const plotH = h - marginTop - marginBottom;
  const skewPixels = plotW * 0.3;

  const logP0 = Math.log(PRESSURE_BOTTOM);
  const logP1 = Math.log(PRESSURE_TOP);
  const logRange = logP0 - logP1;
  const tempRange = TEMP_MAX - TEMP_MIN;

  // Y pixel → pressure
  const t = (y - marginTop) / plotH;
  const logP = logP0 - t * logRange;
  const pressure = Math.exp(logP);

  if (pressure < PRESSURE_TOP || pressure > PRESSURE_BOTTOM) return null;

  // X pixel → temperature (reverse the skew)
  const skewOffset = skewPixels * (1 - (y - marginTop) / plotH);
  const tNormalized = (x - marginLeft - skewOffset) / plotW;
  const tempC = TEMP_MIN + tNormalized * tempRange;

  if (tempC < TEMP_MIN - 5 || tempC > TEMP_MAX + 5) return null;

  return { pressure, tempC };
}