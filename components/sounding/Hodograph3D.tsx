'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

/**
 * Phase 40B — 3D hodograph explorer.
 *
 * Renders a real wind profile as a rotatable 3D hodograph: X = east wind
 * component (u), Y = north wind component (v), Z = height above ground.
 * Each measured level is a point; consecutive levels are connected so the
 * wind profile traces a helix through height. Wind vectors are drawn as
 * arrows at each level. Storm-relative winds are drawn when a storm motion
 * is provided (Bunkers right-mover computed from the real winds).
 *
 * Accepts an optional `levels` prop (pre-fetched sounding data, e.g. from
 * HRRR). When not provided, fetches from /api/sounding/nearest (RAOB
 * observed). All values are real — nothing is fabricated.
 *
 * Crash-proof: every Three.js operation is wrapped in try/catch so a bad
 * profile never kills the renderer.
 */

type SoundingLevel = {
  pressureMb?: number | null;
  heightM?: number | null;
  tempC?: number | null;
  dewC?: number | null;
  windDirDeg?: number | null;
  windSpdKt?: number | null;
  // HRRR-style aliases
  pressure?: number | null;
  height?: number | null;
  dwpc?: number | null;
};

type StormMotion = { dirDeg: number; speedKt: number };

type Props = {
  lat?: number;
  lon?: number;
  onClose?: () => void;
  /** Pre-fetched sounding levels (HRRR, RAOB, etc.). When set, no fetch occurs. */
  levels?: SoundingLevel[];
  /** Source label for display (e.g. 'HRRR', 'RAOB'). */
  source?: string;
  /** Valid time for display. */
  validAt?: string | null;
};

function windComponents(
  dirDeg: number | null | undefined,
  spdKt: number | null | undefined
): { u: number; v: number } | null {
  if (
    dirDeg == null ||
    spdKt == null ||
    !Number.isFinite(dirDeg) ||
    !Number.isFinite(spdKt)
  )
    return null;
  // Meteorological direction = WHERE wind comes FROM.
  const rad = (dirDeg * Math.PI) / 180;
  const u = -Math.sin(rad) * spdKt; // east (+u = toward east)
  const v = -Math.cos(rad) * spdKt; // north (+v = toward north)
  return { u, v };
}

function speedDir(u: number, v: number): { dirDeg: number; speedKt: number } {
  const speed = Math.hypot(u, v);
  const dir = (Math.atan2(-u, -v) * 180) / Math.PI;
  const dir360 = (dir + 360) % 360;
  return { dirDeg: Math.round(dir360), speedKt: Math.round(speed) };
}

/**
 * Bunkers right-mover storm motion from the wind profile.
 * 0-6 km layer-mean wind + 7.5 m/s deviant 90° right of the 0-6 km shear vector.
 */
function computeStormMotion(
  levels: SoundingLevel[],
  groundM: number
): StormMotion | null {
  const withWind = levels
    .filter(
      (l) =>
        l.heightM != null &&
        l.windDirDeg != null &&
        l.windSpdKt != null &&
        Number.isFinite(l.heightM) &&
        Number.isFinite(l.windDirDeg) &&
        Number.isFinite(l.windSpdKt)
    )
    .sort((a, b) => (a.heightM! - b.heightM!));

  if (withWind.length < 2) return null;

  const windAt = (altitudeM: number): { u: number; v: number } | null => {
    let belowIndex = -1;
    for (let i = 0; i < withWind.length; i += 1) {
      if ((withWind[i].heightM as number) <= altitudeM) belowIndex = i;
      else break;
    }
    let aboveIndex = -1;
    for (let i = 0; i < withWind.length; i += 1) {
      if ((withWind[i].heightM as number) >= altitudeM) {
        aboveIndex = i;
        break;
      }
    }
    if (belowIndex >= 0 && aboveIndex >= 0) {
      const below = withWind[belowIndex];
      const above = withWind[aboveIndex];
      if ((below.heightM as number) === (above.heightM as number)) {
        return windComponents(below.windDirDeg, below.windSpdKt);
      }
      const t =
        (altitudeM - (below.heightM as number)) /
        ((above.heightM as number) - (below.heightM as number));
      const a = windComponents(below.windDirDeg, below.windSpdKt)!;
      const b = windComponents(above.windDirDeg, above.windSpdKt)!;
      return { u: a.u + (b.u - a.u) * t, v: a.v + (b.v - a.v) * t };
    }
    const nearest =
      belowIndex >= 0
        ? withWind[belowIndex]
        : withWind[aboveIndex >= 0 ? aboveIndex : 0];
    return windComponents(nearest.windDirDeg, nearest.windSpdKt)!;
  };

  const surfaceWind = windAt(groundM);
  const shearTop = windAt(groundM + 6000);
  if (!surfaceWind || !shearTop) return null;

  // Layer-mean wind (sampled every 500 m)
  let su = 0;
  let sv = 0;
  let n = 0;
  for (let h = 0; h <= 6000; h += 500) {
    const w = windAt(groundM + h);
    if (w) {
      su += w.u;
      sv += w.v;
      n += 1;
    }
  }
  if (n === 0) return null;
  const meanU = su / n;
  const meanV = sv / n;

  // 7.5 m/s deviant 90° right of shear vector
  const dx = shearTop.u - surfaceWind.u;
  const dy = shearTop.v - surfaceWind.v;
  const mag = Math.hypot(dx, dy) || 1;
  const deviantKt = 7.5 / 0.514444; // ~14.6 kt

  const suM = meanU + deviantKt * (dy / mag);
  const svM = meanV - deviantKt * (dx / mag);

  return speedDir(suM, svM);
}

export function Hodograph3D({
  lat = 35.23,
  lon = -97.46,
  onClose,
  levels: levelsProp,
  source = 'RAOB',
  validAt = null,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const controlsRef = useRef<any>(null);

  const [data, setData] = useState<SoundingLevel[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currentLat, setCurrentLat] = useState(lat);
  const [currentLon, setCurrentLon] = useState(lon);
  const [stormMotion, setStormMotion] = useState<StormMotion | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const mountedRef = useRef(false);

  const fetchSounding = useCallback(async () => {
    if (levelsProp) return; // pre-fetched data provided, no fetch
    setLoading(true);
    setError(null);
    try {
      const url = new URL(`/api/sounding/nearest`, window.location.origin);
      url.searchParams.set('lat', currentLat.toFixed(3));
      url.searchParams.set('lon', currentLon.toFixed(3));
      const response = await fetch(url, { cache: 'no-store' });
      if (!response.ok)
        throw new Error(`Sounding request failed (${response.status})`);
      const result = (await response.json()) as {
        available?: boolean;
        levels?: any[];
        error?: string;
      };
      if (!result.available) throw new Error(result.error || 'Sounding unavailable');
      if (!mountedRef.current) return;
      // Normalize RAOB field names to SoundingLevel
      const normalized: SoundingLevel[] = (result.levels || []).map((l: any) => ({
        pressureMb: l.pressure ?? l.pressureMb ?? null,
        heightM: l.height ?? l.heightM ?? null,
        tempC: l.tempC ?? null,
        dewC: l.dewpc ?? l.dewC ?? null,
        windDirDeg: l.windDirDeg ?? null,
        windSpdKt: l.windSpdKt ?? null,
      }));
      setData(normalized);
    } catch (err) {
      if (!mountedRef.current) return;
      setError(err instanceof Error ? err.message : 'Failed to load hodograph');
    } finally {
      if (!mountedRef.current) return;
      setLoading(false);
    }
  }, [currentLat, currentLon, refreshKey, mountedRef, levelsProp]);

  useEffect(() => {
    // If pre-fetched levels are provided, use them directly.
    if (levelsProp) {
      setData(levelsProp);
      setLoading(false);
      return;
    }
    void fetchSounding();
  }, [fetchSounding, levelsProp]);

  // Compute storm motion from the wind profile when data loads.
  useEffect(() => {
    if (!data || data.length === 0) {
      setStormMotion(null);
      return;
    }
    try {
      const withHeight = data.filter(
        (l) => l.heightM != null && Number.isFinite(l.heightM)
      );
      if (withHeight.length === 0) {
        setStormMotion(null);
        return;
      }
      const groundM = Math.min(...withHeight.map((l) => l.heightM!));
      const motion = computeStormMotion(data, groundM);
      setStormMotion(motion);
    } catch (err) {
      // Never let storm-motion computation crash the hodograph
      setStormMotion(null);
    }
  }, [data]);

  useEffect(() => {
    mountedRef.current = true;
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    let camera: THREE.PerspectiveCamera;
    let scene: THREE.Scene;
    let controls: any;

    try {
      scene = new THREE.Scene();
      scene.background = new THREE.Color(0x020617);
      scene.fog = new THREE.FogExp2(0x020617, 0.03);

      camera = new THREE.PerspectiveCamera(
        45,
        container.clientWidth / container.clientHeight,
        0.1,
        200
      );
      camera.position.set(50, 40, 50);

      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
      });
      renderer.setSize(container.clientWidth, container.clientHeight);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      container.appendChild(renderer.domElement);

      controls = new OrbitControls(camera, renderer.domElement);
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
          const mesh = new THREE.Mesh(
            ring,
            new THREE.MeshBasicMaterial({
              color: 0x334455,
              transparent: true,
              opacity: 0.15,
              side: THREE.DoubleSide,
            })
          );
          mesh.position.set(0, h, 0);
          mesh.userData = { hodo: true, kind: 'base' };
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
      axisGeom.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(axisPos, 3)
      );
      axisGeom.setAttribute(
        'color',
        new THREE.Float32BufferAttribute(axisCol, 3)
      );
      const axisLine = new THREE.Line(
        axisGeom,
        new THREE.LineBasicMaterial({ vertexColors: true })
      );
      axisLine.userData = { hodo: true, kind: 'base' };
      scene.add(axisLine);

      // Axes: X=east (red), Y=north (green).
      const axGeom = new THREE.BufferGeometry();
      axGeom.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(
          [-55, 0, 0, 55, 0, 0, 0, 0, 0, 0, 55, 0],
          3
        )
      );
      axGeom.setAttribute(
        'color',
        new THREE.Float32BufferAttribute(
          [1, 0.2, 0.2, 1, 0.2, 0.2, 0.2, 1, 0.2, 0.2, 1, 0.2],
          3
        )
      );
      const axLine = new THREE.Line(
        axGeom,
        new THREE.LineBasicMaterial({ vertexColors: true })
      );
      axLine.userData = { hodo: true, kind: 'base' };
      scene.add(axLine);

      rendererRef.current = renderer;
      cameraRef.current = camera;
      sceneRef.current = scene;
      controlsRef.current = controls;

      const animate = () => {
        if (!mountedRef.current) return;
        requestAnimationFrame(animate);
        controls.update();
        renderer.render(scene, camera);
      };
      animate();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to initialize 3D hodograph'
      );
    }

    return () => {
      mountedRef.current = false;
      try {
        if (controls) controls.dispose();
        if (renderer) renderer.dispose();
        container.removeChild(renderer?.domElement ?? document.createElement('div'));
      } catch {
        /* cleanup best-effort */
      }
      sceneRef.current = null;
      cameraRef.current = null;
      rendererRef.current = null;
      controlsRef.current = null;
    };
  }, []);

  // Render hodograph geometry from data.
  useEffect(() => {
    if (!data || !rendererRef.current || !sceneRef.current) return;

    try {
      // Clear previous hodograph geometry (keep axis/rings).
      sceneRef.current!.traverse((obj: any) => {
        if (obj.userData?.hodo && obj.userData?.kind !== 'base') {
          sceneRef.current!.remove(obj);
          const mesh = obj as THREE.Mesh | THREE.Line | THREE.Points;
          if (mesh.geometry) (mesh.geometry as THREE.BufferGeometry).dispose();
          if (mesh.material) (mesh.material as THREE.Material).dispose();
        }
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to clear hodograph geometry'
      );
      return;
    }

    const levels = data
      .filter(
        (l) =>
          l.heightM != null &&
          l.windSpdKt != null &&
          l.windDirDeg != null &&
          Number.isFinite(l.heightM) &&
          Number.isFinite(l.windSpdKt) &&
          Number.isFinite(l.windDirDeg)
      )
      .sort((a, b) => (a.heightM! - b.heightM!));

    if (levels.length === 0) return;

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
      try {
        const tGeom = new THREE.BufferGeometry();
        tGeom.setAttribute(
          'position',
          new THREE.Float32BufferAttribute(tracePos, 3)
        );
        tGeom.setAttribute(
          'color',
          new THREE.Float32BufferAttribute(traceCol, 3)
        );
        const tLine = new THREE.Line(
          tGeom,
          new THREE.LineBasicMaterial({ vertexColors: true })
        );
        tLine.userData = { hodo: true, kind: 'trace' };
        sceneRef.current!.add(tLine);
      } catch {
        /* render errors are non-fatal */
      }
    }

    // Level points.
    if (pointPos.length > 0) {
      try {
        const pGeom = new THREE.BufferGeometry();
        pGeom.setAttribute(
          'position',
          new THREE.Float32BufferAttribute(pointPos, 3)
        );
        pGeom.setAttribute(
          'color',
          new THREE.Float32BufferAttribute(pointCol, 3)
        );
        const pPoints = new THREE.Points(
          pGeom,
          new THREE.PointsMaterial({ size: 0.6, vertexColors: true })
        );
        pPoints.userData = { hodo: true, kind: 'points' };
        sceneRef.current!.add(pPoints);
      } catch {
        /* render errors are non-fatal */
      }
    }

    // Wind arrows.
    if (arrowStarts.length > 0) {
      try {
        const allPos: number[] = [];
        const allCol: number[] = [];
        for (let i = 0; i < arrowStarts.length / 3; i++) {
          allPos.push(
            arrowStarts[i * 3],
            arrowStarts[i * 3 + 1],
            arrowStarts[i * 3 + 2]
          );
          allPos.push(
            arrowEnds[i * 3],
            arrowEnds[i * 3 + 1],
            arrowEnds[i * 3 + 2]
          );
          allCol.push(arrowCol[i * 3], arrowCol[i * 3 + 1], arrowCol[i * 3 + 2]);
          allCol.push(arrowCol[i * 3], arrowCol[i * 3 + 1], arrowCol[i * 3 + 2]);
        }
        const aGeom = new THREE.BufferGeometry();
        aGeom.setAttribute(
          'position',
          new THREE.Float32BufferAttribute(allPos, 3)
        );
        aGeom.setAttribute(
          'color',
          new THREE.Float32BufferAttribute(allCol, 3)
        );
        const aLine = new THREE.Line(
          aGeom,
          new THREE.LineBasicMaterial({ vertexColors: true })
        );
        aLine.userData = { hodo: true, kind: 'arrows' };
        sceneRef.current!.add(aLine);
      } catch {
        /* render errors are non-fatal */
      }
    }

    // Storm-relative trace (dashed pink) if storm motion provided.
    if (stormMotion && levels.length > 0) {
      try {
        const srPos: number[] = [];
        const srCol: number[] = [];
        const sm = windComponents(
          stormMotion.dirDeg,
          stormMotion.speedKt
        );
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
              const pw = windComponents(
                prev.windDirDeg,
                prev.windSpdKt
              );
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
            srGeom.setAttribute(
              'position',
              new THREE.Float32BufferAttribute(srPos, 3)
            );
            srGeom.setAttribute(
              'color',
              new THREE.Float32BufferAttribute(srCol, 3)
            );
            const srLine = new THREE.Line(
              srGeom,
              new THREE.LineBasicMaterial({ vertexColors: true })
            );
            srLine.userData = { hodo: true, kind: 'storm-relative' };
            sceneRef.current!.add(srLine);
          }
          // Storm-motion point on the ground-relative hodograph (pink dot).
          try {
            const smGeom = new THREE.SphereGeometry(0.8, 16, 16);
            const smMat = new THREE.MeshBasicMaterial({ color: 0xf472b6 });
            const smMesh = new THREE.Mesh(smGeom, smMat);
            smMesh.position.set(sm.u, 0, sm.v);
            smMesh.userData = { hodo: true, kind: 'storm-motion' };
            sceneRef.current!.add(smMesh);
          } catch {
            /* non-fatal */
          }
        }
      } catch {
        /* storm-relative render errors are non-fatal */
      }
    }
  }, [data, stormMotion]);

  const heightLabel = (() => {
    if (!data || data.length === 0) return null;
    const withH = data.filter((l) => l.heightM != null);
    if (withH.length === 0) return null;
    const maxH = Math.max(...withH.map((l) => l.heightM!));
    return `${(maxH / 1000).toFixed(0)} km`;
  })();

  if (!containerRef.current) {
    return (
      <div
        ref={containerRef}
        className="w-full h-full bg-[#020617] rounded-lg border border-slate-700"
      />
    );
  }

  return (
    <div
      ref={containerRef}
      className="w-full h-full bg-[#020617] rounded-lg border border-slate-700 relative overflow-hidden"
    >
      {error && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#020617]/90 z-10 rounded-lg border border-amber-700/60 p-3 text-[10px] text-amber-300 text-center leading-snug">
          Hodograph unavailable: {error}
        </div>
      )}
      {loading && !data && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#020617]/60 z-10 rounded-lg text-[10px] text-slate-400">
          Loading {source} wind profile…
        </div>
      )}
      {data && data.length > 0 && (
        <div className="absolute bottom-2 left-2 z-20 flex flex-col gap-1 pointer-events-none">
          <div className="bg-[#020617]/80 backdrop-blur px-2 py-1 rounded border border-slate-700 text-[10px] text-slate-300">
            {source} wind profile · {data.length} levels
          </div>
          <div className="bg-[#020617]/80 backdrop-blur px-2 py-1 rounded border border-slate-700 text-[10px] text-slate-300">
            Top: {heightLabel} · {stormMotion ? `Storm motion ${stormMotion.dirDeg}°/${stormMotion.speedKt}kt` : 'Storm motion n/a'}
          </div>
          <div className="bg-[#020617]/80 backdrop-blur px-2 py-1 rounded border border-slate-700 text-[10px] text-slate-300">
            X=east (red) Y=north (green) Z=height (km)
          </div>
        </div>
      )}
    </div>
  );
}
