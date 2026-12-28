/** Reusable shrine props: railings, lanterns, roofs, trees. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Rng } from '../../core/rng';
import type { StageMaterials } from './materials';

export function mesh(geometry: THREE.BufferGeometry, material: THREE.Material, shadow = true): THREE.Mesh {
  const m = new THREE.Mesh(geometry, material);
  m.castShadow = shadow;
  m.receiveShadow = true;
  return m;
}

export const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0): THREE.BufferGeometry =>
  new THREE.BoxGeometry(w, h, d).translate(x, y, z);

export function merged(parts: THREE.BufferGeometry[], material: THREE.Material, shadow = true): THREE.Mesh {
  const geometry = mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)));
  if (!geometry) throw new Error('Could not merge stage geometry');
  for (const part of parts) part.dispose();
  return mesh(geometry, material, shadow);
}

const GIBOSHI = [
  [0.085, 0], [0.085, 0.05], [0.07, 0.06], [0.07, 0.13], [0.085, 0.14], [0.085, 0.17], [0.045, 0.19],
  [0.085, 0.25], [0.08, 0.3], [0.045, 0.345], [0.01, 0.39], [0, 0.4],
].map(([x, y]) => new THREE.Vector2(x, y));

export const RAIL_HEIGHT = 0.9;

/** One railing bay of `length` along X, centred on the origin. Posts belong to the bay's left end. */
export function railingBay(length: number, materials: StageMaterials, endPost: boolean): THREE.Group {
  const group = new THREE.Group();
  const posts = endPost ? [-length / 2, length / 2] : [-length / 2];
  const wood = [
    new THREE.CylinderGeometry(0.05, 0.05, length, 10).rotateZ(Math.PI / 2).translate(0, RAIL_HEIGHT, 0),
    box(length, 0.07, 0.07, 0, 0.56, 0),
    box(length, 0.1, 0.1, 0, 0.14, 0),
    ...[-0.25, 0.25].map((x) => box(0.08, 0.32, 0.07, x * length, 0.72, 0)),
    ...[-0.25, 0.25].map((x) => box(0.08, 0.38, 0.07, x * length, 0.35, 0)),
    ...posts.map((x) => new THREE.CylinderGeometry(0.085, 0.09, 1.02, 14).translate(x, 0.51, 0)),
  ];
  group.add(merged(wood, materials.wood));
  group.add(merged(posts.map((x) => new THREE.LatheGeometry(GIBOSHI, 16).translate(x, 1.0, 0)), materials.brass));
  return group;
}

export function stoneLantern(materials: StageMaterials): THREE.Group {
  const group = new THREE.Group();
  const body = [
    new THREE.CylinderGeometry(0.36, 0.42, 0.16, 6).translate(0, 0.08, 0),
    new THREE.CylinderGeometry(0.24, 0.32, 0.12, 12).translate(0, 0.22, 0),
    new THREE.CylinderGeometry(0.13, 0.17, 0.72, 14).translate(0, 0.62, 0),
    new THREE.CylinderGeometry(0.33, 0.18, 0.16, 6).translate(0, 1.04, 0),
    ...[0, 1, 2, 3, 4, 5].map((i) => {
      const a = (i / 6) * Math.PI * 2;
      return box(0.07, 0.34, 0.07, Math.cos(a) * 0.22, 1.29, Math.sin(a) * 0.22);
    }),
    new THREE.CylinderGeometry(0.1, 0.5, 0.24, 6).translate(0, 1.58, 0),
    new THREE.CylinderGeometry(0.5, 0.46, 0.05, 6).translate(0, 1.45, 0),
    new THREE.SphereGeometry(0.1, 12, 10).scale(1, 1.25, 1).translate(0, 1.78, 0),
  ];
  group.add(merged(body, materials.stone));
  const flame = mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.3, 6), materials.lanternFlame, false);
  flame.position.y = 1.29;
  group.add(flame);
  return group;
}

const LANTERN_PROFILE = [
  [0.09, -0.26], [0.15, -0.22], [0.195, -0.12], [0.205, 0], [0.195, 0.12], [0.15, 0.22], [0.09, 0.26],
].map(([x, y]) => new THREE.Vector2(x, y));

/** The parts of a hanging paper lantern; origin at the top of its cord. */
function lanternParts(cord: number): { paper: THREE.BufferGeometry[]; trim: THREE.BufferGeometry[]; tassel: THREE.BufferGeometry[] } {
  return {
    paper: [new THREE.LatheGeometry(LANTERN_PROFILE, 20).translate(0, -cord - 0.27, 0)],
    trim: [
      new THREE.CylinderGeometry(0.1, 0.1, 0.05, 14).translate(0, -cord, 0),
      new THREE.CylinderGeometry(0.1, 0.1, 0.05, 14).translate(0, -cord - 0.54, 0),
      new THREE.CylinderGeometry(0.008, 0.008, cord, 5).translate(0, -cord / 2, 0),
    ],
    tassel: [new THREE.CylinderGeometry(0.012, 0.022, 0.22, 6).translate(0, -cord - 0.68, 0)],
  };
}

/** Many motionless lanterns in three draw calls, for the background. */
export function lanternCluster(materials: StageMaterials, places: readonly THREE.Vector3[], cord: number, scale: number): THREE.Group {
  const all = places.map((at) => {
    const parts = lanternParts(cord);
    for (const part of [...parts.paper, ...parts.trim, ...parts.tassel]) part.scale(scale, scale, scale).translate(at.x, at.y, at.z);
    return parts;
  });
  return new THREE.Group().add(
    merged(all.flatMap((p) => p.paper), materials.paper, false),
    merged(all.flatMap((p) => p.trim), materials.blackTrim, false),
    merged(all.flatMap((p) => p.tassel), materials.tassel, false),
  );
}

/** Hanging paper lantern; origin at the top of its cord. */
export function paperLantern(materials: StageMaterials, cord = 0.5): THREE.Group {
  const { paper, trim, tassel } = lanternParts(cord);
  return new THREE.Group().add(merged(paper, materials.paper, false), merged(trim, materials.blackTrim, false), merged(tassel, materials.tassel, false));
}

export interface RoofSpec {
  /** Ridge length along X (0 gives a pyramid). */
  ridge: number;
  width: number;
  depth: number;
  height: number;
  /** How much the corners sweep up. */
  upturn?: number;
}

/** Hipped roof with concave slopes and upturned corners; the eaves lie at y = 0. */
export function curvedRoof(spec: RoofSpec, materials: StageMaterials): THREE.Mesh {
  const { ridge, width, depth, height, upturn = 0.35 } = spec;
  const columns = 16;
  const rows = 8;
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const face = (top: [THREE.Vector2, THREE.Vector2], eave: [THREE.Vector2, THREE.Vector2]): void => {
    const start = position.length / 3;
    const span = eave[0].distanceTo(eave[1]);
    for (let r = 0; r <= rows; r++) {
      const t = r / rows;
      for (let c = 0; c <= columns; c++) {
        const u = c / columns;
        const a = top[0].clone().lerp(top[1], u);
        const b = eave[0].clone().lerp(eave[1], u);
        const p = a.lerp(b, t);
        const corner = Math.abs(u * 2 - 1) ** 4 * t ** 3 * upturn;
        position.push(p.x, height * (1 - t) ** 1.55 + corner, p.y);
        uv.push(u * span * 0.55, t * 1.5);
        if (r === rows || c === columns) continue;
        const i = start + r * (columns + 1) + c;
        index.push(i, i + columns + 1, i + 1, i + 1, i + columns + 1, i + columns + 2);
      }
    }
  };
  const v = (x: number, z: number): THREE.Vector2 => new THREE.Vector2(x, z);
  const [w, d, r] = [width / 2, depth / 2, ridge / 2];
  face([v(-r, 0), v(r, 0)], [v(-w, d), v(w, d)]);
  face([v(r, 0), v(-r, 0)], [v(w, -d), v(-w, -d)]);
  face([v(r, 0), v(r, 0)], [v(w, d), v(w, -d)]);
  face([v(-r, 0), v(-r, 0)], [v(-w, -d), v(-w, d)]);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return mesh(geometry, materials.roof);
}

/** Five-storey pagoda standing on y = 0. */
export function pagoda(materials: StageMaterials): THREE.Group {
  const group = new THREE.Group();
  let y = 0;
  const wood: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 5; i++) {
    const w = 8.4 - i * 0.95;
    const h = i === 0 ? 4 : 2.7;
    const wall = mesh(new THREE.BoxGeometry(w, h, w), i % 2 ? materials.litLattice : materials.lattice);
    wall.position.y = y + h / 2;
    group.add(wall);
    for (const s of [-1, -0.33, 0.33, 1]) {
      for (const [x, z] of [[s, 1], [s, -1], [1, s], [-1, s]] as const) {
        wood.push(box(0.32, h, 0.32, (x * w) / 2, y + h / 2, (z * w) / 2));
      }
    }
    wood.push(box(w + 1.7, 0.16, w + 1.7, 0, y + 0.1, 0), box(w + 1.2, 0.34, w + 1.2, 0, y + h - 0.1, 0));
    const roof = curvedRoof({ ridge: 0.4, width: w + 5.4, depth: w + 5.4, height: 2, upturn: 0.85 }, materials);
    roof.position.y = y + h - 0.1;
    group.add(roof);
    y += h + 1.25;
  }
  wood.push(new THREE.CylinderGeometry(0.1, 0.16, 6.5, 8).translate(0, y + 3, 0));
  for (let i = 0; i < 8; i++) wood.push(new THREE.TorusGeometry(0.55 - i * 0.045, 0.09, 6, 18).rotateX(Math.PI / 2).translate(0, y + 1.7 + i * 0.5, 0));
  group.add(merged(wood, materials.darkWood));
  return group;
}

/** Main hall with a glowing interior. */
export function mainHall(materials: StageMaterials, width: number, depth: number): THREE.Group {
  const group = new THREE.Group();
  const front = mesh(new THREE.BoxGeometry(width, 3.4, depth), materials.litLattice);
  front.position.y = 2.3;
  const wood = [box(width + 2.4, 0.6, depth + 2.4, 0, 0.3, 0), box(width + 1.6, 0.3, depth + 1.6, 0, 4, 0)];
  const count = Math.round(width / 2.2);
  for (let i = 0; i <= count; i++) {
    for (const z of [-1, 1]) wood.push(new THREE.CylinderGeometry(0.17, 0.17, 3.6, 10).translate(-width / 2 - 0.6 + ((width + 1.2) * i) / count, 2.3, z * (depth / 2 + 0.7)));
  }
  const roof = curvedRoof({ ridge: width * 0.55, width: width + 5, depth: depth + 5, height: 3.8, upturn: 0.6 }, materials);
  roof.position.y = 4;
  group.add(front, merged(wood, materials.darkWood), roof);
  return group;
}

export function sakuraTree(materials: StageMaterials, rng: Rng, scale: number): THREE.Group {
  const group = new THREE.Group();
  const bark: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(0.16, 0.3, 2.4, 8).translate(0, 1.2, 0)];
  const clumps: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + rng.next();
    const r = rng.range(1, 1.8);
    const h = rng.range(2.9, 4.2);
    const branch = new THREE.CylinderGeometry(0.05, 0.11, Math.hypot(r, h - 2.1), 6);
    branch.rotateX(Math.atan2(r, h - 2.1)).rotateY(Math.PI / 2 - a).translate((Math.cos(a) * r) / 2, (h + 2.1) / 2, (Math.sin(a) * r) / 2);
    bark.push(branch);
    for (let n = 0; n < 26; n++) {
      const size = rng.range(0.7, 1.35);
      const card = new THREE.PlaneGeometry(size, size);
      card.rotateZ(rng.next() * 6).rotateX(rng.range(-1.2, 1.2)).rotateY(rng.next() * 6);
      card.translate(Math.cos(a) * r + rng.range(-1, 1), h + rng.range(-0.65, 0.75), Math.sin(a) * r + rng.range(-1, 1));
      // Light the canopy as one rounded volume instead of as flat cards.
      const p = card.getAttribute('position') as THREE.BufferAttribute;
      const normal = card.getAttribute('normal') as THREE.BufferAttribute;
      const out = new THREE.Vector3();
      for (let k = 0; k < p.count; k++) {
        out.fromBufferAttribute(p, k).sub(new THREE.Vector3(0, 2.6, 0)).normalize();
        normal.setXYZ(k, out.x, out.y, out.z);
      }
      clumps.push(card);
    }
  }
  group.add(merged(bark, materials.bark), merged(clumps, materials.blossom));
  group.scale.setScalar(scale);
  return group;
}
