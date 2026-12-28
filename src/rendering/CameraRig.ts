/** Fight camera: frames both fighters, reacts to hits, and cuts in for big moments. */
import * as THREE from 'three';
import type { MatchState } from '../engine/types';
import { type BeatKind, CinematicBeat } from './CinematicBeat';

interface Shot {
  target: THREE.Vector3;
  /** Direction from the target to the camera on the ground plane. */
  yaw: number;
  distance: number;
  height: number;
  /** Follow speed; higher is snappier. */
  speed: number;
}

const MIN_DISTANCE = 3.5;
const MAX_DISTANCE = 8.5;
const SHAKE_DECAY = 6;

export class CameraRig {
  /** Point the lights and shadows should follow. */
  readonly focus = new THREE.Vector3(0, 5, 0);
  private readonly position = new THREE.Vector3(0, 6, 8);
  private yaw = 0;
  private distance = 7;
  private height = 1.3;
  private shake = 0;
  private time = 0;
  private snap = true;
  private readonly beat = new CinematicBeat();
  private readonly baseFov: number;

  constructor(private readonly camera: THREE.PerspectiveCamera) {
    this.baseFov = camera.fov;
  }

  /** Short push-in and orbit on a decisive moment. */
  emphasize(kind: BeatKind): void {
    this.beat.play(kind);
  }

  addShake(amount: number): void {
    this.shake = Math.min(1.2, this.shake + amount);
  }

  cut(): void {
    this.beat.stop();
    this.snap = true;
  }

  update(state: MatchState, delta: number, mode: 'fight' | 'title'): void {
    this.time += delta;
    const shot = mode === 'title' ? this.titleShot(state) : this.shotFor(state);
    const k = this.snap ? 1 : 1 - Math.exp(-shot.speed * delta);
    this.snap = false;
    this.focus.lerp(shot.target, k);
    const turn = Math.atan2(Math.sin(shot.yaw - this.yaw), Math.cos(shot.yaw - this.yaw));
    this.yaw += turn * k;
    this.distance += (shot.distance - this.distance) * k;
    this.height += (shot.height - this.height) * k;
    // The railing drop has its own directed shots.
    if (state.drop) this.beat.stop();
    const beat = this.beat.update(delta);
    const yaw = this.yaw + beat.orbit;
    const distance = this.distance * (1 - beat.push);
    this.setFov(this.baseFov - beat.zoom);
    this.position.set(this.focus.x + Math.sin(yaw) * distance, this.focus.y + this.height - beat.lower, this.focus.z + Math.cos(yaw) * distance);
    this.position.y = Math.max(this.position.y, state.stage.floorY + 0.35);
    this.camera.position.copy(this.position);
    this.camera.lookAt(this.focus);
    this.applyShake(delta);
  }

  private setFov(fov: number): void {
    if (Math.abs(this.camera.fov - fov) < 0.01) return;
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
  }

  private applyShake(delta: number): void {
    this.shake = Math.max(0, this.shake - this.shake * SHAKE_DECAY * delta - delta * 0.05);
    if (this.shake <= 0.002) return;
    const s = this.shake * 0.11;
    const t = this.time * 47;
    this.camera.position.x += Math.sin(t) * s;
    this.camera.position.y += Math.sin(t * 1.31 + 1) * s;
    this.camera.rotateZ(Math.sin(t * 0.83 + 2) * s * 0.12);
  }

  private bodyCentre(state: MatchState, index: 0 | 1): THREE.Vector3 {
    const { pos } = state.fighters[index];
    return new THREE.Vector3(pos.x, state.stage.floorY + pos.y + 1, pos.z);
  }

  /** Yaw of the engine's camera axis, perpendicular to the line between the fighters. */
  private baseYaw(state: MatchState): number {
    return Math.atan2(-state.viewRight.z, state.viewRight.x);
  }

  private shotFor(state: MatchState): Shot {
    const a = this.bodyCentre(state, 0);
    const b = this.bodyCentre(state, 1);
    const yaw = this.baseYaw(state);
    if (state.drop) return this.dropShot(state, yaw);
    if (state.phase === 'INTRO') return this.introShot(state, a, b, yaw);
    if (state.phase === 'MATCH_END' || (state.phase === 'KO' && state.phaseFrame > 80)) return this.winnerShot(state, yaw);
    const gap = a.distanceTo(b);
    // Narrow screens need more distance to keep both fighters in frame.
    const aspect = Math.max(0.6, this.camera.aspect);
    const fit = ((gap + 1.9) / 2 / Math.tan(THREE.MathUtils.degToRad(this.baseFov / 2)) / aspect) * 1.02;
    const target = a.clone().add(b).multiplyScalar(0.5);
    target.y = THREE.MathUtils.lerp(target.y, state.stage.floorY + 1.05, 0.45);
    const distance = THREE.MathUtils.clamp(fit, MIN_DISTANCE, MAX_DISTANCE);
    if (state.grapple) {
      const t = state.grapple.frame / state.grapple.duration;
      const arc = Math.sin(t * Math.PI);
      target.y += arc * 0.3;
      return { target, yaw: yaw + arc * 0.6, distance: Math.max(3.9, distance), height: 0.35, speed: 6 };
    }
    return { target, yaw, distance, height: 0.42 + gap * 0.06, speed: 7 };
  }

  private introShot(state: MatchState, a: THREE.Vector3, b: THREE.Vector3, yaw: number): Shot {
    const mid = a.clone().add(b).multiplyScalar(0.5);
    if (state.round > 1) return { target: mid, yaw, distance: 5.6, height: 0.7, speed: 4 };
    const f = state.phaseFrame;
    if (f < 55 || f < 110) {
      const who = f < 55 ? a : b;
      const sign = f < 55 ? 1 : -1;
      if (f === 1 || f === 55) this.snap = true;
      const local = (f % 55) / 55;
      return { target: who.clone().add(new THREE.Vector3(0, 0.25, 0)), yaw: yaw + sign * (0.95 - local * 0.35), distance: 2.7 - local * 0.4, height: 0.1, speed: 5 };
    }
    if (f === 110) this.snap = true;
    return { target: mid, yaw, distance: 5.4, height: 0.6, speed: 5 };
  }

  private winnerShot(state: MatchState, yaw: number): Shot {
    const winner = state.roundWinner;
    if (winner !== 0 && winner !== 1) return { target: this.bodyCentre(state, 0).add(this.bodyCentre(state, 1)).multiplyScalar(0.5), yaw, distance: 6, height: 0.6, speed: 3 };
    const target = this.bodyCentre(state, winner).add(new THREE.Vector3(0, 0.22, 0));
    const orbit = state.phase === 'MATCH_END' ? Math.sin(this.time * 0.25) * 0.35 : 0;
    return { target, yaw: yaw + orbit, distance: 3.1, height: 0.02, speed: 2.6 };
  }

  /** Look back up at the broken railing, then follow the body down to the courtyard. */
  private dropShot(state: MatchState, yaw: number): Shot {
    const drop = state.drop!;
    const victim = this.bodyCentre(state, drop.victim);
    const outward = Math.atan2(drop.victimTo.x - drop.victimFrom.x, drop.victimTo.z - drop.victimFrom.z);
    if (drop.frame <= 1) this.snap = true;
    if (drop.frame < 58) return { target: victim, yaw: outward - 0.55, distance: 5.2, height: -0.4 - drop.frame * 0.012, speed: 9 };
    if (drop.frame === 58) this.snap = true;
    // Stay on the falling body; bring the attacker in only once they have jumped down too.
    const attacker = this.bodyCentre(state, drop.victim === 0 ? 1 : 0);
    const hasLanded = attacker.y < state.stage.floorY + 1.6;
    const centre = victim.lerp(attacker, hasLanded ? 0.45 : 0);
    return { target: centre, yaw, distance: 6, height: 0.9, speed: 3.2 };
  }

  private titleShot(state: MatchState): Shot {
    return {
      target: new THREE.Vector3(0.4, state.stage.floorY + 1.9, 0),
      yaw: Math.sin(this.time * 0.07) * 0.5 + 0.12,
      distance: 8.4,
      height: 0.25,
      speed: 2,
    };
  }
}
