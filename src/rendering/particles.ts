/** Fixed-size particle pools: glowing/soft points and tumbling debris. */
import * as THREE from 'three';
import { softDot } from './textures';

export interface PointSpawn {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  color: THREE.Color;
  size: number;
  life: number;
  gravity?: number;
  drag?: number;
  /** Size multiplier reached at the end of life. */
  grow?: number;
  opacity?: number;
}

interface PointParticle extends Required<Omit<PointSpawn, 'position' | 'velocity' | 'color'>> {
  age: number;
  p: THREE.Vector3;
  v: THREE.Vector3;
}

export class PointPool {
  readonly points: THREE.Points;
  private readonly items: PointParticle[];
  private readonly position: THREE.BufferAttribute;
  private readonly color: THREE.BufferAttribute;
  private readonly style: THREE.BufferAttribute;
  private cursor = 0;

  constructor(private readonly capacity: number, blending: THREE.Blending, map: THREE.Texture = softDot()) {
    this.items = Array.from({ length: capacity }, () => ({
      age: 1, life: 0, size: 0, gravity: 0, drag: 0, grow: 1, opacity: 1, p: new THREE.Vector3(), v: new THREE.Vector3(),
    }));
    this.position = new THREE.BufferAttribute(new Float32Array(capacity * 3), 3);
    this.color = new THREE.BufferAttribute(new Float32Array(capacity * 3), 3);
    this.style = new THREE.BufferAttribute(new Float32Array(capacity * 2), 2);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', this.position);
    geometry.setAttribute('color', this.color);
    geometry.setAttribute('style', this.style);
    const material = new THREE.ShaderMaterial({
      uniforms: { map: { value: map }, scale: { value: 700 } },
      vertexShader: `attribute vec3 color; attribute vec2 style; uniform float scale; varying vec3 vColor; varying float vAlpha;
        void main() { vColor = color; vAlpha = style.y; vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = min(420.0, style.x * scale / max(0.1, -mv.z)); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D map; varying vec3 vColor; varying float vAlpha;
        void main() { gl_FragColor = vec4(vColor, texture2D(map, gl_PointCoord).a * vAlpha); }`,
      transparent: true,
      depthWrite: false,
      blending,
    });
    this.points = new THREE.Points(geometry, material);
    this.points.frustumCulled = false;
  }

  setViewportHeight(pixels: number): void {
    (this.points.material as THREE.ShaderMaterial).uniforms.scale!.value = pixels * 1.45;
  }

  spawn(spec: PointSpawn): void {
    const id = this.cursor;
    this.cursor = (this.cursor + 1) % this.capacity;
    const item = this.items[id]!;
    item.age = 0;
    item.life = spec.life;
    item.size = spec.size;
    item.gravity = spec.gravity ?? 0;
    item.drag = spec.drag ?? 0;
    item.grow = spec.grow ?? 0.2;
    item.opacity = spec.opacity ?? 1;
    item.p.copy(spec.position);
    item.v.copy(spec.velocity);
    this.color.setXYZ(id, spec.color.r, spec.color.g, spec.color.b);
    this.color.needsUpdate = true;
  }

  update(delta: number): void {
    this.items.forEach((item, i) => {
      item.age += delta;
      if (item.age >= item.life) {
        this.style.setXY(i, 0, 0);
        return;
      }
      item.v.y -= item.gravity * delta;
      item.v.multiplyScalar(Math.max(0, 1 - item.drag * delta));
      item.p.addScaledVector(item.v, delta);
      const t = item.age / item.life;
      this.position.setXYZ(i, item.p.x, item.p.y, item.p.z);
      this.style.setXY(i, item.size * (1 + (item.grow - 1) * t), item.opacity * (1 - t) ** 1.3);
    });
    this.position.needsUpdate = true;
    this.style.needsUpdate = true;
  }

  dispose(): void {
    this.points.geometry.dispose();
    const material = this.points.material as THREE.ShaderMaterial;
    (material.uniforms.map!.value as THREE.Texture).dispose();
    material.dispose();
  }
}

interface Shard {
  p: THREE.Vector3;
  v: THREE.Vector3;
  rotation: THREE.Euler;
  spin: THREE.Vector3;
  scale: THREE.Vector3;
  age: number;
  life: number;
  floor: number;
}

export class DebrisPool {
  readonly mesh: THREE.InstancedMesh;
  private readonly shards: Shard[];
  private cursor = 0;
  private readonly matrix = new THREE.Matrix4();
  private readonly quaternion = new THREE.Quaternion();
  private readonly size = new THREE.Vector3();

  constructor(private readonly capacity: number) {
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.8 }), capacity);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
    this.shards = Array.from({ length: capacity }, (_, i) => {
      this.mesh.setMatrixAt(i, hidden);
      this.mesh.setColorAt(i, new THREE.Color('#ffffff'));
      return { p: new THREE.Vector3(), v: new THREE.Vector3(), rotation: new THREE.Euler(), spin: new THREE.Vector3(), scale: new THREE.Vector3(), age: 1, life: 0, floor: 0 };
    });
  }

  spawn(position: THREE.Vector3, velocity: THREE.Vector3, scale: THREE.Vector3, color: THREE.Color, floor: number, life = 3.2): void {
    const id = this.cursor;
    this.cursor = (this.cursor + 1) % this.capacity;
    const shard = this.shards[id]!;
    shard.p.copy(position);
    shard.v.copy(velocity);
    shard.scale.copy(scale);
    shard.spin.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(22);
    shard.age = 0;
    shard.life = life;
    shard.floor = floor;
    this.mesh.setColorAt(id, color);
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  update(delta: number): void {
    this.shards.forEach((s, i) => {
      if (s.age >= s.life) return;
      s.age += delta;
      s.v.y -= 11 * delta;
      s.p.addScaledVector(s.v, delta);
      const rest = s.floor + s.scale.y * 0.5;
      if (s.p.y < rest) {
        s.p.y = rest;
        s.v.set(s.v.x * 0.55, Math.abs(s.v.y) > 0.8 ? -s.v.y * 0.32 : 0, s.v.z * 0.55);
        s.spin.multiplyScalar(0.4);
      }
      s.rotation.x += s.spin.x * delta;
      s.rotation.y += s.spin.y * delta;
      s.rotation.z += s.spin.z * delta;
      const fade = THREE.MathUtils.clamp((s.life - s.age) * 2.5, 0, 1);
      this.matrix.compose(s.p, this.quaternion.setFromEuler(s.rotation), this.size.copy(s.scale).multiplyScalar(fade));
      this.mesh.setMatrixAt(i, this.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}
