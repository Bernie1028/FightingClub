/** Verlet chains rendered as hair tails or cloth strips. */
import * as THREE from 'three';

const STEP = 1 / 60;
const MAX_STEPS = 3;
const TELEPORT_DISTANCE = 1.2;

export interface Capsule {
  a: THREE.Vector3;
  b: THREE.Vector3;
  radius: number;
}

export interface ChainOptions {
  segments: number;
  length: number;
  gravity?: number;
  damping?: number;
  /** 0..1 pull toward the rest direction near the root. */
  stiffness?: number;
}

const tmp = new THREE.Vector3();
const nearest = new THREE.Vector3();
const axis = new THREE.Vector3();

function pushOut(point: THREE.Vector3, capsule: Capsule): void {
  axis.subVectors(capsule.b, capsule.a);
  const t = THREE.MathUtils.clamp(tmp.subVectors(point, capsule.a).dot(axis) / Math.max(1e-6, axis.lengthSq()), 0, 1);
  nearest.copy(capsule.a).addScaledVector(axis, t);
  tmp.subVectors(point, nearest);
  const distance = tmp.length();
  if (distance < capsule.radius && distance > 1e-5) point.copy(nearest).addScaledVector(tmp, capsule.radius / distance);
}

const restOf = (rest: THREE.Vector3 | readonly THREE.Vector3[], link: number): THREE.Vector3 => (rest instanceof THREE.Vector3 ? rest : rest[link - 1]!);

export class Chain {
  readonly points: THREE.Vector3[];
  private readonly previous: THREE.Vector3[];
  private readonly link: number;
  private accumulator = 0;
  private fresh = true;

  constructor(private readonly options: ChainOptions) {
    this.points = Array.from({ length: options.segments + 1 }, () => new THREE.Vector3());
    this.previous = this.points.map((p) => p.clone());
    this.link = options.length / options.segments;
  }

  reset(): void {
    this.fresh = true;
  }

  /** `rest` is one direction for the whole chain, or one per link. */
  update(root: THREE.Vector3, rest: THREE.Vector3 | readonly THREE.Vector3[], dt: number, colliders: readonly Capsule[], floorY: number): void {
    if (this.fresh || root.distanceTo(this.points[0]!) > TELEPORT_DISTANCE) {
      this.points.forEach((p, i) => (i === 0 ? p.copy(root) : p.copy(this.points[i - 1]!).addScaledVector(restOf(rest, i), this.link)));
      this.previous.forEach((p, i) => p.copy(this.points[i]!));
      this.fresh = false;
    }
    this.accumulator = Math.min(this.accumulator + dt, STEP * MAX_STEPS);
    while (this.accumulator >= STEP) {
      this.accumulator -= STEP;
      this.step(root, rest, colliders, floorY);
    }
    this.points[0]!.copy(root);
  }

  private step(root: THREE.Vector3, rest: THREE.Vector3 | readonly THREE.Vector3[], colliders: readonly Capsule[], floorY: number): void {
    const { gravity = 9, damping = 0.94, stiffness = 0.12 } = this.options;
    for (let i = 1; i < this.points.length; i++) {
      const p = this.points[i]!;
      const q = this.previous[i]!;
      tmp.subVectors(p, q).multiplyScalar(damping);
      q.copy(p);
      p.add(tmp);
      p.y -= gravity * STEP * STEP;
      const falloff = stiffness * (1 - i / this.points.length) ** 2;
      if (falloff > 0) p.lerp(tmp.copy(this.points[i - 1]!).addScaledVector(restOf(rest, i), this.link), falloff);
    }
    this.points[0]!.copy(root);
    for (let iteration = 0; iteration < 3; iteration++) {
      for (let i = 1; i < this.points.length; i++) {
        const a = this.points[i - 1]!;
        const b = this.points[i]!;
        tmp.subVectors(b, a);
        const correction = this.link / Math.max(1e-5, tmp.length());
        b.copy(a).addScaledVector(tmp, correction);
        for (const capsule of colliders) pushOut(b, capsule);
        b.y = Math.max(b.y, floorY + 0.015);
      }
    }
  }
}

/** Flat ribbon following a chain; its width runs along `side`. */
export class Ribbon {
  readonly mesh: THREE.Mesh;
  private readonly position: THREE.BufferAttribute;

  constructor(
    private readonly chain: Chain,
    material: THREE.Material,
    private readonly width: (t: number) => number,
  ) {
    const rows = chain.points.length;
    const geometry = new THREE.BufferGeometry();
    this.position = new THREE.BufferAttribute(new Float32Array(rows * 9), 3);
    const uv: number[] = [];
    const index: number[] = [];
    for (let i = 0; i < rows; i++) {
      const v = 1 - i / (rows - 1);
      uv.push(0, v, 0.5, v, 1, v);
      if (i === rows - 1) continue;
      const a = i * 3;
      for (const j of [0, 1]) index.push(a + j, a + j + 3, a + j + 1, a + j + 1, a + j + 3, a + j + 4);
    }
    geometry.setAttribute('position', this.position);
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geometry.setIndex(index);
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
  }

  sync(side: THREE.Vector3, bulge: THREE.Vector3): void {
    const { points } = this.chain;
    points.forEach((p, i) => {
      const t = i / (points.length - 1);
      const w = this.width(t) / 2;
      this.position.setXYZ(i * 3, p.x - side.x * w, p.y - side.y * w, p.z - side.z * w);
      // A slightly raised centre line catches light like a soft fold.
      this.position.setXYZ(i * 3 + 1, p.x + bulge.x * w * 0.22, p.y + bulge.y * w * 0.22, p.z + bulge.z * w * 0.22);
      this.position.setXYZ(i * 3 + 2, p.x + side.x * w, p.y + side.y * w, p.z + side.z * w);
    });
    this.position.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }
}

export interface LockSpec {
  offset: [number, number];
  radius: number;
  /** Fraction of the tail this lock covers. */
  length: number;
  wave: number;
  phase: number;
}

const RING = 6;
const LOCK_ROWS = 26;

/** Ponytail: several tapered locks following one chain. */
export class HairTail {
  readonly mesh: THREE.Mesh;
  private readonly position: THREE.BufferAttribute;
  private readonly normal: THREE.BufferAttribute;
  private readonly curve: THREE.CatmullRomCurve3;

  constructor(
    chain: Chain,
    material: THREE.Material,
    private readonly locks: readonly LockSpec[],
  ) {
    this.curve = new THREE.CatmullRomCurve3(chain.points);
    const stride = RING + 1;
    const vertices = locks.length * (LOCK_ROWS + 1) * stride;
    this.position = new THREE.BufferAttribute(new Float32Array(vertices * 3), 3);
    this.normal = new THREE.BufferAttribute(new Float32Array(vertices * 3), 3);
    const uv: number[] = [];
    const index: number[] = [];
    locks.forEach((_, l) => {
      const base = l * (LOCK_ROWS + 1) * stride;
      for (let i = 0; i <= LOCK_ROWS; i++) {
        for (let j = 0; j <= RING; j++) {
          uv.push(j / RING + l * 0.17, 1 - i / LOCK_ROWS);
          if (i === LOCK_ROWS || j === RING) continue;
          const a = base + i * stride + j;
          index.push(a, a + 1, a + stride, a + 1, a + stride + 1, a + stride);
        }
      }
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', this.position);
    geometry.setAttribute('normal', this.normal);
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geometry.setIndex(index);
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
  }

  private readonly point = new THREE.Vector3();
  private readonly tangent = new THREE.Vector3();
  private readonly u = new THREE.Vector3();
  private readonly v = new THREE.Vector3();

  sync(side: THREE.Vector3): void {
    const { point, tangent, u, v } = this;
    let id = 0;
    for (const lock of this.locks) {
      for (let i = 0; i <= LOCK_ROWS; i++) {
        const t = i / LOCK_ROWS;
        const along = t * lock.length;
        this.curve.getPoint(along, point);
        this.curve.getTangent(along, tangent);
        u.copy(side).addScaledVector(tangent, -side.dot(tangent)).normalize();
        v.crossVectors(tangent, u);
        // Gathered at the tie, fullest past the middle; curls wind around the bundle.
        const spread = 0.4 + Math.sin(Math.min(1, t * 1.4) * Math.PI * 0.5) * 0.6;
        const curl = t * 13 + lock.phase;
        const swirl = lock.wave * Math.min(1, t * 2);
        point
          .addScaledVector(u, lock.offset[0] * spread + Math.sin(curl) * swirl)
          .addScaledVector(v, lock.offset[1] * spread + Math.cos(curl) * swirl);
        const radius = lock.radius * Math.max(0.04, Math.sin(Math.PI * (0.24 + t * 0.76)) ** 0.75);
        for (let j = 0; j <= RING; j++) {
          const a = (j / RING) * Math.PI * 2;
          const [cu, cv] = [Math.cos(a), Math.sin(a)];
          this.normal.setXYZ(id, u.x * cu + v.x * cv, u.y * cu + v.y * cv, u.z * cu + v.z * cv);
          const [ru, rv] = [cu * radius, cv * radius * 0.75];
          this.position.setXYZ(id++, point.x + u.x * ru + v.x * rv, point.y + u.y * ru + v.y * rv, point.z + u.z * ru + v.z * rv);
        }
      }
    }
    this.position.needsUpdate = true;
    this.normal.needsUpdate = true;
  }
}
