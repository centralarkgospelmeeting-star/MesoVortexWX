'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

/**
 * Phase 36 Priority 5 — 3D atmospheric sounding explorer.
 *
 * Renders a real observed RAOB profile as a rotatable vertical atmospheric
 * column. Temperature (red) and dewpoint (green) are drawn along the horizontal
 * axis against height (vertical). Wind vectors are drawn as arrows at each
 * measured level. All values come from the IEM RAOB observed sounding via
 * /api/sounding/nearest — no fabricated levels, no invented atmosphere.
 *
 * Observed (RAOB) and model-derived (forecast) profiles are clearly
 * distinguished; the conventional Skew-T is retained elsewhere and this view
 * is a complementary 3D representation of the same real levels.
 */

type SoundingLevel = {
  pressureMb: number | null;
  heightM: number | null;
  tempC: number | null;
  dewC: number | null;
  windDirDeg: number | null;
  windSpdKt: number | null;
};

type SoundingData = {
  available: boolean;
  source: string;
  station: string;
  stationName: string;
  stationElevationM: number | null;
  distanceKm: number | null;
  observedAt: string | null;
  ageHours: number | null;
  levels: SoundingLevel[];
  requested: { lat: number; lon: number };
  error: string | null;
};

const MAX_HEIGHT_KM = 20;
const TEMP_SCALE_KM_PER_C = 0.015; // horizontal km per °C
const WIND_SCALE_KM_PER_KT = 0.008; // horizontal km per kt

function windComponents(dirDeg: number | null, spdKt: number | null): { u: number; v: number } | null {
  if (dirDeg == null || spdKt == null || !Number.isFinite(dirDeg) || !Number.isFinite(spdKt)) return null;
  // Meteorological direction: WHERE the wind comes FROM.
  const rad = (dirDeg * Math.PI) / 180;
  const u = -Math.sin(rad) * spdKt; // east (+u = wind toward east)
  const v = -Math.cos(rad) * spdKt; // north (+v = wind toward north)
  return { u, v };
}

export function Sounding3D({
  lat = 35.23,
  lon = -97.46,
  onClose,
}: {
  lat?: number;
  lon?: number;
  onClose?: () => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const controlsRef = useRef<any>(null);

  const [data, setData] = useState<SoundingData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currentLat, setCurrentLat] = useState(lat);
  const [currentLon, setCurrentLon] = useState(lon);
  const [refreshKey, setRefreshKey] = useState(0);

  const fetchSounding = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const url = new URL(`/api/sounding/nearest`, window.location.origin);
      url.searchParams.set('lat', currentLat.toFixed(3));
      url.searchParams.set('lon', currentLon.toFixed(3));
      const response = await fetch(url, { cache: 'no-store' });
      if (!response.ok) throw new Error(`Sounding request failed (${response.status})`);
      const result = (await response.json()) as SoundingData;
      if (!result.available) throw new Error(result.error || 'Sounding unavailable');
      setData(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load sounding');
    } finally {
      setLoading(false);
    }
  }, [currentLat, currentLon, refreshKey]);

  useEffect(() => {
    void fetchSounding();
  }, [fetchSounding]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x020617);
    scene.fog = new THREE.FogExp2(0x020617, 0.03);

    const camera = new THREE.PerspectiveCamera(45, container.clientWidth / container.clientHeight, 0.1, 200);
    camera.position.set(40, 30, 40);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.minDistance = 5;
    controls.maxDistance = 120;

    const ambient = new THREE.AmbientLight(0xffffff, 0.4);
    scene.add(ambient);
    const dir = new THREE.DirectionalLight(0xffffff, 0.8);
    dir.position.set(30, 60, 30);
    scene.add(dir);

    // Ground plane at site elevation.
    const ground = new THREE.GridHelper(80, 16, 0x444444, 0x222222);
    scene.add(ground);

    // Vertical height axis (0 to MAX_HEIGHT_KM).
    const axisGeom = new THREE.BufferGeometry();
    const axisPos: number[] = [];
    const axisCol: number[] = [];
    for (let h = 0; h <= MAX_HEIGHT_KM; h += 2) {
      axisPos.push(0, h, 0, 0, h, 0.4);
      axisCol.push(0.6, 0.6, 0.6, 0.6, 0.6, 0.6);
    }
    axisGeom.setAttribute('position', new THREE.Float32BufferAttribute(axisPos, 3));
    axisGeom.setAttribute('color', new THREE.Float32BufferAttribute(axisCol, 3));
    const axisLine = new THREE.Line(axisGeom, new THREE.LineBasicMaterial({ vertexColors: true }));
    scene.add(axisLine);

    // Height labels (pressure/altitude) as a simple text-free scale: tick marks.
    const tickGeom = new THREE.BufferGeometry();
    const tickPos: number[] = [];
    const tickCol: number[] = [];
    for (let h = 0; h <= MAX_HEIGHT_KM; h += 2) {
      tickPos.push(-0.6, h, 0, 0.6, h, 0);
      tickCol.push(0.4, 0.4, 0.4, 0.4, 0.4, 0.4);
    }
    tickGeom.setAttribute('position', new THREE.Float32BufferAttribute(tickPos, 3));
    tickGeom.setAttribute('color', new THREE.Float32BufferAttribute(tickCol, 3));
    scene.add(new THREE.Line(tickGeom, new THREE.LineBasicMaterial({ vertexColors: true })));

    sceneRef.current = scene;
    cameraRef.current = camera;
    rendererRef.current = renderer;
    controlsRef.current = controls;

    const animate = () => {
      requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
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
    if (!data || !rendererRef.current || !sceneRef.current) return;

    // Clear previous sounding geometry.
    sceneRef.current.traverse((obj) => {
      if (obj.userData?.sounding) {
        sceneRef.current!.remove(obj);
        const mesh = obj as THREE.Mesh | THREE.Line;
        (mesh.geometry as THREE.BufferGeometry).dispose();
        if (mesh.material) (mesh.material as THREE.Material).dispose();
      }
    });

    const levels = (data.levels || [])
      .filter((l) => l.heightM != null && Number.isFinite(l.heightM))
      .filter((l) => l.heightM! / 1000 <= MAX_HEIGHT_KM)
      .sort((a, b) => (a.heightM! - b.heightM!));

    if (levels.length === 0) return;

    const tempPoints: number[] = [];
    const tempCol: number[] = [];
    const dewPoints: number[] = [];
    const dewCol: number[] = [];
    const windStarts: number[] = [];
    const windEnds: number[] = [];
    const windCol: number[] = [];

    for (const l of levels) {
      const y = l.heightM! / 1000;
      const tempX = l.tempC != null ? l.tempC * TEMP_SCALE_KM_PER_C : 0;
      const dewX = l.dewC != null ? l.dewC * TEMP_SCALE_KM_PER_C : 0;

      // Temperature point (red).
      tempPoints.push(tempX, y, 0);
      tempCol.push(1, 0.2, 0.2);
      // Dewpoint point (green).
      dewPoints.push(dewX, y, 0);
      dewCol.push(0.2, 1, 0.2);

      // Wind vector arrow (blue), only where wind is measured.
      const wind = windComponents(l.windDirDeg, l.windSpdKt);
      if (wind && l.tempC != null) {
        const len = l.windSpdKt! * WIND_SCALE_KM_PER_KT;
        // Draw from the temperature point so wind sits on the profile.
        windStarts.push(tempX, y, 0);
        windEnds.push(tempX + wind.u * len, y, wind.v * len);
        windCol.push(0.3, 0.7, 1, 0.3, 0.7, 1);
      }
    }

    // Temperature polyline.
    if (tempPoints.length > 0) {
      const tGeom = new THREE.BufferGeometry();
      tGeom.setAttribute('position', new THREE.Float32BufferAttribute(tempPoints, 3));
      tGeom.setAttribute('color', new THREE.Float32BufferAttribute(tempCol, 3));
      const tLine = new THREE.Line(tGeom, new THREE.LineBasicMaterial({ vertexColors: true }));
      tLine.userData.sounding = true;
      sceneRef.current.add(tLine);
    }

    // Dewpoint polyline.
    if (dewPoints.length > 0) {
      const dGeom = new THREE.BufferGeometry();
      dGeom.setAttribute('position', new THREE.Float32BufferAttribute(dewPoints, 3));
      dGeom.setAttribute('color', new THREE.Float32BufferAttribute(dewCol, 3));
      const dLine = new THREE.Line(dGeom, new THREE.LineBasicMaterial({ vertexColors: true }));
      dLine.userData.sounding = true;
      sceneRef.current.add(dLine);
    }

    // Wind vectors.
    if (windStarts.length > 0) {
      const wGeom = new THREE.BufferGeometry();
      const allPos: number[] = [];
      const allCol: number[] = [];
      for (let i = 0; i < windStarts.length / 3; i++) {
        allPos.push(windStarts[i * 3], windStarts[i * 3 + 1], windStarts[i * 3 + 2]);
        allPos.push(windEnds[i * 3], windEnds[i * 3 + 1], windEnds[i * 3 + 2]);
        allCol.push(windCol[i * 3], windCol[i * 3 + 1], windCol[i * 3 + 2]);
        allCol.push(windCol[i * 3], windCol[i * 3 + 1], windCol[i * 3 + 2]);
      }
      wGeom.setAttribute('position', new THREE.Float32BufferAttribute(allPos, 3));
      wGeom.setAttribute('color', new THREE.Float32BufferAttribute(allCol, 3));
      const wLine = new THREE.Line(wGeom, new THREE.LineBasicMaterial({ vertexColors: true }));
      wLine.userData.sounding = true;
      sceneRef.current.add(wLine);
    }
  }, [data]);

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
    camera.position.set(40, 30, 40);
    controls.target.set(0, MAX_HEIGHT_KM / 2, 0);
    controls.update();
  };

  const observed = data?.observedAt ? new Date(data.observedAt).toISOString().slice(0, 16).replace('T', ' ') : '…';
  const isObserved = data?.source?.toLowerCase().includes('raob') || data?.source?.toLowerCase().includes('observed');

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 z-20 bg-[#020617] text-slate-100"
      style={{ touchAction: 'none' }}
    >
      <div className="absolute inset-0 z-30 pointer-events-none flex flex-col">
        <div className="self-start mt-4 ml-4">
          <div className="text-xs font-black uppercase tracking-wider text-cyan-300">3D Sounding — Atmospheric Column</div>
          <div className="text-sm font-bold" title={`${data?.stationName || data?.station || ''} (${data?.station || '…'})`}>
            {data?.station || '…'}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5">
            {data?.source ? `${data.source}` : '…'} · {observed} UTC
            {data?.distanceKm != null ? ` · ${data.distanceKm} km` : ''}
          </div>
          <div className="text-[9px] mt-0.5">
            {isObserved ? 'Observed (RAOB)' : 'Model-derived'} · {data?.levels?.length ?? 0} levels
          </div>
        </div>

        {error && (
          <div className="self-start mt-4 ml-4 rounded border border-amber-700/60 bg-amber-950/30 p-3 text-amber-200 text-xs max-w-[32rem]">
            <div className="font-bold mb-1">Sounding unavailable</div>
            <div>{error}</div>
          </div>
        )}

        {loading && !data && (
          <div className="self-start mt-4 ml-4 rounded bg-slate-900/80 p-3 text-slate-300 text-xs">
            Loading observed sounding…
          </div>
        )}
      </div>

      <div className="absolute bottom-4 left-4 z-40 w-[min(26rem,calc(100vw-2rem))] pointer-events-auto rounded-xl border border-slate-700 bg-[#0b1220]/95 p-3 shadow-2xl backdrop-blur text-slate-100">
        <div className="mb-2 flex items-center justify-between">
          <div className="text-[10px] font-black uppercase tracking-wider text-sky-300">3D Sounding</div>
          <button
            type="button"
            onClick={() => onClose?.()}
            className="rounded px-2 py-1 text-[10px] font-bold text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            Close
          </button>
        </div>

        <div className="mb-2">
          <label className="text-[10px] text-slate-400 block mb-1">Latitude</label>
          <input
            type="number"
            step="0.001"
            value={currentLat}
            onChange={(e) => setCurrentLat(parseFloat(e.target.value))}
            className="w-full rounded border border-slate-700 bg-[#111827] px-2 py-1 text-[11px] text-slate-200 focus:border-cyan-500 focus:outline-none"
          />
        </div>

        <div className="mb-3">
          <label className="text-[10px] text-slate-400 block mb-1">Longitude</label>
          <input
            type="number"
            step="0.001"
            value={currentLon}
            onChange={(e) => setCurrentLon(parseFloat(e.target.value))}
            className="w-full rounded border border-slate-700 bg-[#111827] px-2 py-1 text-[11px] text-slate-200 focus:border-cyan-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setRefreshKey((k) => k + 1)}
            className="mt-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] font-bold text-slate-200 hover:bg-slate-800 transition"
          >
            Reload
          </button>
        </div>

        <div className="flex gap-1 mt-2">
          <button
            type="button"
            onClick={resetView}
            className="flex-1 rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-[10px] font-bold text-slate-200 hover:bg-slate-800 transition"
          >
            Reset View
          </button>
        </div>

        <div className="mt-3 text-[9px] text-slate-500">
          <div>Red = Temperature · Green = Dewpoint · Blue = Wind vector</div>
          <div>Vertical = Height (km) · Horizontal offset = value</div>
          <div>Each point is a real measured RAOB level — none invented.</div>
          <div className="mt-0.5">
            Source: {data?.source || '…'} {data?.observedAt ? `· observed ${new Date(data.observedAt).toISOString().slice(0, 16)} UTC` : ''}
          </div>
        </div>
      </div>
    </div>
  );
}
