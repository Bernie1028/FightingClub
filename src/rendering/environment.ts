/** Tiny night scene baked into an environment map (IBL) for wet wood, brass, leather and skin. */
import * as THREE from 'three';
import { CANDLE_COLOR, LANTERN_COLOR, MOON_COLOR } from './lightPalette';

const DOME_RADIUS = 30;

function dome(): THREE.Mesh {
  return new THREE.Mesh(
    new THREE.SphereGeometry(DOME_RADIUS, 32, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: `varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec3 vDir; void main() {
        vec3 d = normalize(vDir);
        vec3 sky = mix(vec3(0.075, 0.12, 0.21), vec3(0.018, 0.035, 0.085), smoothstep(0.0, 0.8, d.y));
        // Horizon mist, then the dark damp floor bouncing a little lantern light.
        sky += vec3(0.05, 0.075, 0.12) * exp(-abs(d.y) * 7.0);
        vec3 ground = vec3(0.05, 0.026, 0.02);
        gl_FragColor = vec4(mix(ground, sky, smoothstep(-0.08, 0.04, d.y)), 1.0);
      }`,
    }),
  );
}

export function createEnvironment(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const scene = new THREE.Scene();
  scene.add(dome());
  const panel = (color: string, intensity: number, w: number, h: number, x: number, y: number, z: number): void => {
    const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    mesh.position.set(x, y, z);
    mesh.lookAt(0, 0, 0);
    scene.add(mesh);
  };
  panel(MOON_COLOR, 10, 4.5, 4.5, -6, 9, -8);
  panel('#6f93c8', 1.3, 13, 5, 2, 9, 7);
  // Row of lanterns under the corridor, two accents on the far side.
  for (const z of [-6, -2, 2, 6]) panel(LANTERN_COLOR, 7, 1.1, 1.6, -9, 2.2, z);
  panel(CANDLE_COLOR, 5, 1, 1.4, 8, 0.8, -5);
  panel(CANDLE_COLOR, 4, 1, 1.4, 7, 0.6, 6);
  const generator = new THREE.PMREMGenerator(renderer);
  const target = generator.fromScene(scene, 0.02);
  generator.dispose();
  scene.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    node.geometry.dispose();
    (node.material as THREE.Material).dispose();
  });
  return target;
}
