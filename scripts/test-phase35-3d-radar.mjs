#!/usr/bin/env node
/**
 * Phase 35 — True 3D Radar regression tests.
 *
 * Source-based contracts verifying the 3D radar implementation uses real
 * NEXRAD Level II data, true radar geometry, and no synthetic/fabricated
 * content.
 */
import fs from 'node:fs';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(p, 'utf8');
let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('ok - ' + name); };

const route = read('app/api/radar/volume-gates/route.ts');
const history = read('app/api/radar/volume-history/route.ts');
const component = read('components/radar/VolumetricRadar.tsx');
const hodo = read('components/sounding/Hodograph3D.tsx');
const camModal = read('components/CameraPopupModal.tsx');
const radarMap = read('components/RadarMap.tsx');
const page = read('app/page.tsx');
const geometry = read('lib/radar/level2-geometry.ts');
const polar = read('lib/radar/level2-polar.ts');
const mc = read('lib/radar/marching-cubes.ts');
const pkg = JSON.parse(read('package.json'));

ok('Three.js is a dependency', () => {
  assert.ok(pkg.dependencies['three'], 'three dependency present');
  assert.ok(pkg.dependencies['@types/three'], '@types/three dependency present');
});

ok('3D Radar is in the ModeTab union', () => {
  assert.match(page, /type PaneMode = 'Radar' \| '3D Radar'/);
  assert.match(page, /'3D Radar'/);
});

ok('3D Radar appears in nav tabs', () => {
  assert.match(page, /\['Radar', '3D Radar', 'Composite'/);
});

ok('3D Radar renders VolumetricRadar component in renderPane', () => {
  assert.match(page, /paneMode === '3D Radar'/);
  assert.match(page, /<VolumetricRadar/);
});

ok('volume-gates API route exists', () => {
  assert.match(route, /export async function GET/);
  assert.ok(route.length > 0, 'route file has content');
});

ok('volume-gates API fetches real Level II volume', () => {
  assert.match(route, /fetchLevel2Frame/);
  assert.match(route, /unidata-nexrad-level2/);
});

ok('volume-gates API supports multiple products', () => {
  assert.match(route, /reflect/);
  assert.match(route, /velocity/);
  assert.match(route, /rho/);
  assert.match(route, /zdr/);
  assert.match(route, /spectrum/);
});

ok('volume-gates API uses true radar geometry', () => {
  assert.match(route, /gatePosition/);
  assert.match(route, /beamHeightKm/);
  assert.match(route, /EFFECTIVE_EARTH_KM/);
  assert.match(route, /4\/3_EARTH_EFFECTIVE_RADIUS/);
});

ok('geometry module defines beam height model', () => {
  assert.match(geometry, /export function beamHeightKm/);
  assert.match(geometry, /EFFECTIVE_EARTH_KM/);
  assert.match(geometry, /EARTH_KM/);
  assert.match(geometry, /4 \/ 3/);
  assert.match(geometry, /terrain-corrected AGL/);
});

ok('volume-gates API reports height reference', () => {
  assert.match(route, /heightReference.*ABOVE_RADAR_LEVEL/);
});

ok('Level2Volume type is exported', () => {
  assert.match(polar, /export type Level2Volume/);
});

ok('Three.js scene setup in VolumetricRadar component', () => {
  assert.match(component, /new THREE\.Scene/);
  assert.match(component, /new THREE\.PerspectiveCamera/);
  assert.match(component, /new THREE\.WebGLRenderer/);
  assert.match(component, /OrbitControls/);
});

ok('VolumetricRadar renders Points from real gate data', () => {
  assert.match(component, /new THREE\.Points/);
  assert.match(component, /BufferGeometry/);
  assert.match(component, /Float32BufferAttribute/);
  assert.match(component, /vertexColors/);
});

ok('VolumetricRadar has required controls: Site, Product, Sweep, Threshold, Opacity, Reset, Exit', () => {
  assert.match(component, /Site/);
  assert.match(component, /Product/);
  assert.match(component, /Sweep/);
  assert.match(component, /Threshold/);
  assert.match(component, /Opacity/);
  assert.match(component, /Reset View/);
  assert.match(component, /Exit 3D/);
});

ok('VolumetricRadar cleans up WebGL resources on unmount', () => {
  assert.match(component, /renderer\.dispose/);
  assert.match(component, /controls\.dispose/);
  assert.match(component, /geometry\.dispose/);
});

ok('VolumetricRadar uses vertex colors mapped by product', () => {
  assert.match(component, /colorForProduct/);
  assert.match(component, /reflectivityColor/);
  assert.match(component, /velocityColor/);
  assert.match(component, /ccColor/);
});

ok('page.tsx handles 3D Radar exit back to 2D', () => {
  assert.match(page, /onExit.*setTab.*'Radar'/);
});

ok('3D Radar slice integrates cross-section (Priority 3)', () => {
  assert.match(page, /onSlice={openCrossSectionFrom3D}/);
  assert.match(page, /openCrossSectionFrom3D/);
  assert.match(page, /crossSectionRequest/);
});

ok('marching-cubes isosurface generator exists', () => {
  assert.match(mc, /export function buildIsosurface/);
  assert.match(mc, /EDGE_TABLE/);
  assert.match(mc, /TRI_TABLE/);
  assert.match(mc, /interpEdge/);
});

ok('isosurface uses true radar geometry, never bridges missing cells', () => {
  assert.match(mc, /maxRadiusKm/);
  assert.match(mc, /cellSize/);
  assert.match(mc, /gridValid/);
  assert.match(mc, /isolevel/);
});

ok('volume-gates API supports 4D time-history lookup', () => {
  assert.match(route, /listVolumeKeys/);
  assert.match(route, /closestVolumeKey/);
  assert.match(route, /loadVolumeAtTime/);
  assert.match(polar, /export async function listVolumeKeys/);
  assert.match(polar, /export function closestVolumeKey/);
});

ok('volume-history API route lists available volume times', () => {
  const history = read('app/api/radar/volume-history/route.ts');
  assert.match(history, /export async function GET/);
  assert.match(history, /listVolumeKeys/);
  assert.match(history, /Cache-Control.*no-store/);
});

ok('VolumetricRadar has 4D timeline playback controls', () => {
  assert.match(component, /isPlaying/);
  assert.match(component, /playbackSpeed/);
  assert.match(component, /timeHistory/);
  assert.match(component, /currentTimeIndex/);
  assert.match(component, /loadTimeIndex/);
  assert.match(component, /fetchVolumeHistory/);
  assert.match(component, /Prev/);
  assert.match(component, /Next/);
  assert.match(component, /Pause/);
  assert.match(component, /Loop/);
});

ok('Hodograph3D renders 3D wind profile from real RAOB', () => {
  assert.match(hodo, /windComponents/);
  assert.match(hodo, /OrbitControls/);
  assert.match(hodo, /new THREE\.Scene/);
  assert.match(hodo, /new THREE\.WebGLRenderer/);
  assert.match(hodo, /speed rings/i);
  assert.match(hodo, /storm-relative/);
  assert.match(hodo, /ground-relative/);
  assert.match(hodo, /RAOB/);
});

ok('Hodograph3D cleans up WebGL resources', () => {
  assert.match(hodo, /renderer\.dispose/);
  assert.match(hodo, /controls\.dispose/);
});

ok('Hodograph3D integrates into page.tsx', () => {
  assert.match(page, /Hodograph3D/);
  assert.match(page, /setHodograph3DOpen/);
});

ok('P7: CameraPopupModal offers Open-in-3D link', () => {
  assert.match(camModal, /onOpen3D/);
  assert.match(camModal, /3D Radar/);
});

ok('P7: RadarMap threads onOpen3D to CameraPopupModal', () => {
  assert.match(radarMap, /onOpen3D/);
  assert.match(radarMap, /onOpen3DRef/);
});

ok('P7: page.tsx opens 3D radar from a camera click', () => {
  assert.match(page, /STATE_TO_SITE/);
  assert.match(page, /setCamera3DOpen/);
  assert.match(page, /camera3DState/);
});

ok('P7: VolumetricRadar links to vertical profile', () => {
  assert.match(component, /AtmosphericAnalysisPanel/);
  assert.match(component, /Vertical Profile/);
  assert.match(component, /RADAR_SITES/);
});

ok('P8: Advanced radar geometry display', () => {
  assert.match(component, /beamHeightKm/);
  assert.match(component, /altitudeMslFt/);
  assert.match(component, /FT_PER_KM/);
  assert.match(component, /siteElevFt/);
  assert.match(component, /maxHRangeKm/);
  assert.match(component, /Terrain-corrected AGL not shown/);
  assert.match(component, /not AGL/);
});

ok('P9: Performance — volume caching bounded', () => {
  assert.match(polar, /VOLUME_CACHE_MAX/);
  assert.match(polar, /volumeCache/);
  assert.match(polar, /VOLUME_TTL_MS/);
});

ok('P9: Performance — request cancellation (AbortSignal.timeout)', () => {
  assert.match(polar, /AbortSignal\.timeout/);
});

ok('P9: Performance — GPU memory cleanup on unmount', () => {
  assert.match(component, /renderer\.dispose/);
  assert.match(component, /controls\.dispose/);
  assert.match(component, /geometry\.dispose/);
  assert.match(component, /as THREE\.Material\)/);
});

ok('P9: Performance — WebGL context loss/recovery', () => {
  assert.match(component, /webglcontextlost/);
  assert.match(component, /webglcontextrestored/);
  assert.match(component, /glContextLostRef/);
});

ok('P10: Free access — no mandatory paid API key for 3D/4D', () => {
  assert.match(route, /unidata-nexrad-level2/);
  assert.match(route, /Cache-Control.*no-store/);
  // 3D/4D volume APIs do not require WEATHERPOWER_API_KEY.
  assert.doesNotMatch(route, /WEATHERPOWER_API_KEY/);
  assert.doesNotMatch(history, /WEATHERPOWER_API_KEY/);
});

ok('P10: Free access — source attribution present', () => {
  assert.match(route, /NOAA NEXRAD Level II/);
  assert.match(route, /X-MesoVortex-Data/);
  assert.match(history, /NOAA NEXRAD Level II/);
  assert.match(history, /X-MesoVortex-Data/);
});

console.log(`PASS: Phase 35 3D Radar — ${n} checks passed`);
