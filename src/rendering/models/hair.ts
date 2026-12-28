/** Hair geometry: skull cap, layered bangs and the specs of the simulated tail. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createRng } from '../../core/rng';
import type { LockSpec } from './dynamics';
import { headSurface, HEAD_CENTER_Y } from './headParts';
import { strand } from './loft';
import type { Appearance } from './outfits';

type HairStyle = Appearance['hair']['style'];
type Point = readonly [number, number, number];

/** Skull-hugging hair, cut away around the face. */
export function hairCapGeometry(): THREE.BufferGeometry {
  const sphere = new THREE.SphereGeometry(1, 72, 52);
  const position = sphere.getAttribute('position') as THREE.BufferAttribute;
  const uv = sphere.getAttribute('uv') as THREE.BufferAttribute;
  const source = sphere.getIndex()!;
  const p = new THREE.Vector3();
  const isHair: boolean[] = [];
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i);
    const hairline = 0.56 - 0.42 * p.x ** 2;
    const onFace = p.z > 0.12 && p.y < hairline;
    const underEar = p.z > -0.35 && p.y < -0.12;
    isHair.push(!onFace && !underEar && p.y > -0.72);
    const s = headSurface(p);
    const lift = 1.06 + 0.055 * Math.max(0, p.y) + 0.045 * Math.max(0, -p.z);
    position.setXYZ(i, s.x * lift, (s.y - HEAD_CENTER_Y) * lift + HEAD_CENTER_Y, s.z * lift);
    uv.setXY(i, uv.getX(i) * 9, uv.getY(i));
  }
  const index: number[] = [];
  for (let i = 0; i < source.count; i += 3) {
    const tri = [source.getX(i), source.getX(i + 1), source.getX(i + 2)];
    if (tri.every((v) => isHair[v])) index.push(...tri);
  }
  sphere.setIndex(index);
  sphere.computeVertexNormals();
  return sphere;
}

/** Key locks from the parting to the temple; the finer strands are blended between them. */
const GUIDES: Readonly<Record<HairStyle, readonly (readonly Point[])[]>> = {
  straight: [
    [[0.001, 0.2, 0.03], [0.004, 0.192, 0.072], [0.008, 0.166, 0.094], [0.01, 0.136, 0.0965]],
    [[0.006, 0.201, 0.028], [0.022, 0.188, 0.076], [0.034, 0.158, 0.093], [0.04, 0.12, 0.089]],
    [[0.014, 0.2, 0.024], [0.042, 0.182, 0.07], [0.058, 0.142, 0.077], [0.064, 0.096, 0.069]],
    [[0.024, 0.197, 0.014], [0.062, 0.168, 0.048], [0.077, 0.115, 0.05], [0.078, 0.06, 0.043]],
    [[0.03, 0.194, 0.0], [0.072, 0.158, 0.022], [0.084, 0.1, 0.024], [0.081, 0.035, 0.026]],
  ],
  wavy: [
    [[-0.012, 0.202, 0.026], [0.004, 0.2, 0.072], [0.03, 0.184, 0.092], [0.052, 0.15, 0.082]],
    [[0.0, 0.203, 0.024], [0.028, 0.198, 0.07], [0.058, 0.17, 0.076], [0.074, 0.122, 0.063]],
    [[0.014, 0.202, 0.018], [0.05, 0.19, 0.056], [0.077, 0.146, 0.055], [0.083, 0.09, 0.047]],
    [[0.024, 0.198, 0.008], [0.068, 0.17, 0.032], [0.088, 0.112, 0.032], [0.082, 0.05, 0.038]],
    [[0.03, 0.194, -0.006], [0.076, 0.156, 0.01], [0.09, 0.09, 0.014], [0.086, 0.03, 0.026]],
  ],
};
const STRANDS_PER_SIDE = 30;

function blend(guides: readonly (readonly Point[])[], at: number): THREE.Vector3[] {
  const i = Math.min(guides.length - 2, Math.floor(at));
  const t = at - i;
  return guides[i]!.map((a, k) => new THREE.Vector3(...a).lerp(new THREE.Vector3(...guides[i + 1]![k]!), t));
}

/** Bangs built from many overlapping fine locks in two layers. */
export function fringeGeometry(style: HairStyle): THREE.BufferGeometry {
  const rng = createRng(style === 'wavy' ? 17 : 5);
  const guides = GUIDES[style];
  const isWavy = style === 'wavy';
  const locks: THREE.BufferGeometry[] = [];
  for (const side of [1, -1]) {
    for (let i = 0; i < STRANDS_PER_SIDE; i++) {
      const isUnder = i % 3 === 0;
      const points = blend(guides, ((i + rng.next() * 0.8) / STRANDS_PER_SIDE) * (guides.length - 1));
      const cut = rng.range(0.78, 1.1);
      const swayX = rng.range(-0.006, 0.006);
      const swayZ = rng.range(-0.002, 0.004);
      const root = points[0]!.clone();
      points.forEach((p, k) => {
        const t = k / (points.length - 1);
        if (k === points.length - 1) p.lerpVectors(points[k - 1]!, p, cut);
        p.x += swayX * t + (isWavy ? Math.sin(t * 5 + i) * 0.004 * t : 0);
        p.z += swayZ * t;
        // Under-layer hugs the head, the top layer has some lift.
        if (isUnder) p.lerp(root.clone().setY(HEAD_CENTER_Y), 0.03);
        p.x *= side;
      });
      locks.push(strand(points, rng.range(0.0065, 0.0125) * (isUnder ? 1.25 : 1), 0.4, 0.03));
    }
  }
  const merged = mergeGeometries(locks);
  if (!merged) throw new Error('Could not merge hair strands');
  for (const lock of locks) lock.dispose();
  return merged;
}

/** Locks of the ponytail: a sunflower spread, so they fill a round bundle evenly. */
export function tailLocks(style: HairStyle): LockSpec[] {
  const rng = createRng(style === 'wavy' ? 23 : 11);
  const isWavy = style === 'wavy';
  const count = isWavy ? 24 : 16;
  return Array.from({ length: count }, (_, i) => {
    const r = Math.sqrt((i + 0.3) / count) * (isWavy ? 0.05 : 0.031);
    const a = i * 2.39996;
    return {
      offset: [Math.cos(a) * r, Math.sin(a) * r * 0.85],
      radius: isWavy ? rng.range(0.011, 0.017) : rng.range(0.01, 0.015),
      length: rng.range(0.74, 1),
      wave: isWavy ? rng.range(0.008, 0.016) : rng.range(0.002, 0.006),
      phase: rng.next() * 6.3,
    };
  });
}

/** Where the loose lock in front of each ear starts, on the character's left. */
export const SIDE_LOCK: Readonly<Record<HairStyle, { anchor: Point; length: number; radius: number; wave: number }>> = {
  straight: { anchor: [0.08, 0.098, 0.034], length: 0.21, radius: 0.0105, wave: 0.001 },
  wavy: { anchor: [0.086, 0.085, 0.028], length: 0.16, radius: 0.0115, wave: 0.009 },
};
