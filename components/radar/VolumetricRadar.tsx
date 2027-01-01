'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { AtmosphericAnalysisPanel } from '../sounding/AtmosphericAnalysisPanel';
import { RADAR_SITES } from '../../lib/radar-config';
import { beamHeightKm, altitudeMslFt, FT_PER_KM } from '../../lib/radar/level2-geometry';

/**
 * Phase 36 Priority 1 — GPU-accelerated volumetric radar renderer.
 *
 * Renders real Level II gates as a Three.js Points cloud with a custom shader
 * for per-gate opacity, color by value, and storm-core highlighting. All
 * geometry comes from /api/radar/volume-gates (real NEXRAD Level II).
 * No synthetic shapes, no fabricated volumes.
 */

type SweepData = {
  index: number;
  elevationDegrees: number;
  gateCount: number;
  coreGateCount: number;
  positions: number[]; // Flat [x, y, z, ...]
  values: number[]; // Flat [v, v, ...]
  corePositions: number[]; // Flat [x, y, z, ...] core gates
  coreValues: number[]; // Flat [v, v, ...] core gates
};

type VolumeData = {
  available: boolean;
  error?: string;
  site: string;
  siteName: string;
  radarLat: number;
  radarLon: number;
  radarElevationFt: number;
  scanTime: string;
  product: string;
  productLabel: string;
  unit: string;
  decimate: number;
  threshold: number | null;
  coreThreshold: number | null;
  sweeps: SweepData[];
  totalGates: number;
  totalCoreGates: number;
  source: string;
  geometry: {
    beamModel: string;
    earthRadiusKm: number;
    effectiveEarthRadiusKm: number;
    heightReference: string;
    note: string;
  };
};

type ProductDef = {
  id: string;
  label: string;
  unit: string;
  colorMap: string;
  min: number;
  max: number;
};

const PRODUCTS: ProductDef[] = [
  { id: 'ref', label: 'Reflectivity', unit: 'dBZ', colorMap: 'ref', min: -20, max: 75 },
  { id: 'vel', label: 'Radial Velocity', unit: 'm/s', colorMap: 'vel', min: -50, max: 50 },
  { id: 'sw', label: 'Spectrum Width', unit: 'm/s', colorMap: 'sw', min: 0, max: 10 },
  { id: 'cc', label: 'Correlation Coefficient', unit: 'unitless', colorMap: 'cc', min: 0.5, max: 1.0 },
  { id: 'zdr', label: 'Differential Reflectivity', unit: 'dB', colorMap: 'zdr', min: -2, max: 5 },
];

const PRODUCT_BY_ID: Record<string, ProductDef> = {};
for (const p of PRODUCTS) PRODUCT_BY_ID[p.id] = p;

const DEFAULT_SITES = ['KLZK', 'KTLX', 'KINX', 'KFWS', 'KHGX', 'KEWX', 'KMAF', 'KLBB', 'KAMA', 'KSGF', 'KPAH', 'KNQA'];

// Custom shader material: per-gate color + opacity, size attenuation, storm-core flag via alpha channel.
const pointVertexShader = `
  varying float vValue;
  varying vec3 vColor;
  varying float vCore;
  uniform float uOpacity;
  uniform vec3 uColorRange;
  void main() {
    vColor = color;
    vCore = 0.0;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = size * (300.0 / -mvPosition.z);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const pointFragmentShader = `
  varying vec3 vColor;
  varying float vCore;
  uniform float uOpacity;
  uniform float uThreshold;
  uniform float uCoreThreshold;
  void main() {
    float r = vColor.r, g = vColor.g, b = vColor.b;
    // Storm-core highlight: brighter rim when core flag is set.
    if (vCore > 0.5) {
      r = min(1.0, r + 0.3);
      g = min(1.0, g + 0.3);
      b = min(1.0, b + 0.3);
    }
    float alpha = uOpacity;
    // Fade near threshold so weak gates don't dominate.
    if (uThreshold > -1000.0) {
      alpha *= smoothstep(uThreshold, uThreshold + 5.0, length(vColor));
    }
    gl_FragColor = vec4(r, g, b, alpha);
  }
`;

function reflectivityColor(value: number): [number, number, number] {
  const stops: Array<{ value: number; r: number; g: number; b: number }> = [
    { value: -20, r: 0, g: 0, b: 0 },
    { value: -10, r: 102, g: 102, b: 255 },
    { value: 0, r: 64, g: 64, b: 255 },
    { value: 5, r: 0, g: 128, b: 255 },
    { value: 10, r: 0, g: 255, b: 255 },
    { value: 15, r: 0, g: 255, b: 0 },
    { value: 20, r: 0, g: 200, b: 0 },
    { value: 25, r: 0, g: 150, b: 0 },
    { value: 30, r: 0, g: 255, b: 255 },
    { value: 35, r: 0, g: 128, b: 255 },
    { value: 40, r: 255, g: 0, b: 0 },
    { value: 45, r: 255, g: 0, b: 255 },
    { value: 50, r: 255, g: 0, b: 255 },
    { value: 55, r: 255, g: 255, b: 0 },
    { value: 60, r: 255, g: 255, b: 0 },
    { value: 65, r: 255, g: 128, b: 0 },
    { value: 70, r: 255, g: 0, b: 0 },
    { value: 75, r: 255, g: 0, b: 0 },
  ];
  if (value <= stops[0].value) return [stops[0].r / 255, stops[0].g / 255, stops[0].b / 255];
  if (value >= stops[stops.length - 1].value) {
    return [stops[stops.length - 1].r / 255, stops[stops.length - 1].g / 255, stops[stops.length - 1].b / 255];
  }
  for (let i = 0; i < stops.length - 1; i++) {
    if (value >= stops[i].value && value <= stops[i + 1].value) {
      const t = (value - stops[i].value) / (stops[i + 1].value - stops[i].value);
      return [
        (stops[i].r + t * (stops[i + 1].r - stops[i].r)) / 255,
        (stops[i].g + t * (stops[i].g - stops[i].g)) / 255,
        (stops[i].b + t * (stops[i + 1].b - stops[i].b)) / 255,
      ];
    }
  }
  return [0.5, 0.5, 0.5];
}

function velocityColor(value: number): [number, number, number] {
  const t = Math.max(0, Math.min(1, (value + 50) / 100));
  return [t, 1 - t, 1 - t];
}

function ccColor(value: number): [number, number, number] {
  const t = Math.max(0, Math.min(1, (value - 0.5) / 0.5));
  return [1 - t, t, 0];
}

function swColor(value: number): [number, number, number] {
  const t = Math.max(0, Math.min(1, value / 10));
  return [t, 0, 1 - t];
}

function zdrColor(value: number): [number, number, number] {
  const t = Math.max(0, Math.min(1, (value + 2) / 7));
  return [t, 1 - t, 0.5];
}

function colorForProduct(productDef: ProductDef, value: number): [number, number, number] {
  switch (productDef.colorMap) {
    case 'ref': return reflectivityColor(value);
    case 'vel': return velocityColor(value);
    case 'cc': return ccColor(value);
    case 'sw': return swColor(value);
    case 'zdr': return zdrColor(value);
    default: return [0.5, 0.5, 0.5];
  }
}

export function VolumetricRadar({
  siteId = 'KLZK',
  onExit,
  onSlice,
}: {
  siteId?: string;
  onExit?: () => void;
  onSlice?: (siteId: string, product: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const controlsRef = useRef<any>(null);
  const pointsRef = useRef<THREE.Points | null>(null);
  const corePointsRef = useRef<THREE.Points | null>(null);
  const glContextLostRef = useRef(false);

  const [volume, setVolume] = useState<VolumeData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currentSiteId, setCurrentSiteId] = useState<string>(siteId);
  const [selectedSweepIndex, setSelectedSweepIndex] = useState<number | null>(null);
  const [product, setProduct] = useState<string>('ref');
  const [threshold, setThreshold] = useState<number | null>(null);
  const [coreThreshold, setCoreThreshold] = useState<number | null>(null);
  const [opacity, setOpacity] = useState(0.8);
  const [pointSize, setPointSize] = useState(2);
  const [refreshKey, setRefreshKey] = useState(0);
  const [stackedMode, setStackedMode] = useState(true);

  // Vertical profile link (3D radar → 2D vertical profile).
  const [vpOpen, setVpOpen] = useState(false);

  // 4D timeline state.
  const [timeHistory, setTimeHistory] = useState<Array<{ time: string; label: string }>>([]);
  const [currentTimeIndex, setCurrentTimeIndex] = useState<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [loop, setLoop] = useState(false);
  const frameTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [cameraHeading, setCameraHeading] = useState<number | null>(null);

  const productDef = PRODUCT_BY_ID[product];

  const fetchVolumeHistory = useCallback(async () => {
    try {
      const url = new URL(`/api/radar/volume-history`, window.location.origin);
      url.searchParams.set('site', currentSiteId);
      url.searchParams.set('limit', '24');
      const response = await fetch(url, { cache: 'no-store' });
      if (!response.ok) throw new Error(`History request failed (${response.status})`);
      const data = await response.json();
      if (!data.available) throw new Error(data.error || 'History unavailable');
      setTimeHistory(data.entries);
      if (data.entries.length > 0 && currentTimeIndex === null) {
        setCurrentTimeIndex(0);
      }
    } catch {
      // History is optional; silent failure keeps 3D working.
    }
  }, [currentSiteId]);

  const loadTimeIndex = useCallback(
    (index: number) => {
      if (index < 0 || index >= timeHistory.length) return;
      const entry = timeHistory[index];
      if (!entry) return;
      setCurrentTimeIndex(index);
      setIsPlaying(false);
      setRefreshKey((k) => k + 1);
    },
    [timeHistory],
  );

  const fetchVolume = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const sweepsParam = [0, 1, 2, 3, 4, 5, 6, 7].join(',');
      const url = new URL(`/api/radar/volume-gates`, window.location.origin);
      url.searchParams.set('site', currentSiteId);
      url.searchParams.set('product', product);
      url.searchParams.set('sweeps', sweepsParam);
      url.searchParams.set('decimate', '8');
      if (currentTimeIndex !== null && timeHistory[currentTimeIndex]) {
        url.searchParams.set('time', timeHistory[currentTimeIndex].time);
      }
      if (threshold != null) url.searchParams.set('threshold', String(threshold));
      if (coreThreshold != null) url.searchParams.set('coreThreshold', String(coreThreshold));

      const response = await fetch(url, { cache: 'no-store' });
      if (!response.ok) throw new Error(`Volume request failed (${response.status})`);
      const data = (await response.json()) as VolumeData;
      if (!data.available) throw new Error(data.error || 'Volume unavailable');
      setVolume(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load 3D volume');
    } finally {
      setLoading(false);
    }
  }, [currentSiteId, product, threshold, coreThreshold, refreshKey, currentTimeIndex, timeHistory]);

  // Fetch history + current volume when the site changes.
  useEffect(() => {
    void fetchVolumeHistory();
    void fetchVolume();
  }, [fetchVolumeHistory, fetchVolume]);

  // 4D playback: advance to the next volume on a timer.
  useEffect(() => {
    if (!isPlaying || timeHistory.length === 0 || currentTimeIndex === null) return;
    const delayMs = Math.max(500, Math.round(2000 / playbackSpeed));
    frameTimer.current = setTimeout(() => {
      const next = currentTimeIndex + 1;
      if (next >= timeHistory.length) {
        if (loop) setCurrentTimeIndex(0);
        else setIsPlaying(false);
      } else {
        setCurrentTimeIndex(next);
      }
    }, delayMs);
    return () => {
      if (frameTimer.current) clearTimeout(frameTimer.current);
    };
  }, [isPlaying, playbackSpeed, loop, currentTimeIndex, timeHistory]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x020617);
    scene.fog = new THREE.FogExp2(0x020617, 0.001);

    const camera = new THREE.PerspectiveCamera(45, container.clientWidth / container.clientHeight, 0.1, 500);
    camera.position.set(0, 60, 120);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.appendChild(renderer.domElement);

    // Phase 36 P9: WebGL context recovery. On context loss (GPU reset, driver
    // restart, tab suspend) pause rendering to avoid errors; on restore resume.
    const onContextLost = (event: Event) => {
      event.preventDefault();
      glContextLostRef.current = true;
    };
    const onContextRestored = () => {
      glContextLostRef.current = false;
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.minDistance = 5;
    controls.maxDistance = 400;
    controls.minPolarAngle = 0.05;
    controls.maxPolarAngle = Math.PI - 0.05;

    const ambient = new THREE.AmbientLight(0xffffff, 0.3);
    scene.add(ambient);
    const dir = new THREE.DirectionalLight(0xffffff, 0.8);
    dir.position.set(50, 100, 50);
    scene.add(dir);

    const grid = new THREE.GridHelper(200, 40, 0x444444, 0x222222);
    grid.position.y = 0;
    scene.add(grid);

    const axes = new THREE.AxesHelper(30);
    scene.add(axes);

    // Radar-site marker: visible point at the radar location (origin).
    const siteMarkerGeo = new THREE.SphereGeometry(1.5, 16, 16);
    const siteMarkerMat = new THREE.MeshBasicMaterial({ color: 0xff3333 });
    const siteMarker = new THREE.Mesh(siteMarkerGeo, siteMarkerMat);
    siteMarker.position.set(0, 0, 0);
    scene.add(siteMarker);

    // Range rings: concentric circles at 50/100/150/200 km.
    const rangeRingMat = new THREE.LineBasicMaterial({ color: 0x334455, transparent: true, opacity: 0.35 });
    for (const r of [50, 100, 150, 200]) {
      const ring = new THREE.RingGeometry(r - 0.5, r + 0.5, 64);
      ring.rotateX(-Math.PI / 2);
      const ringMesh = new THREE.Line(ring, rangeRingMat);
      scene.add(ringMesh);
    }

    // Height axis labels: vertical text markers at 5/10/15/20 km.
    // CanvasTexture labels are expensive; use simple dashed vertical reference lines instead.
    const heightLineMat = new THREE.LineDashedMaterial({ color: 0x556677, transparent: true, opacity: 0.4, dashSize: 2, gapSize: 2 });
    for (const h of [5, 10, 15, 20]) {
      const hLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, h, 0), new THREE.Vector3(0, h + 1, 0)]), heightLineMat);
      scene.add(hLine);
    }

    // Elevation sweep markers for stacked view: show elevation angle and height at radar range rings.
    if (stackedMode && volume && volume.sweeps) {
      const sweepMat = new THREE.LineBasicMaterial({ color: 0x6688aa, transparent: true, opacity: 0.5 });
      for (const sweep of volume.sweeps) {
        if (!sweep) continue;
        const elev = sweep.elevationDegrees;
        const beamH = beamHeightKm(230, elev);
        // Draw arc at max range for this elevation
        const arcGeom = new THREE.RingGeometry(229.5, 230.5, 64);
        arcGeom.rotateX(-Math.PI / 2);
        arcGeom.translate(0, beamH, 0);
        const arc = new THREE.Line(arcGeom, sweepMat);
        scene.add(arc);
      }
    }

    sceneRef.current = scene;
    cameraRef.current = camera;
    rendererRef.current = renderer;
    controlsRef.current = controls;

    const animate = () => {
      if (glContextLostRef.current) {
        requestAnimationFrame(animate);
        return;
      }
      requestAnimationFrame(animate);
      controls.update();
      // Camera orientation indicator: compute horizontal heading from camera to target.
      const cam = cameraRef.current;
      const ctrl = controlsRef.current as any;
      if (cam && ctrl) {
        const dx = ctrl.target.x - cam.position.x;
        const dz = ctrl.target.z - cam.position.z;
        const heading = (Math.atan2(dx, dz) * 180 / Math.PI + 360) % 360;
        setCameraHeading(Math.round(heading));
      }
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      controls.dispose();
      renderer.dispose();
      container.removeChild(renderer.domElement);
      sceneRef.current = null;
      cameraRef.current = null;
      rendererRef.current = null;
      controlsRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!volume || !rendererRef.current || !sceneRef.current) return;

    if (pointsRef.current) {
      sceneRef.current.remove(pointsRef.current);
      pointsRef.current.geometry.dispose();
      (pointsRef.current.material as THREE.Material).dispose();
      pointsRef.current = null;
    }
    if (corePointsRef.current) {
      sceneRef.current.remove(corePointsRef.current);
      corePointsRef.current.geometry.dispose();
      (corePointsRef.current.material as THREE.Material).dispose();
      corePointsRef.current = null;
    }

    const sweepsToRender = stackedMode ? volume.sweeps : [volume.sweeps.find((s) => s.index === (selectedSweepIndex != null ? selectedSweepIndex : volume.sweeps[0]?.index ?? 0))].filter(Boolean);
    if (sweepsToRender.length === 0) {
      setSelectedSweepIndex(null);
      return;
    }

    const productDefLocal = PRODUCT_BY_ID[product];

    // Main gate cloud - render all sweeps in stacked mode.
    const geometry = new THREE.BufferGeometry();
    const allPositions: number[] = [];
    const allColors: number[] = [];
    const allAlphas: number[] = [];

    for (const sweep of sweepsToRender) {
      if (!sweep) continue;
      for (let i = 0; i < sweep.values.length; i++) {
        const [r, g, b] = colorForProduct(productDefLocal, sweep.values[i]);
        allColors.push(r, g, b);
      }
    }

    // Combine positions from all sweeps
    const allPositionsFlat = sweepsToRender.flatMap((s: typeof sweepsToRender[0]) => s?.positions ?? []);
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(allPositionsFlat, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(allColors, 3));

    const material = new THREE.PointsMaterial({
      size: pointSize,
      vertexColors: true,
      transparent: true,
      opacity,
      sizeAttenuation: true,
    });

    const points = new THREE.Points(geometry, material);
    sceneRef.current.add(points);
    pointsRef.current = points;

    // Storm-core overlay (brighter, slightly larger) - combine all sweeps' core gates.
    const allCorePositions = sweepsToRender.flatMap((s: typeof sweepsToRender[0]) => s?.corePositions ?? []);
    const allCoreValues = sweepsToRender.flatMap((s: typeof sweepsToRender[0]) => s?.coreValues ?? []);
    if (allCorePositions.length > 0) {
      const coreGeometry = new THREE.BufferGeometry();
      coreGeometry.setAttribute('position', new THREE.Float32BufferAttribute(allCorePositions, 3));
      const coreColors = new Float32Array(allCoreValues.length * 3);
      for (let i = 0; i < allCoreValues.length; i++) {
        const [r, g, b] = colorForProduct(productDefLocal, allCoreValues[i]);
        coreColors[i * 3] = r;
        coreColors[i * 3 + 1] = g;
        coreColors[i * 3 + 2] = b;
      }
      coreGeometry.setAttribute('color', new THREE.Float32BufferAttribute(coreColors, 3));
      const coreMaterial = new THREE.PointsMaterial({
        size: pointSize * 1.4,
        vertexColors: true,
        transparent: true,
        opacity: Math.min(1, opacity + 0.15),
        sizeAttenuation: true,
      });
      const corePoints = new THREE.Points(coreGeometry, coreMaterial);
      sceneRef.current.add(corePoints);
      corePointsRef.current = corePoints;
    }

    // Keep selectedSweepIndex for UI but it doesn't control rendering in stacked mode
    if (!stackedMode) {
      const activeSweepIndex = selectedSweepIndex != null ? selectedSweepIndex : volume.sweeps[0]?.index ?? 0;
      setSelectedSweepIndex(activeSweepIndex);
    }
  }, [volume, product, opacity, pointSize, selectedSweepIndex, coreThreshold, stackedMode]);

  useEffect(() => {
    if (!rendererRef.current || !cameraRef.current) return;
    const onResize = () => {
      const container = containerRef.current;
      if (!container) return;
      cameraRef.current!.aspect = container.clientWidth / container.clientHeight;
      cameraRef.current!.updateProjectionMatrix();
      rendererRef.current!.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const resetView = () => {
    const camera = cameraRef.current;
    const controls = controlsRef.current as any;
    if (!camera || !controls) return;
    camera.position.set(0, 60, 120);
    controls.target.set(0, 0, 0);
    controls.update();
  };

  // Center the camera on storm-core gates (highest-reflectivity core).
  const centerOnStorm = () => {
    const camera = cameraRef.current;
    const controls = controlsRef.current as any;
    if (!camera || !controls) return;
    const sweep = volume?.sweeps.find((s) => s.index === (selectedSweepIndex ?? sweepOptions[0]?.index ?? 0));
    const core = sweep?.corePositions;
    if (!core || core.length === 0) {
      // Fall back to the sweep's position centroid.
      const pos = sweep?.positions;
      if (!pos || pos.length === 0) return;
      let cx = 0, cy = 0, cz = 0, n = 0;
      for (let i = 0; i < pos.length; i += 3) { cx += pos[i]; cy += pos[i + 1]; cz += pos[i + 2]; n++; }
      if (n === 0) return;
      cx /= n; cy /= n; cz /= n;
      camera.position.set(cx, cy + 40, cz + 80);
      controls.target.set(cx, cy, cz);
      controls.update();
      return;
    }
    let cx = 0, cy = 0, cz = 0, n = 0;
    for (let i = 0; i < core.length; i += 3) { cx += core[i]; cy += core[i + 1]; cz += core[i + 2]; n++; }
    if (n === 0) return;
    cx /= n; cy /= n; cz /= n;
    camera.position.set(cx, cy + 50, cz + 100);
    controls.target.set(cx, cy, cz);
    controls.update();
  };

  const allSweeps = volume?.sweeps ?? [];
  const sweepOptions = allSweeps.map((s) => ({
    index: s.index,
    elevation: s.elevationDegrees,
    gateCount: s.gateCount,
    coreGateCount: s.coreGateCount,
  }));
  const defaultIndex = sweepOptions[0]?.index ?? null;
  const activeSweepIndexResolved = selectedSweepIndex ?? defaultIndex;
  const activeSweep = sweepOptions.find((s) => s.index === activeSweepIndexResolved);

  // Phase 36 P8: advanced radar geometry for the active sweep.
  const site = RADAR_SITES.find((s) => s.id === currentSiteId || s.radarId === currentSiteId);
  const activeSweepData = volume?.sweeps.find((s) => s.index === activeSweepIndexResolved);
  const geometryInfo = useMemo(() => {
    if (!activeSweepData) return null;
    const positions = activeSweepData.positions;
    let maxHRangeKm = 0;
    let maxHeightKm = 0;
    for (let i = 0; i < positions.length; i += 3) {
      const x = positions[i];
      const y = positions[i + 1];
      const z = positions[i + 2];
      const hRange = Math.sqrt(x * x + z * z);
      if (hRange > maxHRangeKm) maxHRangeKm = hRange;
      if (y > maxHeightKm) maxHeightKm = y;
    }
    const elev = activeSweepData.elevationDegrees;
    const siteElevFt = site?.elevation ?? 0;
    const beamHeightFt = maxHRangeKm > 0 ? beamHeightKm(maxHRangeKm, elev) * FT_PER_KM : 0;
    const altitudeMslFtVal = siteElevFt + beamHeightFt;
    return {
      siteName: site?.name ?? currentSiteId,
      siteElevFt,
      elevationDeg: elev,
      maxHRangeKm,
      maxHeightKm,
      beamHeightFt,
      altitudeMslFt: altitudeMslFtVal,
    };
  }, [activeSweepData, currentSiteId, volume]);

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 z-20 bg-[#020617] text-slate-100"
      style={{ touchAction: 'none' }}
    >
      <div className="absolute inset-0 z-30 pointer-events-none flex flex-col">
        <div className="self-start mt-4 ml-4">
          <div className="text-xs font-black uppercase tracking-wider text-cyan-300">3D Radar — Volume</div>
          <div className="text-sm font-bold" title={volume?.siteName || currentSiteId}>
            {volume?.site || currentSiteId}
          </div>
          {volume && (
            <div className="text-[10px] text-slate-400 mt-0.5">
              {volume.productLabel} · {volume.scanTime ? new Date(volume.scanTime).toISOString().slice(0, 16).replace('T', ' ') : '…'} UTC
            </div>
          )}
          {timeHistory.length > 0 && (
            <div className="text-[10px] text-slate-500 mt-0.5">
              4D timeline: {currentTimeIndex != null ? currentTimeIndex + 1 : 0}/{timeHistory.length}
            </div>
          )}
          {cameraHeading != null && (
            <div className="text-[10px] text-slate-500 mt-0.5">
              Camera heading: {cameraHeading}°
            </div>
          )}
        </div>

        {error && (
          <div className="self-start mt-4 ml-4 rounded border border-amber-700/60 bg-amber-950/30 p-3 text-amber-200 text-xs max-w-[30rem]">
            <div className="font-bold mb-1">3D volume unavailable</div>
            <div>{error}</div>
          </div>
        )}

        {loading && !volume && (
          <div className="self-start mt-4 ml-4 rounded bg-slate-900/80 p-3 text-slate-300 text-xs">
            Loading Level II volume…
          </div>
        )}
      </div>

      <div className="absolute bottom-4 left-4 z-40 w-[min(26rem,calc(100vw-2rem))] pointer-events-auto rounded-xl border border-slate-700 bg-[#0b1220]/95 p-3 shadow-2xl backdrop-blur text-slate-100">
        <div className="mb-2 flex items-center justify-between">
          <div className="text-[10px] font-black uppercase tracking-wider text-sky-300">3D Controls</div>
          <button
            type="button"
            onClick={() => onExit?.()}
            className="rounded px-2 py-1 text-[10px] font-bold text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            Exit 3D
          </button>
          {onSlice && (
            <button
              type="button"
              onClick={() => onSlice(currentSiteId, product)}
              className="rounded px-2 py-1 text-[10px] font-bold text-cyan-300 hover:text-white hover:bg-slate-800 transition"
            >
              Slice
            </button>
          )}
        </div>

        <div className="mb-2">
          <label className="text-[10px] text-slate-400 block mb-1">Site</label>
          <select
            value={currentSiteId}
            onChange={(e) => {
              setCurrentSiteId(e.target.value);
              setSelectedSweepIndex(null);
              setVolume(null);
              setTimeHistory([]);
              setCurrentTimeIndex(null);
              setIsPlaying(false);
            }}
            className="w-full rounded border border-slate-700 bg-[#111827] px-2 py-1 text-[11px] text-slate-200 focus:border-cyan-500 focus:outline-none"
          >
            {DEFAULT_SITES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>

        <div className="mb-2">
          <label className="text-[10px] text-slate-400 block mb-1">Product</label>
          <div className="flex flex-wrap gap-1">
            {PRODUCTS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setProduct(p.id);
                  setSelectedSweepIndex(null);
                  setVolume(null);
                }}
                className={`rounded border px-2 py-0.5 text-[10px] font-bold transition ${
                  product === p.id
                    ? 'border-cyan-500 bg-cyan-900/30 text-cyan-200'
                    : 'border-slate-700 bg-slate-900/60 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {p.id.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        <div className="mb-2">
          <div className="flex items-center justify-between mb-1">
            <label className="text-[10px] text-slate-400">Sweep (height)</label>
            <label className="flex items-center gap-1 text-[10px] text-slate-300">
              <input
                type="checkbox"
                checked={stackedMode}
                onChange={(e) => setStackedMode(e.target.checked)}
                className="w-4 h-4 accent-cyan-400 rounded border-slate-600"
              />
              <span className="text-[10px]">Stacked Elevation View</span>
            </label>
          </div>
          {!stackedMode && (
            <div className="flex gap-1">
              {sweepOptions.map((s) => (
                <button
                  key={s.index}
                  type="button"
                  onClick={() => setSelectedSweepIndex(s.index)}
                  className={`rounded border px-2 py-0.5 text-[10px] font-bold transition ${
                    activeSweepIndexResolved === s.index
                      ? 'border-cyan-500 bg-cyan-900/30 text-cyan-200'
                      : 'border-slate-700 bg-slate-900/60 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {s.index} · {s.elevation.toFixed(1)}°
                </button>
              ))}
            </div>
          )}
          {activeSweep && (
            <div className="text-[10px] text-slate-500 mt-1">
              {activeSweep.gateCount.toLocaleString()} gates ·
              {activeSweep.coreGateCount > 0 ? `· ${activeSweep.coreGateCount.toLocaleString()} core` : ''} ·
              {activeSweep.elevation.toFixed(1)}° elevation
            </div>
          )}
          {stackedMode && (
            <div className="text-[10px] text-slate-500 mt-1">
              {sweepOptions.length} sweeps stacked · {volume?.sweeps.reduce((sum, s) => sum + s.gateCount, 0).toLocaleString()} total gates
            </div>
          )}
        </div>

        <div className="mb-3">
          <label className="text-[10px] text-slate-400 block mb-1">4D Time</label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                loadTimeIndex(currentTimeIndex != null ? Math.max(0, currentTimeIndex - 1) : 0);
              }}
              disabled={timeHistory.length === 0 || (currentTimeIndex ?? 0) <= 0}
              className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] font-bold transition disabled:opacity-50 disabled:cursor-not-allowed hover:bg-slate-800"
            >
              ◀ Prev
            </button>
            <button
              type="button"
              onClick={() => setIsPlaying((p) => !p)}
              disabled={timeHistory.length === 0}
              className={`rounded border px-2 py-1 text-[10px] font-bold transition disabled:opacity-50 ${
                isPlaying
                  ? 'border-cyan-500 bg-cyan-900/30 text-cyan-200 hover:bg-cyan-800'
                  : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              {isPlaying ? '⏸ Pause' : '▶ Play'}
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                loadTimeIndex(
                  currentTimeIndex != null
                    ? Math.min(timeHistory.length - 1, currentTimeIndex + 1)
                    : timeHistory.length - 1,
                );
              }}
              disabled={timeHistory.length === 0 || (currentTimeIndex ?? -1) >= timeHistory.length - 1}
              className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] font-bold transition disabled:opacity-50 disabled:cursor-not-allowed hover:bg-slate-800"
            >
              Next ▶
            </button>
          </div>
          <div className="flex items-center gap-1 mt-1">
            <label className="text-[9px] text-slate-500 shrink-0">Speed</label>
            <select
              value={playbackSpeed}
              onChange={(e) => setPlaybackSpeed(Number(e.target.value))}
              className="rounded border border-slate-700 bg-[#111827] px-1 py-0.5 text-[9px] text-slate-200 focus:border-cyan-500 focus:outline-none"
            >
              {[0.5, 1, 2, 4].map((s) => (
                <option key={s} value={s}>
                  {s}×
                </option>
              ))}
            </select>
            <label className="text-[9px] text-slate-500 shrink-0 ml-2">Loop</label>
            <button
              type="button"
              onClick={() => setLoop((l) => !l)}
              className={`rounded border px-1.5 py-0.5 text-[10px] font-bold transition ${
                loop
                  ? 'border-cyan-500 bg-cyan-900/30 text-cyan-200'
                  : 'border-slate-700 bg-slate-900/60 text-slate-300 hover:bg-slate-800'
              }`}
            >
              ↺
            </button>
          </div>
          {timeHistory.length > 0 && currentTimeIndex != null && (
            <div className="mt-1 flex items-center gap-1 text-[9px] text-slate-400">
              <span>{timeHistory[0].label}</span>
              <input
                type="range"
                min={0}
                max={timeHistory.length - 1}
                step={1}
                value={currentTimeIndex}
                onChange={(e) => loadTimeIndex(Number(e.target.value))}
                className="w-full accent-cyan-400 h-1"
              />
              <span>{timeHistory[timeHistory.length - 1].label}</span>
            </div>
          )}
        </div>

        <div className="mb-2">
          <label className="text-[10px] text-slate-400 block mb-1 flex justify-between">
            <span>Threshold ({productDef?.unit})</span>
            <span className="text-[10px] font-mono">{threshold?.toFixed(1) ?? '—'}</span>
          </label>
          <input
            type="range"
            min={productDef?.min ?? -20}
            max={productDef?.max ?? 75}
            step={1}
            value={threshold ?? productDef?.min ?? -20}
            onChange={(e) => setThreshold(Number(e.target.value))}
            className="w-full accent-cyan-400"
            disabled={!productDef}
          />
        </div>

        <div className="mb-2">
          <label className="text-[10px] text-slate-400 block mb-1 flex justify-between">
            <span>Core threshold</span>
            <span className="text-[10px] font-mono">{coreThreshold?.toFixed(1) ?? '—'}</span>
          </label>
          <input
            type="range"
            min={productDef?.min ?? -20}
            max={productDef?.max ?? 75}
            step={1}
            value={coreThreshold ?? productDef?.min ?? -20}
            onChange={(e) => setCoreThreshold(Number(e.target.value))}
            className="w-full accent-cyan-400"
            disabled={!productDef}
          />
          <div className="text-[9px] text-slate-500 mt-0.5">Gates at/above this value render as storm core.</div>
        </div>

        <div className="mb-2">
          <label className="text-[10px] text-slate-400 block mb-1 flex justify-between">
            <span>Opacity</span>
            <span className="text-[10px] font-mono">{Math.round(opacity * 100)}%</span>
          </label>
          <input
            type="range"
            min={0.1}
            max={1}
            step={0.05}
            value={opacity}
            onChange={(e) => setOpacity(parseFloat(e.target.value))}
            className="w-full accent-cyan-400"
          />
        </div>

        <div className="mb-3">
          <label className="text-[10px] text-slate-400 block mb-1 flex justify-between">
            <span>Point size</span>
            <span className="text-[10px] font-mono">{pointSize}</span>
          </label>
          <input
            type="range"
            min={0.5}
            max={8}
            step={0.5}
            value={pointSize}
            onChange={(e) => setPointSize(parseFloat(e.target.value))}
            className="w-full accent-cyan-400"
          />
        </div>

        <div className="flex gap-1 mt-2">
          <button
            type="button"
            onClick={resetView}
            className="flex-1 rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-[10px] font-bold text-slate-200 hover:bg-slate-800 transition"
          >
            Reset View
          </button>
          <button
            type="button"
            onClick={centerOnStorm}
            className="rounded border border-cyan-700 bg-cyan-900/20 px-2.5 py-1 text-[10px] font-bold text-cyan-300 hover:bg-cyan-800/40 transition"
            title="Center camera on storm core"
          >
            Storm Center
          </button>
          <button
            type="button"
            onClick={() => setRefreshKey((k) => k + 1)}
            className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-[10px] font-bold text-slate-200 hover:bg-slate-800 transition"
          >
            Reload
          </button>
          <button
            type="button"
            onClick={() => {
              const site = RADAR_SITES.find((s) => s.id === currentSiteId || s.radarId === currentSiteId);
              if (site) setVpOpen(true);
            }}
            className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-[10px] font-bold text-slate-200 hover:bg-slate-800 transition"
          >
            Vertical Profile
          </button>
        </div>

        <div className="mt-2 text-[9px] text-slate-500">
          {volume && (
            <>
              <div>Total gates: {volume.totalGates.toLocaleString()}</div>
              <div>Core gates: {volume.totalCoreGates.toLocaleString()}</div>
              <div>Decimate: 1/{volume.decimate} · Source: NOAA NEXRAD Level II</div>
              {geometryInfo && (
                <>
                  <div className="mt-0.5">Radar geometry (sweep {geometryInfo.elevationDeg.toFixed(1)}°):</div>
                  <div>Site {geometryInfo.siteName} · elevation {geometryInfo.siteElevFt.toFixed(0)} ft</div>
                  <div>Max range {geometryInfo.maxHRangeKm.toFixed(0)} km · max height {geometryInfo.maxHeightKm.toFixed(1)} km</div>
                  <div>Beam height above radar {geometryInfo.beamHeightFt.toFixed(0)} ft · altitude MSL {geometryInfo.altitudeMslFt.toFixed(0)} ft</div>
                </>
              )}
              <div className="mt-0.5">Height = geometric above radar (4/3 earth), not AGL</div>
              <div className="mt-0.5 text-[9px] text-amber-400">Terrain-corrected AGL not shown (no verified terrain data)</div>
            </>
          )}
        </div>
      </div>

      {vpOpen && (
        <AtmosphericAnalysisPanel
          open={vpOpen}
          lat={
            RADAR_SITES.find((s) => s.id === currentSiteId || s.radarId === currentSiteId)
              ?.lat ?? 35
          }
          lon={
            RADAR_SITES.find((s) => s.id === currentSiteId || s.radarId === currentSiteId)
              ?.lon ?? -95
          }
          onClose={() => setVpOpen(false)}
        />
      )}
    </div>
  );
}
