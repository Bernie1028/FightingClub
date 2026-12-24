import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';

/**
 * Planar reflection laid over the deck: strongest at grazing angles and broken up by
 * puddle-shaped noise, so the planks read as damp rather than as a mirror.
 */
export function createWetFloor(width: number, depth: number, resolution: number): Reflector {
  const reflector = new Reflector(new THREE.PlaneGeometry(width, depth), {
    textureWidth: resolution,
    textureHeight: resolution,
    clipBias: 0.002,
    shader: {
      name: 'WetFloorShader',
      uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
      vertexShader: `
        uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vWorld;
        void main() {
          vUv = textureMatrix * vec4(position, 1.0);
          vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform vec3 color; uniform sampler2D tDiffuse; varying vec4 vUv; varying vec3 vWorld;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
        float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
        void main() {
          vec2 uv = vUv.xy / vUv.w;
          vec2 p = vWorld.xz;
          float wet = smoothstep(0.32, 0.72, noise(p * 0.55) * 0.65 + noise(p * 1.9) * 0.35);
          float centre = 1.0 - smoothstep(2.5, 6.5, length(p));
          wet = clamp(wet * 0.75 + centre * 0.35, 0.12, 1.0);
          vec2 ripple = (vec2(noise(p * vec2(5.0, 34.0)), noise(p * vec2(4.0, 30.0) + 9.0)) - 0.5) * mix(0.03, 0.007, wet);
          vec3 sum = vec3(0.0);
          float spread = mix(0.012, 0.003, wet);
          for (int i = -2; i <= 2; i++) sum += texture2D(tDiffuse, uv + ripple + vec2(0.0, float(i) * spread)).rgb;
          vec3 view = normalize(cameraPosition - vWorld);
          float fresnel = 0.1 + 0.9 * pow(1.0 - max(view.y, 0.0), 3.0);
          gl_FragColor = vec4(sum / 5.0 * color, fresnel * wet * 0.82);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    },
  });
  const material = reflector.material as THREE.ShaderMaterial;
  material.transparent = true;
  material.depthWrite = false;
  reflector.rotation.x = -Math.PI / 2;
  return reflector;
}
