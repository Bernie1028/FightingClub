/** Smooth tube/body surfaces built from cross-section rings, with skin weights. */
import * as THREE from 'three';

/** One key cross-section. `front`/`back` are depths along +z/-z. */
export interface Ring {
  y: number;
  rx: number;
  front: number;
  back: number;
  /** Shift of the section centre along z. */
  cz?: number;
}

export type WeightFn = (y: number) => [boneA: number, boneB: number, weightB: number];

export interface LoftOptions {
  segments?: number;
  rows?: number;
  /** Restrict the surface to this height range (for clothing cut from a body profile). */
  range?: [number, number];
  /** Push the surface outwards. */
  thickness?: number;
  weights?: WeightFn;
}

function catmull(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const a = 2 * p1;
  const b = p2 - p0;
  const c = 2 * p0 - 5 * p1 + 4 * p2 - p3;
  const d = -p0 + 3 * p1 - 3 * p2 + p3;
  return 0.5 * (a + b * t + c * t * t + d * t * t * t);
}

/** Interpolated cross-section at height y. `rings` must be sorted by ascending y. */
export function sampleRing(rings: readonly Ring[], y: number): Required<Ring> {
  let i = rings.findIndex((_, index) => index < rings.length - 1 && y <= rings[index + 1]!.y);
  if (i < 0) i = rings.length - 2;
  const at = (index: number): Ring => rings[Math.min(rings.length - 1, Math.max(0, index))]!;
  const r1 = at(i);
  const r2 = at(i + 1);
  const t = Math.min(1, Math.max(0, (y - r1.y) / (r2.y - r1.y)));
  const mix = (pick: (ring: Ring) => number): number => catmull(pick(at(i - 1)), pick(r1), pick(r2), pick(at(i + 2)), t);
  return { y, rx: mix((r) => r.rx), front: mix((r) => r.front), back: mix((r) => r.back), cz: mix((r) => r.cz ?? 0) };
}

/** Texture u = 0.5 is the front (+z); u grows toward +x. */
export function loft(rings: readonly Ring[], options: LoftOptions = {}): THREE.BufferGeometry {
  const { segments = 28, rows = 32, thickness = 0, weights } = options;
  const [from, to] = options.range ?? [rings[0]!.y, rings[rings.length - 1]!.y];
  const positions: number[] = [];
  const uvs: number[] = [];
  const skinIndex: number[] = [];
  const skinWeight: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= rows; i++) {
    const v = i / rows;
    const ring = sampleRing(rings, from + (to - from) * v);
    for (let j = 0; j <= segments; j++) {
      const u = j / segments;
      const theta = Math.PI * 2 * (u - 0.5);
      const cos = Math.cos(theta);
      const depth = (cos > 0 ? ring.front : ring.back) + thickness;
      positions.push((ring.rx + thickness) * Math.sin(theta), ring.y, ring.cz + depth * cos);
      uvs.push(u, v);
      if (weights) {
        const [a, b, wb] = weights(ring.y);
        skinIndex.push(a, b, 0, 0);
        skinWeight.push(1 - wb, wb, 0, 0);
      }
    }
  }
  const stride = segments + 1;
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < segments; j++) {
      const a = i * stride + j;
      index.push(a, a + 1, a + stride + 1, a, a + stride + 1, a + stride);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  if (weights) {
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
  }
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  weldSeamNormals(geometry, rows, stride);
  return geometry;
}

function weldSeamNormals(geometry: THREE.BufferGeometry, rows: number, stride: number): void {
  const normals = geometry.getAttribute('normal') as THREE.BufferAttribute;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  for (let i = 0; i <= rows; i++) {
    const first = i * stride;
    const last = first + stride - 1;
    a.fromBufferAttribute(normals, first).add(b.fromBufferAttribute(normals, last)).normalize();
    normals.setXYZ(first, a.x, a.y, a.z);
    normals.setXYZ(last, a.x, a.y, a.z);
  }
}

/** Static tapered strand (hair locks, straps) along a list of points. */
export function strand(points: readonly THREE.Vector3[], radius: number, flatten = 0.45, tip = 0.08): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([...points]);
  const geometry = new THREE.TubeGeometry(curve, 14, 1, 7, false);
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  const uv = geometry.getAttribute('uv') as THREE.BufferAttribute;
  const frames = curve.computeFrenetFrames(14, false);
  const p = new THREE.Vector3();
  const centre = new THREE.Vector3();
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    const width = radius * Math.max(tip, Math.sin(Math.PI * Math.min(1, 0.28 + t * 0.72)) ** 0.7);
    curve.getPointAt(t, centre);
    for (let j = 0; j <= 7; j++) {
      const id = i * 8 + j;
      p.fromBufferAttribute(position, id).sub(centre);
      const n = p.dot(frames.normals[i]!);
      const b = p.dot(frames.binormals[i]!);
      p.copy(centre)
        .addScaledVector(frames.normals[i]!, n * width * flatten)
        .addScaledVector(frames.binormals[i]!, b * width);
      position.setXYZ(id, p.x, p.y, p.z);
      uv.setXY(id, j / 7, 1 - t);
    }
  }
  geometry.computeVertexNormals();
  return geometry;
}
