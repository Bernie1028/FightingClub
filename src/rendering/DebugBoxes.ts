/** Hurtbox / hitbox / throw-range overlay for tuning. Uses the engine's own geometry helpers. */
import * as THREE from 'three';
import { hurtSpan } from '../engine/combatResolver';
import { HIT_HALF_WIDTH, HURT_RADIUS, LEVEL_SPAN } from '../engine/constants';
import { currentMove, type TickContext } from '../engine/context';
import type { FighterState, GameData, MatchState } from '../engine/types';

const COLORS = { hurt: '#3fa7ff', invulnerable: '#9aa4b2', hit: '#ff3b30', startup: '#ffb020', throw: '#c86bff', hold: '#3df0c0' } as const;

interface BoxView {
  mesh: THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>;
  edges: THREE.LineSegments<THREE.EdgesGeometry, THREE.LineBasicMaterial>;
}

function createBox(): BoxView {
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.22, depthWrite: false, depthTest: false, fog: false }));
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geometry), new THREE.LineBasicMaterial({ depthTest: false, fog: false }));
  mesh.renderOrder = 20;
  edges.renderOrder = 21;
  mesh.add(edges);
  return { mesh, edges };
}

export class DebugBoxes {
  readonly group = new THREE.Group();
  private readonly hurt = [createBox(), createBox()] as const;
  private readonly attack = [createBox(), createBox()] as const;

  constructor(private readonly data: GameData) {
    for (const box of [...this.hurt, ...this.attack]) this.group.add(box.mesh);
    this.group.visible = false;
  }

  private place(box: BoxView, fighter: FighterState, floorY: number, span: readonly [number, number], near: number, far: number, halfWidth: number, color: string): void {
    box.mesh.visible = true;
    box.mesh.material.color.set(color);
    box.edges.material.color.set(color);
    box.mesh.rotation.y = fighter.facing;
    const mid = (near + far) / 2;
    box.mesh.position.set(fighter.pos.x + Math.sin(fighter.facing) * mid, floorY + (span[0] + span[1]) / 2, fighter.pos.z + Math.cos(fighter.facing) * mid);
    box.mesh.scale.set(halfWidth * 2, Math.max(0.02, span[1] - span[0]), far - near);
  }

  update(state: MatchState): void {
    if (!this.group.visible) return;
    const ctx: TickContext = { data: this.data, state };
    for (const fighter of state.fighters) {
      const floorY = state.stage.floorY;
      const evading = fighter.action === 'SIDESTEP' || fighter.action === 'GETUP' || fighter.action === 'GRAPPLED' || fighter.action === 'GRAPPLING';
      this.place(this.hurt[fighter.index], fighter, floorY, hurtSpan(ctx, fighter), -HURT_RADIUS, HURT_RADIUS, HURT_RADIUS, evading ? COLORS.invulnerable : COLORS.hurt);
      const box = this.attack[fighter.index];
      box.mesh.visible = false;
      const move = currentMove(ctx, fighter);
      if (move?.kind === 'strike' && fighter.action === 'STRIKE') {
        const active = fighter.frame >= move.frames.startup && fighter.frame < move.frames.startup + move.frames.active;
        if (fighter.frame < move.frames.startup + move.frames.active) {
          this.place(box, fighter, floorY, LEVEL_SPAN[move.level], 0, move.reach, HIT_HALF_WIDTH, active ? COLORS.hit : COLORS.startup);
        }
      } else if (move?.kind === 'throw' && fighter.action === 'THROW' && fighter.frame < move.frames.startup + move.frames.active) {
        this.place(box, fighter, floorY, move.type === 'LOW_THROW' ? [0.3, 1] : [0.9, 1.6], 0, move.reach, 0.3, COLORS.throw);
      } else if (move?.kind === 'hold' && fighter.action === 'HOLD' && fighter.frame <= move.window[1]) {
        const level = move.type === 'HOLD_HIGH' ? 'HIGH' : move.type === 'HOLD_LOW' ? 'LOW' : 'MID';
        this.place(box, fighter, floorY, LEVEL_SPAN[level], 0.1, 0.55, 0.3, COLORS.hold);
      }
    }
  }

  dispose(): void {
    for (const { mesh, edges } of [...this.hurt, ...this.attack]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
      edges.geometry.dispose();
      edges.material.dispose();
    }
  }
}
