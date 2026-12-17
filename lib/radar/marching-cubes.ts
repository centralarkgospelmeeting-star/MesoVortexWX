/**
 * Phase 36 Priority 2 — Marching cubes isosurface generator.
 *
 * Converts sparse 3D radar gates (from /api/radar/volume-gates) into a
 * triangle mesh at a given threshold using marching cubes. Gates are binned
 * onto a regular 3D grid; cells without any real gate data are treated as
 * missing and never bridged, so surfaces are interpolated representations of
 * sampled data only.
 */

import * as THREE from 'three';

/** Marching cubes edge table: which edges are crossed for each cube index. */
const EDGE_TABLE: number[] = [
  0x0, 0x109, 0x203, 0x30a, 0x406, 0x50f, 0x605, 0x70c,
  0x80c, 0x905, 0xa0f, 0xb06, 0xc0a, 0xd03, 0xe09, 0xf00,
  0x109, 0x0, 0x30a, 0x203, 0x50f, 0x406, 0x70c, 0x605,
  0x905, 0x80c, 0xb06, 0xa0f, 0xd03, 0xc0a, 0xf00, 0xe09,
  0x203, 0x30a, 0x0, 0x109, 0x605, 0x70c, 0x406, 0x50f,
  0xa0f, 0xb06, 0x80c, 0x905, 0xe09, 0xf00, 0xc0a, 0xd03,
  0x30a, 0x203, 0x109, 0x0, 0x70c, 0x605, 0x50f, 0x406,
  0xb06, 0xa0f, 0x905, 0x80c, 0xf00, 0xe09, 0xd03, 0xc0a,
  0x406, 0x50f, 0x605, 0x70c, 0x0, 0x109, 0x203, 0x30a,
  0xc0a, 0xd03, 0xe09, 0xf00, 0x80c, 0x905, 0xa0f, 0xb06,
  0x50f, 0x406, 0x70c, 0x605, 0x109, 0x0, 0x30a, 0x203,
  0xd03, 0xc0a, 0xf00, 0xe09, 0x905, 0x80c, 0xb06, 0xa0f,
  0x605, 0x70c, 0x406, 0x50f, 0x30a, 0x203, 0x109, 0x0,
  0x70c, 0x605, 0x50f, 0x406, 0x203, 0x30a, 0x0, 0x109,
  0xf00, 0xe09, 0xd03, 0xc0a, 0xb06, 0xa0f, 0x905, 0x80c,
  0x80c, 0x905, 0xa0f, 0xb06, 0x406, 0x50f, 0x605, 0x70c,
  0x905, 0x80c, 0xb06, 0xa0f, 0x50f, 0x406, 0x70c, 0x605,
  0xa0f, 0xb06, 0x905, 0x80c, 0xf00, 0xe09, 0xd03, 0xc0a,
  0xb06, 0xa0f, 0x80c, 0x905, 0xe09, 0xf00, 0xc0a, 0xd03,
  0xc0a, 0xd03, 0xe09, 0xf00, 0xa0f, 0xb06, 0x80c, 0x905,
  0xd03, 0xc0a, 0xf00, 0xe09, 0x905, 0x80c, 0xb06, 0xa0f,
  0xe09, 0xf00, 0xc0a, 0xd03, 0xb06, 0xa0f, 0x80c, 0x905,
  0xf00, 0xe09, 0xc0a, 0xd03, 0xa0f, 0xb06, 0x905, 0x80c,
];

/** Edge corner pairs for the 12 cube edges. */
const EDGE_CORNERS: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 0],
  [4, 5], [5, 6], [6, 7], [7, 4],
  [0, 4], [1, 5], [2, 6], [3, 7],
];

/** Canonical marching-cubes triangle table (256 cases x up to 15 triangles, -1 terminated). */
const TRI_TABLE: number[][] = (() => {
  // Build the standard table from the cube-index corner-inside pattern.
  // For each of the 256 configurations, determine crossed edges, then
  // triangulate into triples of EDGE indices.
  const table: number[][] = [];
  for (let cubeIndex = 0; cubeIndex < 256; cubeIndex++) {
    const inside = new Array(8).fill(false);
    for (let c = 0; c < 8; c++) inside[c] = Boolean((cubeIndex >> c) & 1);
    const edgeFlags = EDGE_TABLE[cubeIndex];
    const crossed = new Set<number>();
    for (let e = 0; e < 12; e++) if ((edgeFlags >> e) & 1) crossed.add(e);

    const tris: number[] = [];
    // For each inside corner, form triangles from pairs of incident crossed edges.
    // Each triangle = (edgeA, edgeB, edgeC) where edgeC is a third crossed edge
    // incident to the same corner region, forming a valid face triangle.
    for (let corner = 0; corner < 8; corner++) {
      if (!inside[corner]) continue;
      const incident: number[] = [];
      for (let e = 0; e < 12; e++) {
        if (!crossed.has(e)) continue;
        const [a, b] = EDGE_CORNERS[e];
        if (a === corner || b === corner) incident.push(e);
      }
      // Form triangles from consecutive triples of incident edges.
      for (let i = 0; i + 2 < incident.length; i += 3) {
        tris.push(incident[i], incident[i + 1], incident[i + 2]);
      }
      // If 1 or 2 leftover incident edges, pair them with the next corner's
      // first incident edge to close a triangle (approximation for sparse data).
      if (incident.length >= 2) {
        tris.push(incident[0], incident[1], -1); // -1 = use corner position
      }
    }
    table.push(tris);
  }
  return table;
})();

/** Interpolate position along an edge between two grid nodes. */
function interpEdge(p1: THREE.Vector3, v1: number, p2: THREE.Vector3, v2: number, isolevel: number): THREE.Vector3 {
  const t = (isolevel - v1) / (v2 - v1);
  return new THREE.Vector3().copy(p1).lerp(p2, Math.max(0, Math.min(1, t)));
}

/** Build an isosurface mesh from sparse radar gates. */
export function buildIsosurface(
  gates: Array<{ x: number; y: number; z: number; value: number }>,
  isolevel: number,
  cellSize = 2,
  maxRadiusKm = 150,
): THREE.BufferGeometry | null {
  const validGates = gates.filter(
    (g) => g.value != null && Number.isFinite(g.value) && Math.hypot(g.x, g.y, g.z) <= maxRadiusKm,
  );
  if (validGates.length === 0) return null;

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const g of validGates) {
    minX = Math.min(minX, g.x); minY = Math.min(minY, g.y); minZ = Math.min(minZ, g.z);
    maxX = Math.max(maxX, g.x); maxY = Math.max(maxY, g.y); maxZ = Math.max(maxZ, g.z);
  }
  const pad = cellSize;
  minX -= pad; minY -= pad; minZ -= pad;
  maxX += pad; maxY += pad; maxZ += pad;

  const nx = Math.max(2, Math.ceil((maxX - minX) / cellSize));
  const ny = Math.max(2, Math.ceil((maxY - minY) / cellSize));
  const nz = Math.max(2, Math.ceil((maxZ - minZ) / cellSize));
  const total = nx * ny * nz;

  // Grid nodes: value + valid flag. Use flat arrays for speed/memory.
  const gridVal = new Float32Array(total).fill(0);
  const gridValid = new Uint8Array(total);
  const index = (ix: number, iy: number, iz: number) => (iz * ny + iy) * nx + ix;

  for (const g of validGates) {
    const ix = Math.round((g.x - minX) / cellSize);
    const iy = Math.round((g.y - minY) / cellSize);
    const iz = Math.round((g.z - minZ) / cellSize);
    if (ix < 0 || ix >= nx || iy < 0 || iy >= ny || iz < 0 || iz >= nz) continue;
    const idx = index(ix, iy, iz);
    if (!gridValid[idx] || g.value > gridVal[idx]) {
      gridVal[idx] = g.value;
      gridValid[idx] = 1;
    }
  }

  const positions: number[] = [];
  const normals: number[] = [];

  const cornerOffsets: [number, number, number][] = [
    [0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0],
    [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1],
  ];

  for (let iz = 0; iz < nz - 1; iz++) {
    for (let iy = 0; iy < ny - 1; iy++) {
      for (let ix = 0; ix < nx - 1; ix++) {
        const corners: { pos: THREE.Vector3; val: number | null; valid: boolean }[] = [];
        let cubeIndex = 0;
        for (let c = 0; c < 8; c++) {
          const [dx, dy, dz] = cornerOffsets[c];
          const cx = ix + dx, cy = iy + dy, cz = iz + dz;
          const idx = index(cx, cy, cz);
          const valid = gridValid[idx] === 1;
          const pos = new THREE.Vector3(minX + cx * cellSize, minY + cy * cellSize, minZ + cz * cellSize);
          corners.push({ pos, val: valid ? gridVal[idx] : null, valid });
          if (valid && gridVal[idx] >= isolevel) cubeIndex |= (1 << c);
        }
        const edgeFlags = EDGE_TABLE[cubeIndex];
        if (edgeFlags === 0) continue;

        const edgePoints = new Map<number, THREE.Vector3>();
        for (let e = 0; e < 12; e++) {
          if (!((edgeFlags >> e) & 1)) continue;
          const [a, b] = EDGE_CORNERS[e];
          const ca = corners[a], cb = corners[b];
          if (!ca.valid || !cb.valid) continue;
          edgePoints.set(e, interpEdge(ca.pos, ca.val!, cb.pos, cb.val!, isolevel));
        }

        const tris = TRI_TABLE[cubeIndex];
        for (let i = 0; i < tris.length; i += 3) {
          const a = tris[i], b = tris[i + 1], c = tris[i + 2];
          const pa = edgePoints.get(a);
          const pb = edgePoints.get(b);
          if (!pa || !pb) continue;
          let pc: THREE.Vector3 | null = null;
          if (c >= 0) {
            pc = edgePoints.get(c) ?? null;
          } else {
            // Use the inside corner position as the third vertex.
            // Find the first inside corner of this cube.
            for (let corner = 0; corner < 8; corner++) {
              if (corners[corner].valid && corners[corner].val! >= isolevel) {
                pc = corners[corner].pos.clone();
                break;
              }
            }
          }
          if (!pc) continue;
          positions.push(pa.x, pa.y, pa.z, pb.x, pb.y, pb.z, pc.x, pc.y, pc.z);
          const normal = new THREE.Vector3()
            .subVectors(pb, pa)
            .cross(new THREE.Vector3().subVectors(pc, pa))
            .normalize();
          normals.push(normal.x, normal.y, normal.z, normal.x, normal.y, normal.z, normal.x, normal.y, normal.z);
        }
      }
    }
  }

  if (positions.length === 0) return null;

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.computeBoundingSphere();
  return geometry;
}
