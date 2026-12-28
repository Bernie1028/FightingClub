import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';

/** Reflections are blurred by the boards, so a small multisampled target is wasted effort. */
const REFLECTION_SAMPLES = 0;

/**
 * Planar reflection laid over the deck: clearest in the puddles and at grazing angles,
 * smeared vertically elsewhere so the boards read as damp rather than as a mirror.
 */
export function createWetFloor(width: number, depth: number, resolution: number, puddles: THREE.Texture, deckSize: THREE.Vector2): Reflector {
  const reflector = new Reflector(new THREE.PlaneGeometry(width, depth), {
    textureWidth: resolution,
    textureHeight: resolution,
    clipBias: 0.002,
    multisample: REFLECTION_SAMPLES,
    shader: {
      name: 'WetFloorShader',
      uniforms: {
        color: { value: null },
        tDiffuse: { value: null },
        textureMatrix: { value: null },
        puddles: { value: null },
        deckSize: { value: deckSize },
        time: { value: 0 },
      },
      vertexShader: `
        uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vWorld;
        void main() {
          vUv = textureMatrix * vec4(position, 1.0);
          vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform vec3 color; uniform sampler2D tDiffuse, puddles; uniform vec2 deckSize; uniform float time;
        varying vec4 vUv; varying vec3 vWorld;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
        float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
        void main() {
          vec2 uv = vUv.xy / vUv.w;
          vec2 p = vWorld.xz;
          // Same layout as the top face of the deck box.
          float wet = texture2D(puddles, vec2(0.5 + p.x / deckSize.x, 0.5 - p.y / deckSize.y)).r;
          // Fine board relief between puddles, slow ripples on standing water.
          vec2 boards = vec2(noise(p * vec2(5.0, 34.0)), noise(p * vec2(4.0, 30.0) + 9.0)) - 0.5;
          vec2 water = vec2(noise(p * 7.0 + time * 0.5), noise(p * 7.0 - time * 0.4 + 7.0)) - 0.5;
          vec2 ripple = mix(boards * 0.034, water * 0.007, wet);
          float spread = mix(0.015, 0.0018, wet);
          vec3 sum = vec3(0.0); float total = 0.0;
          for (int i = -3; i <= 3; i++) {
            float w = 1.0 - abs(float(i)) * 0.2;
            sum += min(texture2D(tDiffuse, uv + ripple + vec2(0.0, float(i) * spread)).rgb, vec3(3.0)) * w;
            total += w;
          }
          vec3 view = normalize(cameraPosition - vWorld);
          float fresnel = 0.08 + 0.92 * pow(1.0 - max(view.y, 0.0), 3.4);
          gl_FragColor = vec4(sum / total * color, clamp(fresnel * mix(0.42, 1.0, wet), 0.0, 0.9));
        }`,
    },
  });
  const material = reflector.material as THREE.ShaderMaterial;
  // Assigned here because Reflector clones its uniforms, textures included.
  material.uniforms.puddles!.value = puddles;
  material.transparent = true;
  material.depthWrite = false;
  (material.uniforms.color!.value as THREE.Color).set('#c8c8cc');
  reflector.rotation.x = -Math.PI / 2;
  return reflector;
}
