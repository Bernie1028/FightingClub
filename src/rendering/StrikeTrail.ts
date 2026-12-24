import * as THREE from 'three';

const LENGTH = 14;
const LIFETIME = 0.16;

interface Sample {
  tip: THREE.Vector3;
  base: THREE.Vector3;
  age: number;
}

/** Fading ribbon swept by the striking limb. */
export class StrikeTrail {
  readonly mesh: THREE.Mesh;
  private samples: Sample[] = [];
  private readonly position = new THREE.BufferAttribute(new Float32Array(LENGTH * 6), 3);
  private readonly alpha = new THREE.BufferAttribute(new Float32Array(LENGTH * 2), 1);
  private readonly material: THREE.ShaderMaterial;

  constructor(color: THREE.ColorRepresentation) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', this.position);
    geometry.setAttribute('alpha', this.alpha);
    const index: number[] = [];
    for (let i = 0; i < LENGTH - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    geometry.setIndex(index);
    this.material = new THREE.ShaderMaterial({
      uniforms: { color: { value: new THREE.Color(color) } },
      vertexShader: `attribute float alpha; varying float vAlpha;
        void main() { vAlpha = alpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform vec3 color; varying float vAlpha;
        void main() { gl_FragColor = vec4(color * vAlpha * 0.9, vAlpha); }`,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.frustumCulled = false;
  }

  update(limb: { tip: THREE.Vector3; base: THREE.Vector3 } | null, delta: number): void {
    this.samples = this.samples.map((s) => ({ ...s, age: s.age + delta })).filter((s) => s.age < LIFETIME);
    if (limb) this.samples = [...this.samples, { tip: limb.tip.clone(), base: limb.base.clone(), age: 0 }].slice(-LENGTH);
    this.mesh.visible = this.samples.length > 1;
    if (!this.mesh.visible) return;
    for (let i = 0; i < LENGTH; i++) {
      const s = this.samples[Math.min(i, this.samples.length - 1)]!;
      const fade = (1 - s.age / LIFETIME) ** 2;
      this.position.setXYZ(i * 2, s.base.x, s.base.y, s.base.z);
      this.position.setXYZ(i * 2 + 1, s.tip.x, s.tip.y, s.tip.z);
      this.alpha.setX(i * 2, 0);
      this.alpha.setX(i * 2 + 1, fade * 0.8);
    }
    this.position.needsUpdate = true;
    this.alpha.needsUpdate = true;
  }

  clear(): void {
    this.samples = [];
    this.mesh.visible = false;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
