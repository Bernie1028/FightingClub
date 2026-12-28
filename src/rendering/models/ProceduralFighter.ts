/** Generated character: one continuous skinned body, cut-to-fit clothes, sculpted head, simulated hair and sash. */
import * as THREE from 'three';
import { jerseyKnit, silkWeave } from '../surfaceMaps';
import { paint } from '../textures';
import { bandCut, type BodyMesh, BodyRig, createBodyMesh, garmentGeometry, type GarmentCut, pipingCut, shortsCut, skinGeometry, topCut } from './bodyMesh';
import { MaterialKit, SKIN_ROUGHNESS } from './characterMaterials';
import { type Capsule, Chain, HairTail, type LockSpec, Ribbon } from './dynamics';
import type { FighterModel, ModelFrame } from './FighterModel';
import { buildLimbGear } from './gear';
import { SIDE_LOCK, tailLocks } from './hair';
import { buildHead, hairMaterial } from './headAssembly';
import { TAIL_ANCHOR } from './headParts';
import type { Appearance } from './outfits';
import { PartAssembler } from './PartAssembler';
import { bindJoints, BODY, BODY_PIVOT, BONES, type BoneName, createJointSet, type JointSet, solvePose } from './skeleton';

interface TailPart {
  chain: Chain;
  bone: BoneName;
  anchor: THREE.Vector3;
  rest: THREE.Vector3;
  side: THREE.Vector3;
  sync(side: THREE.Vector3, bulge: THREE.Vector3): void;
  collides: boolean;
}

const vec = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

/** Meshing a body takes a moment, and rematches reuse the same shapes. */
const bodyCache = new Map<string, BodyMesh>();

function bodyMeshFor({ shoulderX, bulk, definition }: Appearance): BodyMesh {
  const key = [shoulderX, bulk, definition].join('/');
  const cached = bodyCache.get(key);
  if (cached) return cached;
  const mesh = createBodyMesh({ shoulderX, armScale: bulk, legScale: 0.5 + bulk * 0.5, definition });
  bodyCache.set(key, mesh);
  return mesh;
}

export class ProceduralFighter implements FighterModel {
  readonly object = new THREE.Group();
  readonly worldObject = new THREE.Group();
  /** Rotates the whole body around its centre of mass. */
  private readonly pivot = new THREE.Group();
  private readonly inner = new THREE.Group();
  private readonly bones: Record<BoneName, THREE.Bone>;
  private readonly skeleton: THREE.Skeleton;
  private readonly joints = createJointSet();
  private readonly kit: MaterialKit;
  private readonly rig: BodyRig;
  private readonly tails: TailPart[] = [];
  private readonly colliders: Capsule[] = [
    { a: vec(0, 0, 0), b: vec(0, 0, 0), radius: 0.115 },
    { a: vec(0, 0, 0), b: vec(0, 0, 0), radius: 0.115 },
    { a: vec(0, 0, 0), b: vec(0, 0, 0), radius: 0.085 },
    { a: vec(0, 0, 0), b: vec(0, 0, 0), radius: 0.085 },
    { a: vec(0, 0, 0), b: vec(0, 0, 0), radius: 0.15 },
    { a: vec(0, 0, 0), b: vec(0, 0, 0), radius: 0.095 },
  ];

  constructor(private readonly look: Appearance) {
    this.kit = new MaterialKit(look.rim);
    this.object.scale.setScalar(look.heightCm / 100 / BODY.referenceHeight);
    this.pivot.position.copy(BODY_PIVOT);
    this.inner.position.copy(BODY_PIVOT).negate();
    this.pivot.add(this.inner);
    this.object.add(this.pivot);

    const bind = bindJoints(look);
    this.bones = Object.fromEntries(
      BONES.map((name) => {
        const bone = new THREE.Bone();
        bone.name = name;
        bone.position.copy(bind[name].position);
        this.inner.add(bone);
        return [name, bone];
      }),
    ) as Record<BoneName, THREE.Bone>;
    // Bone inverses must be taken in character space, without the height scale.
    const inverses = BONES.map((name) => new THREE.Matrix4().makeTranslation(bind[name].position.clone().negate()));
    this.skeleton = new THREE.Skeleton(BONES.map((name) => this.bones[name]), inverses);
    this.rig = new BodyRig(this.bones, this.inner, bind);

    this.buildBody();
    const hair = hairMaterial(look, this.kit);
    this.buildParts(bind, hair);
    this.buildHairDynamics(hair);
    this.buildSashDynamics();
  }

  // --- construction --------------------------------------------------------

  private skinned(geometry: THREE.BufferGeometry, material: THREE.Material, skeleton: THREE.Skeleton): void {
    const mesh = new THREE.SkinnedMesh(this.kit.own(geometry), material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    this.inner.add(mesh);
    mesh.bind(skeleton, new THREE.Matrix4());
  }

  private buildBody(): void {
    const { top, bottom, sash, face } = this.look;
    const body = bodyMeshFor(this.look);
    const skin = this.kit.create({ color: face.skin, vertexColors: true, roughness: SKIN_ROUGHNESS }, 'skin');
    this.skinned(skinGeometry(body), skin, this.rig.skeleton);
    const wear = (cut: GarmentCut, material: THREE.Material): void => this.skinned(garmentGeometry(body, cut), material, this.rig.skeleton);
    wear(topCut(top.range, top.thickness), this.fabric({ map: paint(2048, 1024, top.painter, { repeat: [1, 1] }), alphaTest: 0.5 }));
    wear(shortsCut(sash ? 1.0 : 1.03, bottom.legLength, 0.011), this.fabric({ map: paint(2048, 512, bottom.painter, { repeat: [1, 1] }) }));
    if (top.piping) wear(pipingCut(top.range, top.thickness + 0.0025), this.fabric({ color: top.piping }));
    if (sash) wear(bandCut(0.985, 1.05, 0.018), this.fabric({ color: sash.color }));
  }

  /** The outfit's main cloth: glossy silk or matte sports jersey. */
  private fabric(params: THREE.MeshPhysicalMaterialParameters): THREE.MeshPhysicalMaterial {
    const { kind, sheen } = this.look.fabric;
    const isSilk = kind === 'silk';
    return this.kit.create({
      side: THREE.DoubleSide,
      // The weave maps carry the actual roughness.
      roughness: 1,
      sheen: isSilk ? 0.8 : 0.35,
      sheenColor: new THREE.Color(sheen),
      sheenRoughness: isSilk ? 0.32 : 0.7,
      ...(isSilk ? this.kit.detail('silk', () => silkWeave([14, 6]), 0.8) : this.kit.detail('jersey', () => jerseyKnit([26, 10]), 0.9)),
      ...params,
    });
  }

  private buildParts(bind: JointSet, hair: THREE.Material): void {
    const parts = new PartAssembler(bind);
    buildLimbGear(this.look, this.kit, parts);
    buildHead(this.look, this.kit, parts, hair);
    if (this.look.sash) this.buildKnots(parts, this.look.sash.color);
    for (const { geometry, material } of parts.build()) this.skinned(geometry, material, this.skeleton);
  }

  private buildKnots(parts: PartAssembler, color: string): void {
    const cloth = this.fabric({ color });
    const knot = parts.rigid('hips', new THREE.SphereGeometry(0.028, 20, 16), cloth);
    knot.position.set(0, 1.015 - BODY.hipsY, 0.112);
    knot.scale.set(1.15, 0.9, 0.7);
    for (const s of [-1, 1]) {
      const loop = parts.rigid('hips', new THREE.TorusGeometry(0.05, 0.017, 12, 28), cloth);
      loop.position.set(s * 0.062, 1.03 - BODY.hipsY, -0.125);
      loop.scale.set(1.25, 0.72, 1.6);
      loop.rotation.set(0, s * 0.35, s * 0.35);
    }
  }

  private addTail(part: TailPart, mesh: THREE.Mesh): void {
    this.tails.push(part);
    this.worldObject.add(mesh);
    this.kit.own(mesh.geometry);
  }

  private addRibbon(options: { bone: BoneName; anchor: THREE.Vector3; rest: THREE.Vector3; length: number; width: (t: number) => number; material: THREE.Material; stiffness?: number; segments?: number; collides?: boolean }): void {
    const chain = new Chain({ segments: options.segments ?? 8, length: options.length, stiffness: options.stiffness ?? 0.05, damping: 0.95, gravity: 7 });
    const ribbon = new Ribbon(chain, options.material, options.width);
    this.addTail(
      {
        chain,
        bone: options.bone,
        anchor: options.anchor,
        rest: options.rest,
        side: vec(1, 0, 0),
        collides: options.collides ?? true,
        sync: (side, bulge) => ribbon.sync(side, bulge),
      },
      ribbon.mesh,
    );
  }

  private addHair(options: { anchor: THREE.Vector3; rest: THREE.Vector3; length: number; locks: readonly LockSpec[]; segments: number; stiffness: number; collides: boolean }, material: THREE.Material): void {
    const { anchor, rest, length, locks, segments, stiffness, collides } = options;
    const chain = new Chain({ segments, length, stiffness, damping: 0.95, gravity: 12 });
    const tail = new HairTail(chain, material, locks);
    this.addTail({ chain, bone: 'head', anchor, rest, side: vec(1, 0, 0), collides, sync: (side) => tail.sync(side) }, tail.mesh);
  }

  private buildHairDynamics(material: THREE.Material): void {
    const { hair, ribbon } = this.look;
    this.addHair(
      { anchor: TAIL_ANCHOR.clone().add(vec(0, 0.004, -0.01)), rest: vec(0, -0.15, -0.7).normalize(), length: hair.tailLength, locks: tailLocks(hair.style), segments: 10, stiffness: 0.02, collides: true },
      material,
    );
    const { anchor, length, radius, wave } = SIDE_LOCK[hair.style];
    const locks = [0, 1, 2].map((i): LockSpec => ({ offset: [0, (i - 1) * radius * 1.1], radius: radius * (1 - i * 0.12), length: 1 - i * 0.13, wave, phase: i * 1.9 }));
    for (const s of [-1, 1]) {
      this.addHair({ anchor: vec(s * anchor[0], anchor[1], anchor[2]), rest: vec(s * 0.05, -1, 0.05).normalize(), length, locks, segments: 6, stiffness: 0.14, collides: false }, material);
    }
    if (!ribbon) return;
    const silk = this.fabric({ color: ribbon });
    for (const s of [-1, 1]) {
      this.addRibbon({ bone: 'head', anchor: TAIL_ANCHOR.clone().add(vec(s * 0.02, 0, -0.012)), rest: vec(s * 0.6, 0, -0.6).normalize(), length: 0.27, width: () => 0.02, material: silk });
    }
  }

  private buildSashDynamics(): void {
    const { sash } = this.look;
    if (!sash) return;
    const white = this.fabric({ color: sash.color });
    const panel = this.fabric({ map: panelTexture(sash.panel, sash.trim) });
    const down = vec(0, -1, 0);
    const y = 1.0 - BODY.hipsY;
    this.addRibbon({ bone: 'hips', anchor: vec(0, y, 0.122), rest: vec(0, -1, 0.12).normalize(), length: 0.33, width: (t) => 0.17 + t * 0.035, material: panel, stiffness: 0.2 });
    this.addRibbon({ bone: 'hips', anchor: vec(0, y, -0.128), rest: vec(0, -1, -0.12).normalize(), length: 0.31, width: (t) => 0.18 + t * 0.035, material: panel, stiffness: 0.2 });
    for (const s of [-1, 1]) {
      this.addRibbon({ bone: 'hips', anchor: vec(s * 0.018, y + 0.01, 0.138), rest: down, length: 0.25, width: (t) => 0.034 + t * 0.03, material: white });
      this.addRibbon({ bone: 'hips', anchor: vec(s * 0.04, y + 0.02, -0.145), rest: vec(s * 0.3, -1, -0.3).normalize(), length: 0.66, width: (t) => 0.05 + t * 0.06, material: white, segments: 11 });
    }
  }

  // --- per frame -----------------------------------------------------------

  private readonly rootQ = new THREE.Quaternion();
  private readonly euler = new THREE.Euler();
  private readonly tmpA = new THREE.Vector3();
  private readonly tmpSide = new THREE.Vector3();
  private readonly tmpBulge = new THREE.Vector3();
  private readonly tmpRest = new THREE.Vector3();
  private readonly tmpQ = new THREE.Quaternion();

  update({ pose, deltaSeconds, floorY }: ModelFrame): void {
    this.pivot.position.copy(BODY_PIVOT).add(this.tmpA.fromArray(pose.root));
    this.pivot.quaternion.copy(this.rootQ.setFromEuler(this.euler.set(pose.rootRot[0], pose.rootRot[1], pose.rootRot[2], 'YXZ')));
    solvePose(pose, this.look, this.joints);
    for (const name of BONES) {
      this.bones[name].position.copy(this.joints[name].position);
      this.bones[name].quaternion.copy(this.joints[name].quaternion);
    }
    this.rig.update(this.joints);
    this.object.updateMatrixWorld(true);
    this.updateColliders();
    for (const tail of this.tails) {
      const bone = this.bones[tail.bone];
      bone.getWorldQuaternion(this.tmpQ);
      const anchor = this.tmpA.copy(tail.anchor).applyMatrix4(bone.matrixWorld);
      this.tmpRest.copy(tail.rest).applyQuaternion(this.tmpQ);
      this.tmpSide.copy(tail.side).applyQuaternion(this.tmpQ);
      this.tmpBulge.set(0, 0, tail.anchor.z >= 0 ? 1 : -1).applyQuaternion(this.tmpQ);
      tail.chain.update(anchor, this.tmpRest, deltaSeconds, tail.collides ? this.colliders : [], floorY);
      tail.sync(this.tmpSide, this.tmpBulge);
    }
  }

  private updateColliders(): void {
    const at = (bone: BoneName, out: THREE.Vector3): void => void out.setFromMatrixPosition(this.bones[bone].matrixWorld);
    const [thighL, thighR, shinL, shinR, torso, skull] = this.colliders as [Capsule, Capsule, Capsule, Capsule, Capsule, Capsule];
    at('thighL', thighL.a);
    at('shinL', thighL.b);
    at('thighR', thighR.a);
    at('shinR', thighR.b);
    at('shinL', shinL.a);
    at('footL', shinL.b);
    at('shinR', shinR.a);
    at('footR', shinR.b);
    at('chest', torso.a);
    at('neck', torso.b);
    torso.radius = 0.125;
    at('neck', skull.a);
    skull.b.set(0, 0.09, -0.01).applyMatrix4(this.bones.head.matrixWorld);
  }

  getBoneWorldPosition(bone: BoneName, target: THREE.Vector3): THREE.Vector3 {
    return target.setFromMatrixPosition(this.bones[bone].matrixWorld);
  }

  setFlash(color: THREE.ColorRepresentation, amount: number): void {
    this.kit.setFlash(color, amount);
  }

  setLayeredMaterials(enabled: boolean): void {
    this.kit.setLayered(enabled);
  }

  resetDynamics(): void {
    for (const tail of this.tails) tail.chain.reset();
  }

  dispose(): void {
    this.kit.dispose();
    this.skeleton.dispose();
    this.rig.dispose();
  }
}

function panelTexture(color: string, trim: string): THREE.Texture {
  return paint(256, 512, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, w, 0);
    [0, 0.25, 0.5, 0.75, 1].forEach((stop, i) => g.addColorStop(stop, `rgba(255,255,255,${i % 2 ? 0.32 : 0})`));
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = trim;
    ctx.lineWidth = 44;
    ctx.strokeRect(0, -40, w, h + 34);
    ctx.lineWidth = 3;
    ctx.globalAlpha = 0.5;
    for (let i = 0; i < 3; i++) ctx.strokeRect(46 + i * 12, h - 130 + i * 12, w - 92 - i * 24, 76 - i * 24);
  });
}
