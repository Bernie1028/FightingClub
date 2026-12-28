/** Naive surface nets: turns a signed distance field into one smooth, seamless triangle mesh. */
export type Field = (x: number, y: number, z: number) => number;

export interface FieldMesh {
  positions: number[];
  normals: number[];
  index: number[];
}

/** Blocks of this many cells are skipped when their centre is clearly far from the surface. */
const BLOCK = 4;
const BLOCK_MARGIN = 0.02;
const PROJECTION_STEPS = 2;
const GRADIENT_STEP = 0.0015;

type V3 = readonly [number, number, number];

const CORNERS: readonly V3[] = [
  [0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1],
];
const EDGES: readonly (readonly [number, number])[] = [
  [0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7],
];

/** Unit gradient of the field, i.e. the outward surface normal. */
export function gradient(field: Field, x: number, y: number, z: number): [number, number, number] {
  const e = GRADIENT_STEP;
  const gx = field(x + e, y, z) - field(x - e, y, z);
  const gy = field(x, y + e, z) - field(x, y - e, z);
  const gz = field(x, y, z + e) - field(x, y, z - e);
  const length = Math.hypot(gx, gy, gz) || 1;
  return [gx / length, gy / length, gz / length];
}

function sampleGrid(field: Field, min: V3, size: V3, cell: number): Float32Array {
  const [nx, ny, nz] = size;
  const values = new Float32Array(nx * ny * nz);
  const reach = (BLOCK * cell * Math.sqrt(3)) / 2 + BLOCK_MARGIN;
  for (let bz = 0; bz < nz; bz += BLOCK) {
    for (let by = 0; by < ny; by += BLOCK) {
      for (let bx = 0; bx < nx; bx += BLOCK) {
        const half = (BLOCK - 1) / 2;
        const centre = field(min[0] + (bx + half) * cell, min[1] + (by + half) * cell, min[2] + (bz + half) * cell);
        const isFar = Math.abs(centre) > reach;
        for (let z = bz; z < Math.min(nz, bz + BLOCK); z++) {
          for (let y = by; y < Math.min(ny, by + BLOCK); y++) {
            for (let x = bx; x < Math.min(nx, bx + BLOCK); x++) {
              values[(z * ny + y) * nx + x] = isFar ? centre : field(min[0] + x * cell, min[1] + y * cell, min[2] + z * cell);
            }
          }
        }
      }
    }
  }
  return values;
}

export function extractSurface(field: Field, min: V3, max: V3, cell: number): FieldMesh {
  const size = [0, 1, 2].map((i) => Math.ceil((max[i]! - min[i]!) / cell) + 1) as unknown as V3;
  const [nx, ny, nz] = size;
  const values = sampleGrid(field, min, size, cell);
  const at = (x: number, y: number, z: number): number => (z * ny + y) * nx + x;
  const vertexOf = new Int32Array(values.length).fill(-1);
  const positions: number[] = [];
  const normals: number[] = [];
  const index: number[] = [];

  const addVertex = (x: number, y: number, z: number): void => {
    const corner = CORNERS.map(([i, j, k]) => values[at(x + i, y + j, z + k)]!);
    const inside = corner.filter((v) => v < 0).length;
    if (inside === 0 || inside === 8) return;
    const p = [0, 0, 0];
    let crossings = 0;
    for (const [a, b] of EDGES) {
      const [va, vb] = [corner[a]!, corner[b]!];
      if (va < 0 === vb < 0) continue;
      const t = va / (va - vb);
      for (let i = 0; i < 3; i++) p[i]! += CORNERS[a]![i]! + (CORNERS[b]![i]! - CORNERS[a]![i]!) * t;
      crossings += 1;
    }
    let [px, py, pz] = [x, y, z].map((base, i) => min[i]! + (base + p[i]! / crossings) * cell) as [number, number, number];
    let n = gradient(field, px, py, pz);
    // Pull the averaged point onto the true surface.
    for (let step = 0; step < PROJECTION_STEPS; step++) {
      const d = Math.max(-cell, Math.min(cell, field(px, py, pz)));
      [px, py, pz] = [px - n[0] * d, py - n[1] * d, pz - n[2] * d];
      n = gradient(field, px, py, pz);
    }
    vertexOf[at(x, y, z)] = positions.length / 3;
    positions.push(px, py, pz);
    normals.push(...n);
  };
  for (let z = 0; z < nz - 1; z++) for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) addVertex(x, y, z);

  /** Quad around one grid edge, wound so that it faces the positive side. */
  const addQuad = (a: number, b: number, c: number, d: number, isFlipped: boolean): void => {
    const quad = [a, b, c, d].map((cellId) => vertexOf[cellId]!);
    if (quad.some((v) => v < 0)) return;
    const [i, j, k, l] = quad as [number, number, number, number];
    if (isFlipped) index.push(i, k, j, i, l, k);
    else index.push(i, j, k, i, k, l);
  };
  for (let z = 1; z < nz - 1; z++) {
    for (let y = 1; y < ny - 1; y++) {
      for (let x = 1; x < nx - 1; x++) {
        const isInside = values[at(x, y, z)]! < 0;
        if (isInside !== values[at(x + 1, y, z)]! < 0) addQuad(at(x, y - 1, z - 1), at(x, y, z - 1), at(x, y, z), at(x, y - 1, z), !isInside);
        if (isInside !== values[at(x, y + 1, z)]! < 0) addQuad(at(x - 1, y, z - 1), at(x - 1, y, z), at(x, y, z), at(x, y, z - 1), !isInside);
        if (isInside !== values[at(x, y, z + 1)]! < 0) addQuad(at(x - 1, y - 1, z), at(x, y - 1, z), at(x, y, z), at(x - 1, y, z), !isInside);
      }
    }
  }
  return { positions, normals, index };
}
