import * as THREE from 'three';

const LENGTH = 14;
/** Curve points drawn between two recorded frames, so fast swings stay round. */
const SMOOTHING = 4;
const ROWS = (LENGTH - 1) * SMOOTHING + 1;
const LIFETIME = 0.18;

interface Sample {
  tip: THREE.Vector3;
  base: THREE.Vector3;
  age: number;
}

/** `side` runs from the inner limb (0) to the fist or foot (1). */
const FRAGMENT = `
  uniform vec3 color; varying float vFade; varying float vSide;
  void main() {
    float veil = pow(vSide, 1.6) * 0.62;
    float edge = smoothstep(0.78, 0.95, vSide) * smoothstep(1.0, 0.97, vSide);
    float hot = edge * vFade * vFade;
    gl_FragColor = vec4(color * (0.9 + edge) + vec3(1.1) * hot, (veil + edge * 0.8) * vFade);
  }`;

/** Translucent ribbon swept by the striking limb: a soft veil with a bright cutting edge. */
export class StrikeTrail {
  readonly mesh: THREE.Mesh;
  private samples: Sample[] = [];
  private readonly position = new THREE.BufferAttribute(new Float32Array(ROWS * 6), 3);
  private readonly fade = new THREE.BufferAttribute(new Float32Array(ROWS * 2), 1);
  private readonly material: THREE.ShaderMaterial;

  constructor(color: THREE.ColorRepresentation) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', this.position);
    geometry.setAttribute('fade', this.fade);
    geometry.setAttribute('side', new THREE.BufferAttribute(Float32Array.from({ length: ROWS * 2 }, (_, i) => i % 2), 1));
    const index: number[] = [];
    for (let i = 0; i < ROWS - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    geometry.setIndex(index);
    this.material = new THREE.ShaderMaterial({
      uniforms: { color: { value: new THREE.Color(color) } },
      vertexShader: `attribute float fade, side; varying float vFade; varying float vSide;
        void main() { vFade = fade; vSide = side; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: FRAGMENT,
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
    const rows = (this.samples.length - 1) * SMOOTHING + 1;
    for (let row = 0; row < rows; row++) this.writeRow(row);
    this.mesh.geometry.setDrawRange(0, (rows - 1) * 6);
    this.position.needsUpdate = true;
    this.fade.needsUpdate = true;
  }

  private writeRow(row: number): void {
    const last = this.samples.length - 1;
    const i = Math.min(last - 1, Math.floor(row / SMOOTHING));
    const t = row / SMOOTHING - i;
    const at = (index: number): Sample => this.samples[Math.min(last, Math.max(0, index))]!;
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const curve = (pick: (s: Sample) => number): number => catmull(pick(p0), pick(p1), pick(p2), pick(p3), t);
    this.position.setXYZ(row * 2, curve((s) => s.base.x), curve((s) => s.base.y), curve((s) => s.base.z));
    this.position.setXYZ(row * 2 + 1, curve((s) => s.tip.x), curve((s) => s.tip.y), curve((s) => s.tip.z));
    // Fades with time and toward the tail, so the ribbon always tapers off.
    const age = p1.age + (p2.age - p1.age) * t;
    const fade = (1 - age / LIFETIME) * (row / ((this.samples.length - 1) * SMOOTHING));
    this.fade.setX(row * 2, fade);
    this.fade.setX(row * 2 + 1, fade);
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

function catmull(a: number, b: number, c: number, d: number, t: number): number {
  return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
}
