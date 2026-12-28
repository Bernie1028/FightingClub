/** Hit sparks, shockwaves, petals, splinters, dust and splashes, driven by engine events. */
import * as THREE from 'three';
import type { GameEvent, MatchState } from '../engine/types';
import { DebrisPool, PointPool } from './particles';
import { petalShape } from './textures';

const PETALS = 240;
const PETAL_BOX = { x: 18, y: 7.5, z: 18 };
const RINGS = 10;

interface Petal {
  p: THREE.Vector3;
  phase: number;
  fall: number;
  spin: number;
}

interface Shockwave {
  mesh: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  age: number;
  life: number;
  size: number;
  billboard: boolean;
}

const random = (min: number, max: number): number => min + Math.random() * (max - min);
const toVector = (p: { x: number; y: number; z: number }): THREE.Vector3 => new THREE.Vector3(p.x, p.y, p.z);

const COLOR = {
  normal: '#ffd27a',
  heavy: '#ff9a3d',
  counter: '#ffe94a',
  hiCounter: '#ff4a6a',
  stun: '#b98cff',
  block: '#8fc8ff',
  guardBreak: '#ff5a3c',
  hold: '#6ff0ff',
  throwHit: '#ffb25e',
} as const;

export class VfxManager {
  private readonly glow = new PointPool(900, THREE.AdditiveBlending);
  private readonly smoke = new PointPool(260, THREE.NormalBlending);
  private readonly debris = new DebrisPool(220);
  private readonly petals: Petal[];
  private readonly petalMesh: THREE.InstancedMesh;
  private readonly rings: Shockwave[];
  private readonly matrix = new THREE.Matrix4();
  private readonly petalWorld = new THREE.Vector3();
  private readonly quaternion = new THREE.Quaternion();
  private readonly euler = new THREE.Euler();
  private readonly one = new THREE.Vector3(1, 1, 1);

  constructor(private readonly scene: THREE.Scene) {
    const petalMaterial = new THREE.MeshStandardMaterial({ map: petalShape(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.8, emissive: '#6b3048', emissiveIntensity: 0.4 });
    this.petalMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.06, 0.06), petalMaterial, PETALS);
    this.petalMesh.frustumCulled = false;
    this.petals = Array.from({ length: PETALS }, () => ({
      p: new THREE.Vector3(random(-0.5, 0.5) * PETAL_BOX.x, random(0, PETAL_BOX.y), random(-0.5, 0.5) * PETAL_BOX.z),
      phase: random(0, 9),
      fall: random(0.25, 0.6),
      spin: random(0.6, 2.4),
    }));
    this.rings = Array.from({ length: RINGS }, () => {
      const material = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false });
      const mesh = new THREE.Mesh(new THREE.RingGeometry(0.78, 1, 48), material);
      mesh.visible = false;
      scene.add(mesh);
      return { mesh, age: 1, life: 0, size: 1, billboard: true };
    });
    scene.add(this.glow.points, this.smoke.points, this.debris.mesh, this.petalMesh);
  }

  setViewportHeight(pixels: number): void {
    this.glow.setViewportHeight(pixels);
    this.smoke.setViewportHeight(pixels);
  }

  // --- emitters ------------------------------------------------------------

  private burst(at: THREE.Vector3, color: string, count: number, speed: number, size = 0.05): void {
    const base = new THREE.Color(color).multiplyScalar(2.2);
    for (let i = 0; i < count; i++) {
      const direction = new THREE.Vector3(random(-1, 1), random(-0.6, 1), random(-1, 1)).normalize();
      this.glow.spawn({ position: at, velocity: direction.multiplyScalar(random(0.35, 1) * speed), color: base, size: random(0.5, 1.4) * size, life: random(0.18, 0.5), gravity: 7, drag: 3 });
    }
    this.glow.spawn({ position: at, velocity: new THREE.Vector3(), color: base, size: 0.42 + size * 5, life: 0.13, grow: 1.7 });
    this.glow.spawn({ position: at, velocity: new THREE.Vector3(), color: new THREE.Color('#ffffff').multiplyScalar(2), size: 0.2 + size * 2, life: 0.09, grow: 1.4 });
  }

  private ring(at: THREE.Vector3, color: string, size: number, life: number, billboard = true): void {
    const slot = this.rings.reduce((a, b) => (a.age / Math.max(a.life, 1e-3) >= b.age / Math.max(b.life, 1e-3) ? a : b));
    slot.mesh.position.copy(at);
    slot.mesh.material.color.set(color).multiplyScalar(1.7);
    slot.mesh.visible = true;
    // Camera-facing rings must not be sliced by nearby walls.
    slot.mesh.material.depthTest = !billboard;
    if (!billboard) slot.mesh.rotation.set(-Math.PI / 2, 0, 0);
    Object.assign(slot, { age: 0, life, size, billboard });
  }

  private dust(at: THREE.Vector3, count: number, color: string, spread: number): void {
    const tint = new THREE.Color(color);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const speed = random(0.4, 1) * spread;
      this.smoke.spawn({
        position: at.clone().add(new THREE.Vector3(Math.cos(a) * 0.15, random(0.02, 0.18), Math.sin(a) * 0.15)),
        velocity: new THREE.Vector3(Math.cos(a) * speed, random(0.1, 0.6), Math.sin(a) * speed),
        color: tint, size: random(0.25, 0.5), life: random(0.5, 1.1), drag: 2.6, grow: 2.3, opacity: 0.2,
      });
    }
  }

  /** Water kicked up from the damp boards. */
  splash(at: THREE.Vector3, count: number, power = 1): void {
    const color = new THREE.Color('#a9c9ee');
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const out = random(0.4, 1.5) * power;
      this.glow.spawn({ position: at, velocity: new THREE.Vector3(Math.cos(a) * out, random(0.8, 2.4) * power, Math.sin(a) * out), color, size: random(0.012, 0.03), life: random(0.25, 0.55), gravity: 9, opacity: 0.7, grow: 0.8 });
    }
  }

  private shatter(at: THREE.Vector3, direction: THREE.Vector3, count: number, kind: 'wood' | 'stone', floor: number, size = 1): void {
    const palette = kind === 'wood' ? ['#6b3f29', '#8a5636', '#4a2a1c', '#a06a42'] : ['#555c66', '#3f4650', '#6a727c'];
    for (let i = 0; i < count; i++) {
      const position = at.clone().add(new THREE.Vector3(random(-0.8, 0.8) * (1 - Math.abs(direction.x) * 0.8), random(-0.4, 0.5), random(-0.8, 0.8) * (1 - Math.abs(direction.z) * 0.8)));
      const velocity = direction.clone().multiplyScalar(random(1, 6)).add(new THREE.Vector3(random(-2, 2), random(1, 5), random(-2, 2)));
      const scale = kind === 'wood' ? new THREE.Vector3(random(0.03, 0.08), random(0.15, 0.6), random(0.03, 0.08)) : new THREE.Vector3(random(0.06, 0.24), random(0.05, 0.18), random(0.06, 0.24));
      this.debris.spawn(position, velocity, scale.multiplyScalar(size), new THREE.Color(palette[i % palette.length]!), floor);
    }
  }

  railBreak(centres: readonly THREE.Vector3[], direction: THREE.Vector3): void {
    for (const centre of centres) this.shatter(centre.clone().add(new THREE.Vector3(0, 0.5, 0)), direction, 46, 'wood', 0);
  }

  handle(event: GameEvent, state: MatchState): void {
    const floor = state.stage.floorY;
    const isWet = state.stage.tierId === 'TIER_UPPER';
    switch (event.type) {
      case 'hit': {
        const at = toVector(event.pos);
        const color = event.counter === 'HI_COUNTER' ? COLOR.hiCounter : event.counter === 'COUNTER' ? COLOR.counter : event.stun ? COLOR.stun : event.heavy ? COLOR.heavy : COLOR.normal;
        const isBig = event.heavy || event.counter !== 'NORMAL';
        this.burst(at, color, isBig ? 40 : 18, isBig ? 6 : 4, isBig ? 0.065 : 0.045);
        if (isBig || event.stun) this.ring(at, color, event.counter === 'HI_COUNTER' ? 1.5 : 0.95, 0.28);
        return;
      }
      case 'armor':
        return this.burst(toVector(event.pos), COLOR.heavy, 12, 3);
      case 'block': {
        const at = toVector(event.pos);
        this.burst(at, COLOR.block, 12, 3.2, 0.035);
        return this.ring(at, COLOR.block, 0.42, 0.16);
      }
      case 'guardBreak': {
        const at = toVector(event.pos);
        this.burst(at, COLOR.guardBreak, 46, 6, 0.06);
        this.ring(at, COLOR.guardBreak, 1.5, 0.34);
        return this.ring(at, '#ffffff', 0.9, 0.22);
      }
      case 'holdSuccess': {
        const at = toVector(event.pos);
        this.burst(at, COLOR.hold, 34, 4.4, 0.05);
        this.ring(at, COLOR.hold, 1.3, 0.38);
        return this.ring(at, '#ffffff', 0.7, 0.24);
      }
      case 'throwClash':
        return this.burst(toVector(event.pos), COLOR.block, 24, 4);
      case 'throwImpact': {
        const at = toVector(event.pos);
        const outcome = state.grapple?.outcome;
        const isStandingBlow = outcome === 'STAGGER' || outcome === 'PULL_CLOSE';
        if (isStandingBlow) at.y = floor + 1.25;
        this.burst(at, event.counter === 'HI_COUNTER' ? COLOR.hiCounter : COLOR.throwHit, 26, 4.6, 0.055);
        if (isStandingBlow) return;
        this.ring(at.clone().setY(floor + 0.03), COLOR.throwHit, 1.7, 0.4, false);
        return this.groundImpact(at.setY(floor + 0.04), isWet, 1.3);
      }
      case 'land':
        return this.groundImpact(toVector(event.pos).setY(floor + 0.04), isWet, event.heavy ? 1.1 : 0.7);
      case 'dropLand': {
        const at = toVector(event.pos).setY(floor + 0.04);
        this.ring(at, COLOR.heavy, 2.6, 0.5, false);
        this.shatter(at, new THREE.Vector3(0, 0.6, 0), 24, 'stone', floor, 0.45);
        return this.dust(at, 26, '#8d98a8', 2.8);
      }
      case 'wallHit': {
        const at = toVector(event.pos);
        this.burst(at, COLOR.heavy, 30, 5, 0.055);
        this.ring(at, COLOR.heavy, 1.3, 0.32);
        return this.dust(at, 12, '#7a6a5c', 1.6);
      }
      case 'lanternBreak': {
        const at = toVector(event.pos);
        this.shatter(at, new THREE.Vector3(0, 0.4, 0), 44, 'stone', floor);
        this.burst(at, '#ffb45e', 70, 6.5, 0.06);
        return this.dust(at, 18, '#8d98a8', 2);
      }
      default:
    }
  }

  private groundImpact(at: THREE.Vector3, isWet: boolean, power: number): void {
    if (isWet) this.splash(at, Math.round(26 * power), power);
    this.dust(at, Math.round(7 * power), isWet ? '#8ea6c4' : '#8d98a8', 1.6 * power);
  }

  // --- per frame -----------------------------------------------------------

  update(delta: number, realDelta: number, focus: THREE.Vector3, floorY: number, camera: THREE.Camera, time: number): void {
    this.glow.update(delta);
    this.smoke.update(delta);
    this.debris.update(delta);
    for (const ring of this.rings) {
      if (!ring.mesh.visible) continue;
      ring.age += realDelta;
      const t = ring.age / ring.life;
      ring.mesh.visible = t < 1;
      ring.mesh.scale.setScalar(ring.size * (0.15 + 0.85 * (1 - (1 - Math.min(1, t)) ** 3)));
      ring.mesh.material.opacity = Math.max(0, 1 - t) * 0.8;
      if (ring.billboard) ring.mesh.quaternion.copy(camera.quaternion);
    }
    this.updatePetals(delta, focus, floorY, time);
  }

  private updatePetals(delta: number, focus: THREE.Vector3, floorY: number, time: number): void {
    this.petals.forEach((petal, i) => {
      const { p } = petal;
      const settled = p.y <= 0.012;
      if (settled) {
        petal.fall -= delta * 0.05;
        if (petal.fall <= 0) {
          p.set(random(-0.5, 0.5) * PETAL_BOX.x, PETAL_BOX.y, random(-0.5, 0.5) * PETAL_BOX.z);
          petal.fall = random(0.25, 0.6);
        }
      } else {
        p.y = Math.max(0.01, p.y - petal.fall * delta);
        p.x += (0.35 + Math.sin(time * 0.9 + petal.phase) * 0.4) * delta;
        p.z += Math.cos(time * 0.7 + petal.phase * 2) * 0.3 * delta;
        if (p.x > PETAL_BOX.x / 2) p.x -= PETAL_BOX.x;
      }
      const turn = time * petal.spin + petal.phase;
      if (settled) this.euler.set(-Math.PI / 2, 0, petal.phase);
      else this.euler.set(turn, turn * 0.7, petal.phase);
      const world = this.petalWorld.set(focus.x + p.x, floorY + p.y + 0.008, focus.z + p.z);
      this.petalMesh.setMatrixAt(i, this.matrix.compose(world, this.quaternion.setFromEuler(this.euler), this.one));
    });
    this.petalMesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.scene.remove(this.glow.points, this.smoke.points, this.debris.mesh, this.petalMesh, ...this.rings.map((r) => r.mesh));
    this.glow.dispose();
    this.smoke.dispose();
    this.debris.dispose();
    this.petalMesh.geometry.dispose();
    (this.petalMesh.material as THREE.MeshStandardMaterial).map?.dispose();
    (this.petalMesh.material as THREE.Material).dispose();
    for (const ring of this.rings) {
      ring.mesh.geometry.dispose();
      ring.mesh.material.dispose();
    }
  }
}
