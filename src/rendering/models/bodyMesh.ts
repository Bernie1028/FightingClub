/** Skinned body and the garments cut from its surface. */
import * as THREE from 'three';
import { smoothstep, torsoWeights } from './bodyProfiles';
import { ARM_ANGLE, type BodyField, type BodyShape, createBodyField, LEG_ANGLE } from './bodyField';
import { BODY, BONES, type BoneName, boneIndex, type JointSet } from './skeleton';
import { extractSurface } from './surfaceNets';

const CELL = 0.0105;
const BOUNDS = { min: [-0.68, 0.02, -0.19], max: [0.68, 1.56, 0.19] } as const;

type Side = 'L' | 'R';
const SIDES = [['L', 1], ['R', -1]] as const;
/** Extra bones that spread bend and twist across the shoulder and hip instead of pinching. */
const HELPERS = ['clavicleL', 'deltoidL', 'armTwistL', 'hipL', 'clavicleR', 'deltoidR', 'armTwistR', 'hipR'] as const;
type HelperName = (typeof HELPERS)[number];
const helperIndex = (name: HelperName): number => BONES.length + HELPERS.indexOf(name);

// --- skinning --------------------------------------------------------------

type Influence = readonly [bone: number, weight: number];

/** Two neighbouring bones from a list of (distance, bone) knots. */
function alongLimb(knots: readonly (readonly [number, number])[], s: number): Influence[] {
  if (s <= knots[0]![0]) return [[knots[0]![1], 1]];
  for (let i = 1; i < knots.length; i++) {
    const [to, bone] = knots[i]!;
    if (s > to) continue;
    const [from, previous] = knots[i - 1]!;
    const t = smoothstep(from, to, s);
    return bone === previous ? [[bone, 1]] : [[previous, 1 - t], [bone, t]];
  }
  return [[knots[knots.length - 1]![1], 1]];
}

function influences(body: BodyField, x: number, y: number, z: number): Influence[] {
  const side: Side = x >= 0 ? 'L' : 'R';
  const torso = body.torso(x, y, z);
  const armPoint = body.armPoint(x, y, z);
  const legPoint = body.legPoint(x, y, z);
  const arm = y > 0.8 ? smoothstep(-0.03, 0.05, torso - body.arm(armPoint)) : 0;
  const leg = y < 1.1 ? smoothstep(-0.02, 0.055, torso - body.leg(legPoint)) : 0;
  const armKnots = [
    [-0.02, helperIndex(`clavicle${side}`)],
    [0.05, helperIndex(`deltoid${side}`)],
    [0.13, helperIndex(`armTwist${side}`)],
    [0.21, boneIndex(`upperArm${side}`)],
    [BODY.upperArm - 0.045, boneIndex(`upperArm${side}`)],
    [BODY.upperArm + 0.045, boneIndex(`foreArm${side}`)],
  ] as const;
  const legKnots = [
    [-0.02, helperIndex(`hip${side}`)],
    [0.1, boneIndex(`thigh${side}`)],
    [BODY.thigh - 0.055, boneIndex(`thigh${side}`)],
    [BODY.thigh + 0.055, boneIndex(`shin${side}`)],
  ] as const;
  const [a, b, wb] = torsoWeights(y);
  const limb = arm > leg ? alongLimb(armKnots, armPoint.s) : alongLimb(legKnots, legPoint.s);
  const share = Math.max(arm, leg);
  return [[a, (1 - wb) * (1 - share)], [b, wb * (1 - share)], ...limb.map(([bone, w]) => [bone, w * share] as const)];
}

// --- mesh ------------------------------------------------------------------

export interface BodyMesh {
  body: BodyField;
  positions: number[];
  normals: number[];
  index: number[];
}

export function createBodyMesh(shape: BodyShape): BodyMesh {
  const body = createBodyField(shape);
  return { body, ...extractSurface(body.field, BOUNDS.min, BOUNDS.max, CELL) };
}

function withSkin(geometry: THREE.BufferGeometry, body: BodyField, positions: readonly number[]): THREE.BufferGeometry {
  const count = positions.length / 3;
  const skinIndex = new Uint16Array(count * 4);
  const skinWeight = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    influences(body, positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!).forEach(([bone, weight], j) => {
      skinIndex[i * 4 + j] = bone;
      skinWeight[i * 4 + j] = weight;
    });
  }
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(skinIndex, 4));
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeight, 4));
  return geometry;
}

const OCCLUSION_REACH = 0.035;

/** Warm shading in creases: the field value a little above the skin says how open the spot is. */
function skinColors({ body, positions, normals }: BodyMesh): Float32Array {
  const colors = new Float32Array(positions.length);
  for (let i = 0; i < positions.length; i += 3) {
    const [x, y, z] = [positions[i]!, positions[i + 1]!, positions[i + 2]!];
    const [nx, ny, nz] = [normals[i]!, normals[i + 1]!, normals[i + 2]!];
    const r = OCCLUSION_REACH;
    const open = smoothstep(0.1, 0.95, body.field(x + nx * r, y + ny * r, z + nz * r) / r);
    const limb = body.legPoint(x, y, z);
    const knee = Math.exp(-(((limb.s - 0.425) / 0.035) ** 2)) * smoothstep(0.02, 0.05, z);
    const elbow = body.armPoint(x, y, z);
    const flush = (knee + Math.exp(-(((elbow.s - 0.272) / 0.025) ** 2)) * smoothstep(-0.01, -0.035, z)) * 0.12;
    const navel = Math.exp(-((x / 0.0065) ** 2) - ((y - 1.045) / 0.011) ** 2) * (z > 0 ? 0.6 : 0);
    const dark = (1 - open) * 0.5 + navel;
    colors[i] = 1 - dark * 0.55;
    colors[i + 1] = 1 - dark * 0.8 - flush;
    colors[i + 2] = 1 - dark * 0.85 - flush * 1.15;
  }
  return colors;
}

export function skinGeometry(mesh: BodyMesh): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(mesh.positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(mesh.normals, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(skinColors(mesh), 3));
  geometry.setIndex(mesh.index);
  return withSkin(geometry, mesh.body, mesh.positions);
}

// --- garments --------------------------------------------------------------

export interface GarmentCut {
  /** The garment covers the body where this is positive; the hem follows its zero line. */
  covers(body: BodyField, x: number, y: number, z: number): number;
  v(body: BodyField, x: number, y: number, z: number): number;
  thickness: number;
}

/** Trim triangles along the zero line of `covers`, so hems are clean curves instead of steps. */
function clip(mesh: BodyMesh, cut: GarmentCut): { positions: number[]; normals: number[]; index: number[] } {
  const { positions, normals, index, body } = mesh;
  const value = Float32Array.from({ length: positions.length / 3 }, (_, i) => cut.covers(body, positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!));
  const out = { positions: [] as number[], normals: [] as number[], index: [] as number[] };
  const kept = new Map<string, number>();
  const add = (key: string, a: number, b: number, t: number): number => {
    const known = kept.get(key);
    if (known !== undefined) return known;
    const id = out.positions.length / 3;
    const mix = (source: readonly number[], axis: number): number => source[a * 3 + axis]! * (1 - t) + source[b * 3 + axis]! * t;
    const n = [mix(normals, 0), mix(normals, 1), mix(normals, 2)];
    const length = Math.hypot(...n) || 1;
    for (let axis = 0; axis < 3; axis++) {
      const unit = n[axis]! / length;
      out.normals.push(unit);
      out.positions.push(mix(positions, axis) + unit * cut.thickness);
    }
    kept.set(key, id);
    return id;
  };
  for (let i = 0; i < index.length; i += 3) {
    const tri = [index[i]!, index[i + 1]!, index[i + 2]!];
    if (tri.every((v) => value[v]! <= 0)) continue;
    const polygon: number[] = [];
    tri.forEach((a, k) => {
      const b = tri[(k + 1) % 3]!;
      const [va, vb] = [value[a]!, value[b]!];
      if (va > 0) polygon.push(add(`${a}`, a, a, 0));
      if (va > 0 !== vb > 0) polygon.push(a < b ? add(`${a}-${b}`, a, b, va / (va - vb)) : add(`${b}-${a}`, b, a, vb / (vb - va)));
    });
    for (let k = 2; k < polygon.length; k++) out.index.push(polygon[0]!, polygon[k - 1]!, polygon[k]!);
  }
  return out;
}

export function garmentGeometry(mesh: BodyMesh, cut: GarmentCut): THREE.BufferGeometry {
  const { positions, normals, index } = clip(mesh, cut);
  const uv: number[] = [];
  for (let i = 0; i < positions.length; i += 3) {
    const [x, y, z] = [positions[i]!, positions[i + 1]!, positions[i + 2]!];
    uv.push(mesh.body.torsoU(x, y, z), cut.v(mesh.body, x, y, z));
  }
  // u jumps from 1 to 0 down the back: give triangles crossing it their own vertices.
  const wrapped = new Map<number, number>();
  const wrap = (v: number): number => {
    const known = wrapped.get(v);
    if (known !== undefined) return known;
    const id = positions.length / 3;
    for (let axis = 0; axis < 3; axis++) {
      positions.push(positions[v * 3 + axis]!);
      normals.push(normals[v * 3 + axis]!);
    }
    uv.push(uv[v * 2]! + 1, uv[v * 2 + 1]!);
    wrapped.set(v, id);
    return id;
  };
  for (let i = 0; i < index.length; i += 3) {
    const us = [0, 1, 2].map((k) => uv[index[i + k]! * 2]!);
    if (Math.max(...us) - Math.min(...us) < 0.5) continue;
    us.forEach((u, k) => {
      if (u < 0.5) index[i + k] = wrap(index[i + k]!);
    });
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  return withSkin(geometry, mesh.body, positions);
}

/** Cut in from the shoulder, where the cloth no longer follows the arm. */
const ARMHOLE = -0.014;

/** Positive on the torso side of the armhole seam. */
const insideArmhole = (body: BodyField, x: number, y: number, z: number): number =>
  ARMHOLE - (body.torso(x, y, z) - body.arm(body.armPoint(x, y, z)));

/** Bodice between two heights, open at the armholes. */
export function topCut([from, to]: readonly [number, number], thickness: number): GarmentCut {
  return {
    thickness,
    covers: (body, x, y, z) => Math.min(y - from, to - y, insideArmhole(body, x, y, z)),
    v: (_body, _x, y) => (y - from) / (to - from),
  };
}

const PIPING_WIDTH = 0.007;

/** Narrow binding that follows the armhole seam of `topCut`. */
export function pipingCut([from, to]: readonly [number, number], thickness: number): GarmentCut {
  return {
    thickness,
    covers: (body, x, y, z) => {
      const inside = insideArmhole(body, x, y, z);
      return Math.min(y - from, to - y, inside + 0.002, PIPING_WIDTH - inside);
    },
    v: () => 0.5,
  };
}

const HIP_LINE = 0.4;

/** Shorts: v runs 0 (leg hem) to 0.4 (hip joint) to 1 (waist). */
export function shortsCut(waist: number, legLength: number, thickness: number): GarmentCut {
  const along = (body: BodyField, x: number, y: number, z: number): number => body.legPoint(x, y, z).s;
  return {
    thickness,
    // The last term keeps the lowered hands, which hang at hip height, out of the cut.
    covers: (body, x, y, z) =>
      Math.min(waist - y, legLength - along(body, x, y, z), 0.05 - Math.min(body.torso(x, y, z), body.leg(body.legPoint(x, y, z)))),
    v: (body, x, y, z) => {
      const s = along(body, x, y, z);
      return s > 0 ? HIP_LINE * (1 - s / legLength) : HIP_LINE + ((1 - HIP_LINE) * Math.min(1, -s / (waist - BODY.hipJointY)));
    },
  };
}

/** Waist sash or belt. */
export function bandCut(from: number, to: number, thickness: number): GarmentCut {
  return {
    thickness,
    covers: (body, x, y, z) => Math.min(y - from, to - y, 0.03 - (body.torso(x, y, z) - body.arm(body.armPoint(x, y, z)))),
    v: (_body, _x, y) => (y - from) / (to - from),
  };
}

// --- rig -------------------------------------------------------------------

const IDENTITY = new THREE.Quaternion();
const DOWN = new THREE.Vector3(0, -1, 0);
const Z = new THREE.Vector3(0, 0, 1);

/** Skeleton for A-pose meshes: the regular bones plus the helpers. */
export class BodyRig {
  readonly skeleton: THREE.Skeleton;
  private readonly helpers: Record<HelperName, THREE.Bone>;
  private readonly rest = SIDES.map(([side, sign]) => ({
    side,
    armRest: new THREE.Quaternion().setFromAxisAngle(Z, sign * ARM_ANGLE),
    armRestInverse: new THREE.Quaternion().setFromAxisAngle(Z, -sign * ARM_ANGLE),
    armDirection: DOWN.clone().applyAxisAngle(Z, sign * ARM_ANGLE),
    legRestInverse: new THREE.Quaternion().setFromAxisAngle(Z, -sign * LEG_ANGLE),
  }));
  private readonly inverse = new THREE.Quaternion();
  private readonly swing = new THREE.Quaternion();
  private readonly full = new THREE.Quaternion();
  private readonly direction = new THREE.Vector3();

  constructor(bones: Record<BoneName, THREE.Bone>, parent: THREE.Object3D, bind: JointSet) {
    this.helpers = Object.fromEntries(
      HELPERS.map((name) => {
        const bone = new THREE.Bone();
        bone.name = name;
        parent.add(bone);
        return [name, bone];
      }),
    ) as Record<HelperName, THREE.Bone>;
    const inverses = [...BONES.map((name) => bindMatrix(name, bind).invert()), ...HELPERS.map((name) => helperBind(name, bind).invert())];
    this.skeleton = new THREE.Skeleton([...BONES.map((name) => bones[name]), ...HELPERS.map((name) => this.helpers[name])], inverses);
  }

  update(joints: JointSet): void {
    for (const { side, armRestInverse, armDirection, legRestInverse } of this.rest) {
      const { helpers, inverse, swing, full, direction } = this;
      const shoulder = joints[`upperArm${side}`];
      const chest = joints.chest.quaternion;
      inverse.copy(chest).invert();
      direction.copy(DOWN).applyQuaternion(shoulder.quaternion).applyQuaternion(inverse);
      swing.setFromUnitVectors(armDirection, direction);
      const [clavicle, deltoid, twist] = [helpers[`clavicle${side}`], helpers[`deltoid${side}`], helpers[`armTwist${side}`]];
      for (const bone of [clavicle, deltoid, twist]) bone.position.copy(shoulder.position);
      clavicle.quaternion.copy(IDENTITY).slerp(swing, 0.5).premultiply(chest);
      deltoid.quaternion.copy(chest).multiply(swing);
      full.copy(shoulder.quaternion).multiply(armRestInverse);
      twist.quaternion.copy(deltoid.quaternion).slerp(full, 0.5);

      const thigh = joints[`thigh${side}`];
      const hip = helpers[`hip${side}`];
      hip.position.copy(thigh.position);
      full.copy(thigh.quaternion).multiply(legRestInverse);
      hip.quaternion.copy(joints.hips.quaternion).slerp(full, 0.5);
    }
  }

  dispose(): void {
    this.skeleton.dispose();
  }
}

/** Where a joint sits once its limb is swung out into the A-pose. */
function bindMatrix(name: BoneName, bind: JointSet): THREE.Matrix4 {
  const position = bind[name].position.clone();
  const side = name.endsWith('L') ? 1 : name.endsWith('R') ? -1 : 0;
  if (side === 0) return new THREE.Matrix4().makeTranslation(position);
  const isArm = /Arm|hand/.test(name);
  const suffix: Side = side > 0 ? 'L' : 'R';
  const root = (isArm ? bind[`upperArm${suffix}`] : bind[`thigh${suffix}`]).position;
  const rotation = new THREE.Quaternion().setFromAxisAngle(Z, side * (isArm ? ARM_ANGLE : LEG_ANGLE));
  position.sub(root).applyQuaternion(rotation).add(root);
  return new THREE.Matrix4().compose(position, rotation, new THREE.Vector3(1, 1, 1));
}

function helperBind(name: HelperName, bind: JointSet): THREE.Matrix4 {
  const side = name.slice(-1) as Side;
  const joint: BoneName = name.startsWith('hip') ? `thigh${side}` : `upperArm${side}`;
  return new THREE.Matrix4().makeTranslation(bind[joint].position);
}
