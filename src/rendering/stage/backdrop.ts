/** Sky, moon, clouds, mountains, pagoda and trees around the arena. */
import * as THREE from 'three';
import { createRng } from '../../core/rng';
import { moonDisc, softDot } from '../textures';
import type { StageMaterials } from './materials';
import { mainHall, pagoda, paperLantern, sakuraTree } from './props';

export const MOON_POSITION = new THREE.Vector3(-13, 31, -120);
/** The key light comes from higher up than the visible moon, for better modelling on faces. */
export const MOONLIGHT_DIRECTION = new THREE.Vector3(-0.55, 0.85, -0.32).normalize();

function sky(): THREE.Mesh {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { moonDirection: { value: MOON_POSITION.clone().normalize() } },
    vertexShader: `varying vec3 vDir;
      void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      varying vec3 vDir; uniform vec3 moonDirection;
      float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      float noise(vec3 p) {
        vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
      }
      float fbm(vec3 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.05; a *= 0.5; } return v; }
      void main() {
        vec3 d = normalize(vDir);
        vec3 color = mix(vec3(0.022, 0.05, 0.105), vec3(0.004, 0.009, 0.03), smoothstep(-0.02, 0.6, d.y));
        float moon = max(0.0, dot(d, moonDirection));
        color += vec3(0.2, 0.31, 0.5) * pow(moon, 60.0) * 0.8 + vec3(0.07, 0.12, 0.22) * pow(moon, 8.0);
        vec3 cell = floor(d * 190.0);
        float star = step(0.9972, hash(cell)) * smoothstep(0.05, 0.4, d.y);
        color += star * vec3(0.7, 0.8, 1.0) * hash(cell + 3.0);
        float cloud = smoothstep(0.48, 0.82, fbm(vec3(d.x * 3.2, d.y * 8.5, d.z * 3.2) + 4.0)) * smoothstep(-0.05, 0.12, d.y);
        color = mix(color, vec3(0.07, 0.11, 0.18) + vec3(0.34, 0.44, 0.62) * pow(moon, 7.0), cloud * 0.75);
        gl_FragColor = vec4(color, 1.0);
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(190, 48, 32), material);
  dome.renderOrder = -10;
  return dome;
}

function moon(): THREE.Group {
  const group = new THREE.Group();
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(7, 64),
    new THREE.MeshBasicMaterial({ map: moonDisc(), fog: false, transparent: true, depthWrite: false, color: new THREE.Color(0.82, 0.86, 0.95) }),
  );
  const halo = new THREE.Mesh(
    new THREE.PlaneGeometry(54, 54),
    new THREE.MeshBasicMaterial({ map: softDot(), color: '#6f9bd6', opacity: 0.42, transparent: true, fog: false, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  halo.position.z = -0.5;
  group.add(halo, disc);
  group.position.copy(MOON_POSITION);
  group.lookAt(0, 6, 0);
  return group;
}

/** Ring of layered ridges. */
function mountains(): THREE.Group {
  const group = new THREE.Group();
  const layers = [
    { radius: 150, base: 13, color: '#1c2c44', seed: 1 },
    { radius: 115, base: 9, color: '#142236', seed: 5 },
    { radius: 84, base: 5.5, color: '#0d1826', seed: 9 },
  ];
  for (const layer of layers) {
    const segments = 220;
    const position: number[] = [];
    const index: number[] = [];
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      const ridge =
        Math.sin(a * 5 + layer.seed) * 0.35 + Math.sin(a * 11 + layer.seed * 2) * 0.22 + Math.sin(a * 23 + layer.seed) * 0.12 + Math.sin(a * 71) * 0.05;
      const y = layer.base * (1 + ridge);
      const [x, z] = [Math.cos(a) * layer.radius, Math.sin(a) * layer.radius];
      position.push(x, -8, z, x, y, z);
      if (i < segments) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setIndex(index);
    group.add(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: layer.color, fog: false, side: THREE.DoubleSide })));
  }
  return group;
}

export interface Backdrop {
  group: THREE.Group;
  update(time: number): void;
}

export function createBackdrop(materials: StageMaterials): Backdrop {
  const group = new THREE.Group();
  const rng = createRng(77);
  group.add(sky(), moon(), mountains());

  const tower = pagoda(materials);
  tower.position.set(20, -5, -62);
  tower.rotation.y = 0.5;
  group.add(tower);

  const halls: [number, number, number, number, number][] = [
    [-20, -25, 0.35, 16, 8],
    [-6, 44, Math.PI, 20, 9],
    [46, 12, -Math.PI / 2, 15, 8],
    [-32, 14, Math.PI / 2 + 0.15, 14, 8],
  ];
  for (const [x, z, yaw, w, d] of halls) {
    const hall = mainHall(materials, w, d);
    hall.position.set(x, 0, z);
    hall.rotation.y = yaw;
    for (let i = 0; i < 5; i++) {
      const lantern = paperLantern(materials, 0.3);
      lantern.position.set(-w / 2 + (w * i) / 4, 4, d / 2 + 1.7);
      lantern.scale.setScalar(1.5);
      hall.add(lantern);
    }
    group.add(hall);
  }

  const trees: [number, number, number][] = [
    [-11, -17, 1.7], [5, -19, 1.5], [14, -22, 1.8], [31, -20, 1.9], [30, 22, 1.8], [18, 30, 1.7],
    [-16, 26, 1.8], [-19, 6, 1.6], [-22, -8, 1.9], [36, -3, 1.6], [8, 34, 1.5],
  ];
  for (const [x, z, scale] of trees) {
    const tree = sakuraTree(materials, rng, scale);
    tree.position.set(x, 0, z);
    group.add(tree);
  }

  const pines = new THREE.InstancedMesh(new THREE.ConeGeometry(1.6, 7, 7), materials.pine, 150);
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < pines.count; i++) {
    const a = rng.next() * Math.PI * 2;
    const r = rng.range(60, 80);
    const s = rng.range(0.5, 1.1);
    matrix.makeScale(s, s, s).setPosition(Math.cos(a) * r, 2.5 * s, Math.sin(a) * r);
    pines.setMatrixAt(i, matrix);
  }
  group.add(pines);

  const mistMaterial = new THREE.SpriteMaterial({ map: softDot(), color: '#5d7ca6', opacity: 0.085, transparent: true, depthWrite: false, fog: false });
  const mist = Array.from({ length: 26 }, () => {
    const sprite = new THREE.Sprite(mistMaterial);
    const a = rng.next() * Math.PI * 2;
    const r = rng.range(16, 55);
    sprite.position.set(Math.cos(a) * r, rng.range(0.5, 5), Math.sin(a) * r);
    sprite.scale.set(rng.range(16, 34), rng.range(4, 8), 1);
    group.add(sprite);
    return { sprite, speed: rng.range(0.15, 0.5), x: sprite.position.x };
  });

  return {
    group,
    update(time) {
      for (const { sprite, speed, x } of mist) sprite.position.x = x + Math.sin(time * speed * 0.12) * 9;
    },
  };
}
