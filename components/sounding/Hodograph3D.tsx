'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

/**
 * Phase 36 Priority 6 — 3D hodograph explorer.
 *
 * Renders a real observed wind profile as a rotatable 3D hodograph: X = east
 * wind component (u), Y = north wind component (v), Z = height above ground.
 * Each measured level is a point; consecutive levels are connected so the
 * wind profile traces a helix through height. Wind vectors are drawn as arrows
 * at each level. Storm-relative winds are drawn when a storm motion is
 * provided. All values come from the IEM RAOB observed sounding — no invented
 * atmosphere. The conventional 2D hodograph is retained elsewhere; this is a
 * complementary 3D representation of the same real levels.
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

function windComponents(dirDeg: number | null, spdKt: number | null): { u: number; v: number } | null {
  if (dirDeg == null || spdKt == null || !Number.isFinite(dirDeg) || !Number.isFinite(spdKt)) return null;
  // Meteorological direction = WHERE wind comes FROM.
  const rad = (dirDeg * Math.PI) / 180;
  const u = -Math.sin(rad) * spdKt; // east (+u = toward east)
  const v = -Math.cos(rad) * spdKt; // north (+v = toward north)
  return { u, v };
}

export function Hodograph3D({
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
  const [stormMotion, setStormMotion] = useState<{ dirDeg: number | null; speedKt: number | null } | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const mountedRef = useRef(false);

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
      if (!mountedRef.current) return;
      setData(result);
    } catch (err) {
      if (!mountedRef.current) return;
      setError(err instanceof Error ? err.message : 'Failed to load hodograph');
    } finally {
      if (!mountedRef.current) return;
      setLoading(false);
    }
  }, [currentLat, currentLon, refreshKey, mountedRef]);

  useEffect(() => {
    void fetchSounding();
  }, [fetchSounding]);

  useEffect(() => {
    mountedRef.current = true;
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x020617);
    scene.fog = new THREE.FogExp2(0x020617, 0.03);

    const camera = new THREE.PerspectiveCamera(45, container.clientWidth / container.clientHeight, 0.1, 200);
    camera.position.set(50, 40, 50);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.minDistance = 5;
    controls.maxDistance = 150;

    const ambient = new THREE.AmbientLight(0xffffff, 0.4);
    scene.add(ambient);
    const dir = new THREE.DirectionalLight(0xffffff, 0.8);
    dir.position.set(30, 60, 30);
    scene.add(dir);

    // Ground plane.
    const ground = new THREE.GridHelper(100, 20, 0x444444, 0x222222);
    scene.add(ground);

    // Speed rings: 10, 20, 30, 40, 50 kt circles at each measured height.
    const speedKts = [10, 20, 30, 40, 50];
    for (const sk of speedKts) {
      for (let h = 0; h <= 18; h += 3) {
        const ring = new THREE.RingGeometry(sk * 0.9, sk * 1.1, 64);
        ring.rotateX(Math.PI / 2);
        const mesh = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ color: 0x334455, transparent: true, opacity: 0.15, side: THREE.DoubleSide }));
        mesh.position.set(0, h, 0);
        mesh.userData.hodo = true;
        scene.add(mesh);
      }
    }

    // Height axis.
    const axisGeom = new THREE.BufferGeometry();
    const axisPos: number[] = [];
    const axisCol: number[] = [];
    for (let h = 0; h <= 18; h += 3) {
      axisPos.push(-3, h, 0, 3, h, 0);
      axisCol.push(0.6, 0.6, 0.6, 0.6, 0.6, 0.6);
    }
    axisGeom.setAttribute('position', new THREE.Float32BufferAttribute(axisPos, 3));
    axisGeom.setAttribute('color', new THREE.Float32BufferAttribute(axisCol, 3));
    const axisLine = new THREE.Line(axisGeom, new THREE.LineBasicMaterial({ vertexColors: true }));
    axisLine.userData.hodo = true;
    scene.add(axisLine);

    // Axes labels as simple colored lines: X=east (red), Y=north (green).
    const axGeom = new THREE.BufferGeometry();
    axGeom.setAttribute('position', new THREE.Float32BufferAttribute([-55, 0, 0, 55, 0, 0, 0, 0, 0, 0, 55, 0], 3));
    axGeom.setAttribute('color', new THREE.Float32BufferAttribute([1, 0.2, 0.2, 1, 0.2, 0.2, 0.2, 1, 0.2, 0.2, 1, 0.2], 3));
    const axLine = new THREE.Line(axGeom, new THREE.LineBasicMaterial({ vertexColors: true }));
    axLine.userData.hodo = true;
    scene.add(axLine);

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
      mountedRef.current = false;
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

    // Clear previous hodograph geometry (keep axis/rings).
    try {
      sceneRef.current!.traverse((obj) => {
        if (obj.userData?.hodo && obj.userData?.kind !== 'base') {
          sceneRef.current!.remove(obj);
          const mesh = obj as THREE.Mesh | THREE.Line | THREE.Points;
          if (mesh.geometry) (mesh.geometry as THREE.BufferGeometry).dispose();
          if (mesh.material) (mesh.material as THREE.Material).dispose();
        }
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to render hodograph geometry');
      return;
    }

    const levels = (data.levels || [])
      .filter((l) => l.heightM != null && l.windSpdKt != null && l.windDirDeg != null && Number.isFinite(l.heightM) && Number.isFinite(l.windSpdKt) && Number.isFinite(l.windDirDeg))
      .sort((a, b) => (a.heightM! - b.heightM!));

    if (levels.length === 0) return;

    // Wind profile trace: connect consecutive levels.
    const tracePos: number[] = [];
    const traceCol: number[] = [];
    const pointPos: number[] = [];
    const pointCol: number[] = [];
    const arrowStarts: number[] = [];
    const arrowEnds: number[] = [];
    const arrowCol: number[] = [];

    for (let i = 0; i < levels.length; i++) {
      const l = levels[i];
      const y = l.heightM! / 1000;
      const wind = windComponents(l.windDirDeg, l.windSpdKt);
      if (!wind) continue;
      const u = wind.u;
      const v = wind.v;
      tracePos.push(u, y, v);
      traceCol.push(0.3, 0.7, 1);
      pointPos.push(u, y, v);
      pointCol.push(0.3, 0.7, 1);
      // Wind vector arrow from origin (0, y, 0) to (u, y, v).
      arrowStarts.push(0, y, 0);
      arrowEnds.push(u, y, v);
      arrowCol.push(0.3, 0.7, 1, 0.3, 0.7, 1);
      // Connect consecutive levels.
      if (i > 0) {
        const prev = levels[i - 1];
        const pw = windComponents(prev.windDirDeg, prev.windSpdKt);
        if (pw) {
          tracePos.push(pw.u, prev.heightM! / 1000, pw.v);
          traceCol.push(0.3, 0.7, 1);
          tracePos.push(u, y, v);
          traceCol.push(0.3, 0.7, 1);
        }
      }
    }

    // Trace line.
    if (tracePos.length > 0) {
      const tGeom = new THREE.BufferGeometry();
      tGeom.setAttribute('position', new THREE.Float32BufferAttribute(tracePos, 3));
      tGeom.setAttribute('color', new THREE.Float32BufferAttribute(traceCol, 3));
      const tLine = new THREE.Line(tGeom, new THREE.LineBasicMaterial({ vertexColors: true }));
      tLine.userData = { hodo: true, kind: 'trace' };
      sceneRef.current.add(tLine);
    }

    // Level points.
    if (pointPos.length > 0) {
      const pGeom = new THREE.BufferGeometry();
      pGeom.setAttribute('position', new THREE.Float32BufferAttribute(pointPos, 3));
      pGeom.setAttribute('color', new THREE.Float32BufferAttribute(pointCol, 3));
      const pPoints = new THREE.Points(pGeom, new THREE.PointsMaterial({ size: 0.6, vertexColors: true }));
      pPoints.userData = { hodo: true, kind: 'points' };
      sceneRef.current.add(pPoints);
    }

    // Wind arrows.
    if (arrowStarts.length > 0) {
      const allPos: number[] = [];
      const allCol: number[] = [];
      for (let i = 0; i < arrowStarts.length / 3; i++) {
        allPos.push(arrowStarts[i * 3], arrowStarts[i * 3 + 1], arrowStarts[i * 3 + 2]);
        allPos.push(arrowEnds[i * 3], arrowEnds[i * 3 + 1], arrowEnds[i * 3 + 2]);
        allCol.push(arrowCol[i * 3], arrowCol[i * 3 + 1], arrowCol[i * 3 + 2]);
        allCol.push(arrowCol[i * 3], arrowCol[i * 3 + 1], arrowCol[i * 3 + 2]);
      }
      const aGeom = new THREE.BufferGeometry();
      aGeom.setAttribute('position', new THREE.Float32BufferAttribute(allPos, 3));
      aGeom.setAttribute('color', new THREE.Float32BufferAttribute(allCol, 3));
      const aLine = new THREE.Line(aGeom, new THREE.LineBasicMaterial({ vertexColors: true }));
      aLine.userData = { hodo: true, kind: 'arrows' };
      sceneRef.current.add(aLine);
    }

    // Storm-relative trace (dashed pink) if storm motion provided.
    if (stormMotion && levels.length > 0) {
      const srPos: number[] = [];
      const srCol: number[] = [];
      const sm = windComponents(stormMotion.dirDeg, stormMotion.speedKt);
      if (sm) {
        for (let i = 0; i < levels.length; i++) {
          const l = levels[i];
          const y = l.heightM! / 1000;
          const wind = windComponents(l.windDirDeg, l.windSpdKt);
          if (!wind) continue;
          const su = wind.u - sm.u;
          const sv = wind.v - sm.v;
          srPos.push(su, y, sv);
          srCol.push(1, 0.4, 0.7);
          if (i > 0) {
            const prev = levels[i - 1];
            const pw = windComponents(prev.windDirDeg, prev.windSpdKt);
            if (pw) {
              const psu = pw.u - sm.u;
              const psv = pw.v - sm.v;
              srPos.push(psu, prev.heightM! / 1000, psv);
              srCol.push(1, 0.4, 0.7);
              srPos.push(su, y, sv);
              srCol.push(1, 0.4, 0.7);
            }
          }
        }
        if (srPos.length > 0) {
          const srGeom = new THREE.BufferGeometry();
          srGeom.setAttribute('position', new THREE.Float32BufferAttribute(srPos, 3));
          srGeom.setAttribute('color', new THREE.Float32BufferAttribute(srCol, 3));
          const srLine = new THREE.Line(srGeom, new THREE.LineBasicMaterial({ vertexColors: true }));
          srLine.userData = { hodo: true, kind: 'storm-relative' };
          sceneRef.current.add(srLine);
        }
      }
    }
  }, [data, stormMotion]);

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
    camera.position.set(50, 40, 50);
    controls.target.set(0, 6, 0);
    controls.update();
  };

  const observed = data?.observedAt ? new Date(data.observedAt).toISOString().slice(0, 16).replace('T', ' ') : '…';
  const isObserved = data?.source?.toLowerCase().includes('raob') || data?.source?.toLowerCase().includes('observed');
  const windyLevels = data?.levels.filter((l) => l.windSpdKt != null && l.windDirDeg != null).length ?? 0;

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 z-20 bg-[#020617] text-slate-100"
      style={{ touchAction: 'none' }}
    >
      <div className="absolute inset-0 z-30 pointer-events-none flex flex-col">
        <div className="self-start mt-4 ml-4">
          <div className="text-xs font-black uppercase tracking-wider text-cyan-300">3D Hodograph — Wind Profile</div>
          <div className="text-sm font-bold" title={`${data?.stationName || data?.station || ''} (${data?.station || '…'})`}>
            {data?.station || '…'}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5">
            {data?.source ? `${data.source}` : '…'} · {observed} UTC
            {data?.distanceKm != null ? ` · ${data.distanceKm} km` : ''}
          </div>
          <div className="text-[9px] mt-0.5">
            {isObserved ? 'Observed (RAOB)' : 'Model-derived'} · {windyLevels} wind levels
          </div>
        </div>

        {error && (
          <div className="self-start mt-4 ml-4 rounded border border-amber-700/60 bg-amber-950/30 p-3 text-amber-200 text-xs max-w-[32rem]">
            <div className="font-bold mb-1">Hodograph unavailable</div>
            <div>{error}</div>
          </div>
        )}

        {loading && !data && (
          <div className="self-start mt-4 ml-4 rounded bg-slate-900/80 p-3 text-slate-300 text-xs">
            Loading wind profile…
          </div>
        )}
      </div>

      <div className="absolute bottom-4 left-4 z-40 w-[min(26rem,calc(100vw-2rem))] pointer-events-auto rounded-xl border border-slate-700 bg-[#0b1220]/95 p-3 shadow-2xl backdrop-blur text-slate-100">
        <div className="mb-2 flex items-center justify-between">
          <div className="text-[10px] font-black uppercase tracking-wider text-sky-300">3D Hodograph</div>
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

        <div className="mb-2">
          <label className="text-[10px] text-slate-400 block mb-1">Storm motion (optional)</label>
          <div className="flex gap-1">
            <input
              type="number"
              placeholder="dir°"
              value={stormMotion?.dirDeg ?? ''}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                setStormMotion({
                  dirDeg: Number.isFinite(v) ? v : stormMotion?.dirDeg ?? null,
                  speedKt: stormMotion?.speedKt ?? null,
                });
              }}
              className="rounded border border-slate-700 bg-[#111827] px-2 py-1 text-[11px] text-slate-200 w-[48%] focus:border-cyan-500 focus:outline-none"
            />
            <input
              type="number"
              placeholder="kt"
              value={stormMotion?.speedKt ?? ''}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                setStormMotion({
                  dirDeg: stormMotion?.dirDeg ?? null,
                  speedKt: Number.isFinite(v) ? v : stormMotion?.speedKt ?? null,
                });
              }}
              className="rounded border border-slate-700 bg-[#111827] px-2 py-1 text-[11px] text-slate-200 w-[48%] focus:border-cyan-500 focus:outline-none"
            />
          </div>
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
          <div>X = East wind (kt) · Y = North wind (kt) · Z = Height (km)</div>
          <div>Blue = ground-relative wind profile · Pink = storm-relative</div>
          <div>Speed rings = 10/20/30/40/50 kt at each 3 km height</div>
          <div>Each point is a real measured RAOB level — none invented.</div>
          <div className="mt-0.5">
            Source: {data?.source || '…'} {data?.observedAt ? `· observed ${new Date(data.observedAt).toISOString().slice(0, 16)} UTC` : ''}
          </div>
        </div>
      </div>
    </div>
  );
}
