/** Builds the two-tier shrine from stage_data.json and applies destruction to it. */
import * as THREE from 'three';
import type { Reflector } from 'three/addons/objects/Reflector.js';
import { createStageState, sideKind, tierOf } from '../engine/stagePhysics';
import type { SideId, StageJson, StageState } from '../engine/types';
import { createBackdrop, type Backdrop } from './stage/backdrop';
import { createStageMaterials, type StageMaterials } from './stage/materials';
import { box, curvedRoof, merged, mesh, paperLantern, railingBay, stoneLantern } from './stage/props';
import { createWetFloor } from './stage/wetFloor';

const BAY = 2;
const SIDES: readonly SideId[] = ['left', 'right', 'front', 'back'];
const SIDE_YAW: Readonly<Record<SideId, number>> = { front: 0, right: Math.PI / 2, back: Math.PI, left: -Math.PI / 2 };

interface Bay {
  side: SideId;
  centre: THREE.Vector3;
  object: THREE.Object3D;
}

export class StageBuilder {
  readonly group = new THREE.Group();
  private readonly materials: StageMaterials;
  private readonly backdrop: Backdrop;
  private readonly upper = new THREE.Group();
  private readonly lower = new THREE.Group();
  private readonly upperY: number;
  private readonly bays: Bay[] = [];
  private readonly lanterns = new Map<string, THREE.Object3D>();
  private readonly corridor = new THREE.Group();
  private readonly lowerSides = new Map<SideId, THREE.Group>();
  private readonly swaying: { object: THREE.Object3D; phase: number }[] = [];
  private readonly lights: { light: THREE.PointLight; base: number; phase: number }[] = [];
  private readonly wetFloor: Reflector;

  constructor(private readonly data: StageJson) {
    this.materials = createStageMaterials(data.lighting.lanternAccentColor);
    this.upperY = tierOf(data, 'TIER_UPPER').elevationMeters;
    this.backdrop = createBackdrop(this.materials);
    this.upper.position.y = this.upperY;
    this.group.add(this.backdrop.group, this.upper, this.lower);
    this.buildGround();
    this.buildDeck();
    this.buildRailings();
    this.buildCorridor();
    this.buildUnderDeck();
    this.buildCourtyard();
    this.buildStoneLanterns();
    const { width, depth } = tierOf(data, 'TIER_UPPER').dimensionsMeters;
    this.wetFloor = createWetFloor(width, depth, 1024);
    this.wetFloor.position.y = 0.006;
    this.upper.add(this.wetFloor);
  }

  setReflections(enabled: boolean): void {
    this.wetFloor.visible = enabled;
  }

  private buildGround(): void {
    const ground = mesh(new THREE.CircleGeometry(75, 48).rotateX(-Math.PI / 2), this.materials.courtyard, false);
    ground.position.y = -0.01;
    this.group.add(ground);
  }

  private buildDeck(): void {
    const { width, depth } = tierOf(this.data, 'TIER_UPPER').dimensionsMeters;
    const deck = mesh(new THREE.BoxGeometry(width + 0.5, 0.22, depth + 0.5), this.materials.deck);
    deck.position.y = -0.11;
    const edge = merged(
      [
        box(width + 0.7, 0.3, 0.2, 0, -0.32, depth / 2 + 0.2),
        box(width + 0.7, 0.3, 0.2, 0, -0.32, -depth / 2 - 0.2),
        box(0.2, 0.3, depth + 0.7, width / 2 + 0.2, -0.32, 0),
        box(0.2, 0.3, depth + 0.7, -width / 2 - 0.2, -0.32, 0),
      ],
      this.materials.wood,
    );
    this.upper.add(deck, edge);
  }

  private buildRailings(): void {
    const { width, depth } = tierOf(this.data, 'TIER_UPPER').dimensionsMeters;
    for (const side of SIDES) {
      if (side === 'left') continue;
      const alongX = side === 'front' || side === 'back';
      const length = alongX ? width : depth;
      const offset = (alongX ? depth : width) / 2 + 0.06;
      const count = Math.round(length / BAY);
      for (let i = 0; i < count; i++) {
        const bay = railingBay(length / count, this.materials, i === count - 1);
        const holder = new THREE.Group();
        holder.rotation.y = SIDE_YAW[side];
        bay.position.set(-length / 2 + (i + 0.5) * (length / count), 0, offset);
        holder.add(bay);
        this.upper.add(holder);
        holder.updateMatrixWorld(true);
        this.bays.push({ side, object: bay, centre: bay.getWorldPosition(new THREE.Vector3()) });
      }
    }
  }

  /** Covered gallery along the left edge: pillars, lit lattice wall, roof and lanterns. */
  private buildCorridor(): void {
    const { width, depth } = tierOf(this.data, 'TIER_UPPER').dimensionsMeters;
    const x0 = -width / 2;
    const floor = mesh(new THREE.BoxGeometry(3.4, 0.22, depth + 5), this.materials.deck);
    floor.position.set(x0 - 1.95, -0.1, 0);
    const wall = mesh(new THREE.PlaneGeometry(depth + 5, 3.2), this.materials.litLattice);
    const wallMap = this.materials.litLattice;
    for (const t of [wallMap.map, wallMap.emissiveMap]) {
      if (t) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    }
    const uv = wall.geometry.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 6);
    wall.rotation.y = Math.PI / 2;
    wall.position.set(x0 - 3.4, 1.6, 0);
    const wood: THREE.BufferGeometry[] = [
      box(0.3, 0.36, depth + 5.6, x0 - 0.28, 3.15, 0),
      box(0.12, 0.12, depth + 5, x0 - 0.28, 0.5, 0),
      box(0.12, 0.1, depth + 5, x0 - 0.28, 0.85, 0),
    ];
    for (let i = 0; i <= 5; i++) {
      const z = -depth / 2 - 1.5 + ((depth + 3) * i) / 5;
      wood.push(new THREE.CylinderGeometry(0.19, 0.19, 3.2, 16).translate(x0 - 0.28, 1.6, z));
      wood.push(box(0.55, 0.2, 0.9, x0 - 0.28, 2.9, z));
      wood.push(box(3.4, 0.2, 0.2, x0 - 1.9, 3.05, z));
    }
    for (let i = 0; i < 22; i++) wood.push(box(4.6, 0.09, 0.11, x0 - 1.7, 3.42, -depth / 2 - 2.3 + ((depth + 4.6) * i) / 21));
    const brass = merged(
      Array.from({ length: 6 }, (_, i) =>
        new THREE.CylinderGeometry(0.205, 0.205, 0.32, 16).translate(x0 - 0.28, 0.16, -depth / 2 - 1.5 + ((depth + 3) * i) / 5),
      ),
      this.materials.brass,
    );
    const roof = curvedRoof({ ridge: depth + 3, width: depth + 7.5, depth: 5.6, height: 1.7, upturn: 0.35 }, this.materials);
    roof.rotation.y = Math.PI / 2;
    roof.position.set(x0 - 1.9, 3.5, 0);
    this.corridor.add(floor, wall, merged(wood, this.materials.wood), brass, roof);
    for (let i = 0; i < 4; i++) this.hangLantern(this.corridor, x0 + 0.35, 3.35, -4.5 + i * 3, 0.35);
    this.addLight(this.corridor, x0 + 0.6, 2.4, -3.2, 13);
    this.addLight(this.corridor, x0 + 0.6, 2.4, 3.2, 13);
    this.upper.add(this.corridor);
  }

  private hangLantern(parent: THREE.Object3D, x: number, y: number, z: number, cord: number, scale = 1): void {
    const lantern = paperLantern(this.materials, cord);
    lantern.position.set(x, y, z);
    lantern.scale.setScalar(scale);
    parent.add(lantern);
    this.swaying.push({ object: lantern, phase: x * 1.3 + z });
  }

  private addLight(parent: THREE.Object3D, x: number, y: number, z: number, intensity: number): void {
    const light = new THREE.PointLight(this.data.lighting.lanternAccentColor, intensity, 8, 1.8);
    light.position.set(x, y, z);
    parent.add(light);
    this.lights.push({ light, base: intensity, phase: x + z });
  }

  private buildUnderDeck(): void {
    const { width, depth } = tierOf(this.data, 'TIER_UPPER').dimensionsMeters;
    const group = new THREE.Group();
    const wood: THREE.BufferGeometry[] = [];
    const h = this.upperY - 0.4;
    for (let ix = 0; ix < 4; ix++) {
      for (let iz = 0; iz < 4; iz++) {
        wood.push(box(0.34, h, 0.34, -width / 2 + (width * ix) / 3, h / 2, -depth / 2 + (depth * iz) / 3));
      }
    }
    for (let i = 0; i < 4; i++) {
      const p = -width / 2 + (width * i) / 3;
      for (const y of [1.5, 3]) wood.push(box(0.16, 0.24, depth, p, y, 0), box(width, 0.24, 0.16, 0, y, p));
    }
    group.add(merged(wood, this.materials.darkWood));
    for (const [x, z] of [[width / 2 + 0.35, -3], [width / 2 + 0.35, 3], [-3, depth / 2 + 0.35], [3, depth / 2 + 0.35]] as const) {
      this.hangLantern(group, x, this.upperY - 0.45, z, 0.4, 1.1);
    }
    this.group.add(group);
  }

  /** Courtyard walls are separate per side so the one next to the camera can be hidden. */
  private buildCourtyard(): void {
    const { width, depth } = tierOf(this.data, 'TIER_LOWER').dimensionsMeters;
    for (const side of SIDES) {
      const alongX = side === 'front' || side === 'back';
      const length = alongX ? width : depth;
      const offset = (alongX ? depth : width) / 2 + 0.22;
      const holder = new THREE.Group();
      holder.rotation.y = SIDE_YAW[side];
      const base = mesh(new THREE.BoxGeometry(length + 0.8, 0.55, 0.5), this.materials.stone);
      base.position.set(0, 0.27, offset);
      const panel = mesh(new THREE.BoxGeometry(length + 0.4, 1.7, 0.14), this.materials.lattice);
      panel.position.set(0, 1.4, offset);
      const uv = panel.geometry.getAttribute('uv') as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 8);
      if (this.materials.lattice.map) this.materials.lattice.map.wrapS = THREE.RepeatWrapping;
      const posts = Math.round(length / 2.6);
      const wood = Array.from({ length: posts + 1 }, (_, i) => box(0.24, 2.6, 0.3, -length / 2 + (length * i) / posts, 1.3, offset));
      wood.push(box(length + 0.8, 0.2, 0.36, 0, 2.35, offset));
      const roof = curvedRoof({ ridge: length + 0.4, width: length + 1.8, depth: 1.7, height: 0.5, upturn: 0.12 }, this.materials);
      roof.position.set(0, 2.5, offset);
      holder.add(base, panel, merged(wood, this.materials.wood), roof);
      for (const s of [-0.3, 0.3]) this.hangLantern(holder, s * length, 2.45, offset - 0.65, 0.18, 0.95);
      this.lowerSides.set(side, holder);
      this.lower.add(holder);
    }
    this.addLight(this.lower, -width / 2 + 1.2, 1.9, -depth / 4, 13);
    this.addLight(this.lower, width / 2 - 1.2, 1.9, depth / 4, 13);
  }

  private buildStoneLanterns(): void {
    for (const tierId of ['TIER_UPPER', 'TIER_LOWER'] as const) {
      const state = createStageState(this.data, tierId);
      const parent = tierId === 'TIER_UPPER' ? this.upper : this.lower;
      for (const spot of state.lanterns) {
        const lantern = stoneLantern(this.materials);
        lantern.position.set(spot.x - state.centerX, 0, spot.z - state.centerZ);
        parent.add(lantern);
        this.lanterns.set(spot.id, lantern);
      }
    }
  }

  // --- runtime -------------------------------------------------------------

  /** Bring visuals in line with the engine's stage (tier position, broken pieces). */
  sync(state: StageState): void {
    if (state.tierId === 'TIER_LOWER') this.lower.position.set(state.centerX, 0, state.centerZ);
    else this.lower.position.set(tierOf(this.data, 'TIER_UPPER').dimensionsMeters.width / 2 + 9, 0, 0);
    for (const lantern of state.lanterns) {
      const object = this.lanterns.get(lantern.id);
      if (object) object.visible = !lantern.broken;
    }
  }

  repairAll(): void {
    for (const bay of this.bays) bay.object.visible = true;
    for (const lantern of this.lanterns.values()) lantern.visible = true;
  }

  /** Remove the bays around the point of impact; returns their world centres for debris. */
  breakRailing(side: SideId, point: THREE.Vector3): THREE.Vector3[] {
    const broken = this.bays
      .filter((bay) => bay.side === side && bay.object.visible)
      .sort((a, b) => a.centre.distanceTo(point) - b.centre.distanceTo(point))
      .slice(0, 2);
    for (const bay of broken) bay.object.visible = false;
    return broken.map((bay) => bay.centre.clone());
  }

  update(time: number, camera: THREE.Vector3, stage: StageState): void {
    this.backdrop.update(time);
    for (const { object, phase } of this.swaying) {
      object.rotation.z = Math.sin(time * 1.1 + phase) * 0.05;
      object.rotation.x = Math.sin(time * 0.8 + phase * 2) * 0.03;
    }
    for (const { light, base, phase } of this.lights) {
      light.intensity = base * (0.92 + 0.08 * Math.sin(time * 7 + phase) * Math.sin(time * 3.1 + phase));
    }
    this.hideOccluders(camera, stage);
  }

  /** The wall between camera and fighters would block the view, so it is skipped. */
  private hideOccluders(camera: THREE.Vector3, stage: StageState): void {
    const isLower = stage.tierId === 'TIER_LOWER';
    const x = camera.x - stage.centerX;
    const z = camera.z - stage.centerZ;
    this.corridor.visible = isLower || x > -stage.halfWidth - 0.1;
    const outside: Record<SideId, boolean> = {
      left: x < -stage.halfWidth + 0.4,
      right: x > stage.halfWidth - 0.4,
      front: z > stage.halfDepth - 0.4,
      back: z < -stage.halfDepth + 0.4,
    };
    for (const [side, object] of this.lowerSides) object.visible = !isLower || !outside[side];
    // Railings are see-through, but posts right in front of the lens are distracting.
    if (isLower) return;
    for (const bay of this.bays) {
      const kind = sideKind(stage.tierId, bay.side);
      if (stage.brokenSide === null || kind === 'RAIL') bay.object.visible = bay.centre.distanceTo(camera) > 1.6;
    }
  }

  /** Hide the deck while the camera sits beneath it during the courtyard fight. */
  setUpperVisible(visible: boolean): void {
    this.upper.visible = visible;
  }

  dispose(): void {
    this.group.traverse((node) => {
      if (node instanceof THREE.Mesh) node.geometry.dispose();
    });
    for (const material of Object.values(this.materials)) {
      material.map?.dispose();
      material.dispose();
    }
    this.wetFloor.dispose();
  }
}
