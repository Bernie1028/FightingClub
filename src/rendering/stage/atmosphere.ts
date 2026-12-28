/** Drifting mist and candle glow. */
import * as THREE from 'three';
import { createRng } from '../../core/rng';
import { UNREFLECTED_LAYER } from '../lightPalette';
import { cloudNoise } from '../surfaceMaps';
import { softDot } from '../textures';

const MIST_VERTEX = `
  varying vec2 vUv; varying vec3 vWorld;
  void main() { vUv = uv; vec4 world = modelMatrix * vec4(position, 1.0); vWorld = world.xyz; gl_Position = projectionMatrix * viewMatrix * world; }`;

/** Two noise layers sliding past each other; fades at the card edges and close to the lens. */
const MIST_FRAGMENT = `
  uniform sampler2D noiseMap; uniform float time, opacity, seed, sheet; uniform vec3 color; uniform vec2 scale;
  varying vec2 vUv; varying vec3 vWorld;
  void main() {
    vec2 p = vUv * scale + seed;
    float a = texture2D(noiseMap, p + vec2(time * 0.006, time * 0.0012)).r;
    float b = texture2D(noiseMap, p * 2.3 - vec2(time * 0.011, 0.0)).r;
    float density = smoothstep(0.34, 0.86, a * 0.68 + b * 0.42);
    vec2 d = abs(vUv - 0.5) * 2.0;
    float edge = sheet > 0.5
      ? smoothstep(1.0, 0.55, length(vUv - 0.5) * 2.0) * smoothstep(0.2, 0.34, length(vUv - 0.5) * 2.0)
      : smoothstep(1.0, 0.45, d.x) * smoothstep(0.0, 0.2, vUv.y) * smoothstep(1.0, 0.25, vUv.y);
    float near = smoothstep(3.0, 11.0, distance(cameraPosition, vWorld));
    gl_FragColor = vec4(color, density * edge * near * opacity);
  }`;

export interface Mist {
  group: THREE.Group;
  setCards(count: number): void;
  update(time: number, isCourtyard: boolean): void;
  dispose(): void;
}

export function createMist(maxCards: number): Mist {
  const group = new THREE.Group();
  const rng = createRng(31);
  const noiseMap = cloudNoise();
  const time = { value: 0 };
  const material = (color: string, opacity: number, scale: THREE.Vector2, sheet: boolean): THREE.ShaderMaterial =>
    new THREE.ShaderMaterial({
      uniforms: {
        noiseMap: { value: noiseMap },
        time,
        color: { value: new THREE.Color(color) },
        opacity: { value: opacity },
        seed: { value: rng.next() * 7 },
        scale: { value: scale },
        sheet: { value: sheet ? 1 : 0 },
      },
      vertexShader: MIST_VERTEX,
      fragmentShader: MIST_FRAGMENT,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  const add = (mesh: THREE.Mesh): THREE.Mesh => {
    mesh.layers.set(UNREFLECTED_LAYER);
    group.add(mesh);
    return mesh;
  };
  const plane = new THREE.PlaneGeometry(1, 1);
  const cards = Array.from({ length: maxCards }, (_, i) => {
    // Golden-angle spread, so any prefix of the list still surrounds the arena evenly.
    const angle = i * 2.39996;
    const radius = 17 + (i % 4) * 11 + rng.range(0, 6);
    const card = add(new THREE.Mesh(plane, material(i % 3 ? '#5f7fae' : '#7e93bd', rng.range(0.26, 0.42), new THREE.Vector2(0.8, 0.22), false)));
    card.scale.set(rng.range(30, 46), rng.range(6, 11), 1);
    card.position.set(Math.cos(angle) * radius, card.scale.y * 0.36 - 0.6, Math.sin(angle) * radius);
    card.rotation.y = Math.PI / 2 - angle + rng.range(-0.3, 0.3);
    return card;
  });
  // A sea of fog filling the valley floor below the raised deck.
  const sheets = [1.1, 2.3].map((y) => {
    const sheet = add(new THREE.Mesh(plane, material('#54719c', 0.5, new THREE.Vector2(2.4, 2.4), true)));
    sheet.scale.set(110, 110, 1);
    sheet.rotation.x = -Math.PI / 2;
    sheet.position.y = y;
    return sheet;
  });
  return {
    group,
    setCards(count) {
      cards.forEach((card, i) => (card.visible = i < count));
    },
    update(now, isCourtyard) {
      time.value = now;
      for (const sheet of sheets) sheet.visible = !isCourtyard;
    },
    dispose() {
      noiseMap.dispose();
      plane.dispose();
      for (const mesh of [...cards, ...sheets]) (mesh.material as THREE.Material).dispose();
    },
  };
}

export interface GlowField {
  points: THREE.Points;
  dispose(): void;
}

/** Soft halo around each flame: one draw call per group of lanterns. */
export function createGlow(positions: readonly THREE.Vector3[], color: string, size: number, opacity: number): GlowField {
  const geometry = new THREE.BufferGeometry().setFromPoints([...positions]);
  const map = softDot();
  const material = new THREE.PointsMaterial({ map, color, size, opacity, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const points = new THREE.Points(geometry, material);
  return {
    points,
    dispose() {
      geometry.dispose();
      material.dispose();
      map.dispose();
    },
  };
}
