/** GPU-driven impact effects: velocity-stretched sparks and soft shock rings. */
import * as THREE from 'three';

export interface SparkSpawn {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  color: THREE.Color;
  width: number;
  life: number;
}

const DRAG = 3.2;
const GRAVITY = 7;

/** The whole flight is computed from the spawn values, so a live spark costs no CPU time. */
const SPARK_VERTEX = `
  attribute vec3 origin, velocity, tint; attribute vec3 timing;
  uniform float time; varying vec2 vUv; varying vec3 vColor; varying float vFade;
  void main() {
    float age = time - timing.x;
    float t = age / max(timing.y, 1e-4);
    vUv = position.xy; vColor = tint; vFade = 1.0 - t;
    if (t < 0.0 || t >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    float slow = exp(-${DRAG.toFixed(1)} * age);
    vec3 p = origin + velocity * (1.0 - slow) / ${DRAG.toFixed(1)} - vec3(0.0, ${(GRAVITY / 2).toFixed(1)} * age * age, 0.0);
    vec3 v = velocity * slow - vec3(0.0, ${GRAVITY.toFixed(1)} * age, 0.0);
    vec4 view = viewMatrix * vec4(p, 1.0);
    vec3 dir = mat3(viewMatrix) * v;
    vec2 along = length(dir.xy) > 1e-4 ? normalize(dir.xy) : vec2(1.0, 0.0);
    float width = timing.z * (0.35 + 0.65 * vFade);
    float halfLength = width + min(0.22, length(dir.xy) * 0.022);
    view.xy += along * position.x * halfLength + vec2(-along.y, along.x) * position.y * width;
    gl_Position = projectionMatrix * view;
  }`;

/** Hot white head cooling into the tint along the tail. */
const SPARK_FRAGMENT = `
  varying vec2 vUv; varying vec3 vColor; varying float vFade;
  void main() {
    float core = 1.0 - abs(vUv.y);
    float body = core * core * smoothstep(-1.0, 0.7, vUv.x) * smoothstep(1.0, 0.8, vUv.x);
    vec3 heat = mix(vColor, vec3(2.6), smoothstep(0.2, 1.0, vUv.x) * core * vFade);
    gl_FragColor = vec4(heat, body * sqrt(vFade));
  }`;

export class SparkPool {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly attributes: Record<'origin' | 'velocity' | 'tint' | 'timing', THREE.InstancedBufferAttribute>;
  private readonly time = { value: 0 };
  private cursor = 0;

  constructor(private readonly capacity: number) {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.instanceCount = capacity;
    const create = (): THREE.InstancedBufferAttribute => new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    this.attributes = { origin: create(), velocity: create(), tint: create(), timing: create() };
    for (const [name, attribute] of Object.entries(this.attributes)) geometry.setAttribute(name, attribute);
    const material = new THREE.ShaderMaterial({
      uniforms: { time: this.time },
      vertexShader: SPARK_VERTEX,
      fragmentShader: SPARK_FRAGMENT,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
  }

  spawn({ position, velocity, color, width, life }: SparkSpawn): void {
    const id = this.cursor;
    this.cursor = (this.cursor + 1) % this.capacity;
    const { origin, velocity: speed, tint, timing } = this.attributes;
    origin.setXYZ(id, position.x, position.y, position.z);
    speed.setXYZ(id, velocity.x, velocity.y, velocity.z);
    tint.setXYZ(id, color.r, color.g, color.b);
    timing.setXYZ(id, this.time.value, life, width);
    for (const attribute of Object.values(this.attributes)) attribute.needsUpdate = true;
  }

  update(delta: number): void {
    this.time.value += delta;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

const RING_FRAGMENT = `
  uniform vec3 color; uniform float progress; varying vec2 vUv;
  void main() {
    float r = length(vUv - 0.5) * 2.0;
    float front = 0.94;
    float thickness = mix(0.34, 0.07, progress);
    float band = smoothstep(front - thickness, front - 0.02, r) * smoothstep(1.0, front, r);
    float edge = smoothstep(front - 0.07, front - 0.01, r) * smoothstep(1.0, front, r);
    float fade = (1.0 - progress) * (1.0 - progress);
    gl_FragColor = vec4(color * (0.8 + edge * 1.6), (band * 0.55 + edge * 0.6) * fade);
  }`;

interface Ring {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  age: number;
  life: number;
  size: number;
  isBillboard: boolean;
}

export class ShockRings {
  readonly group = new THREE.Group();
  private readonly geometry = new THREE.PlaneGeometry(2, 2);
  private readonly rings: readonly Ring[];
  private cursor = 0;

  constructor(count: number) {
    this.rings = Array.from({ length: count }, () => {
      const material = new THREE.ShaderMaterial({
        uniforms: { color: { value: new THREE.Color() }, progress: { value: 0 } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: RING_FRAGMENT,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(this.geometry, material);
      mesh.visible = false;
      this.group.add(mesh);
      return { mesh, age: 0, life: 1, size: 1, isBillboard: true };
    });
  }

  spawn(at: THREE.Vector3, color: THREE.ColorRepresentation, size: number, life: number, isBillboard = true): void {
    const ring = this.rings[this.cursor]!;
    this.cursor = (this.cursor + 1) % this.rings.length;
    ring.mesh.position.copy(at);
    ring.mesh.visible = true;
    ring.mesh.material.uniforms.color!.value.set(color).multiplyScalar(1.6);
    // Camera-facing rings must not be sliced by nearby walls.
    ring.mesh.material.depthTest = !isBillboard;
    if (!isBillboard) ring.mesh.rotation.set(-Math.PI / 2, 0, 0);
    Object.assign(ring, { age: 0, life, size, isBillboard });
  }

  update(delta: number, camera: THREE.Camera): void {
    for (const ring of this.rings) {
      if (!ring.mesh.visible) continue;
      ring.age += delta;
      const t = Math.min(1, ring.age / ring.life);
      ring.mesh.visible = t < 1;
      ring.mesh.scale.setScalar(ring.size * (0.12 + 0.88 * (1 - (1 - t) ** 3)));
      ring.mesh.material.uniforms.progress!.value = t;
      if (ring.isBillboard) ring.mesh.quaternion.copy(camera.quaternion);
    }
  }

  dispose(): void {
    this.geometry.dispose();
    for (const { mesh } of this.rings) mesh.material.dispose();
  }
}
