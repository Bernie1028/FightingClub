/** Generated character: skinned body and clothes, sculpted head, simulated hair and sash. */
import * as THREE from 'three';
import { hairStreaks, paint } from '../textures';
import { armRings, jointWeights, legRings, TORSO, torsoWeights } from './bodyProfiles';
import { type Capsule, Chain, HairTail, type LockSpec, Ribbon } from './dynamics';
import type { FighterModel, ModelFrame } from './FighterModel';
import { EAR_POSITION, faceTexture, fringeGeometries, hairCapGeometry, headGeometry, TAIL_ANCHOR } from './headParts';
import { loft, type Ring } from './loft';
import type { Appearance } from './outfits';
import { bindJoints, BODY, BODY_PIVOT, BONES, type BoneName, createJointSet, solvePose } from './skeleton';

interface RimUniforms {
  rimColor: { value: THREE.Color };
  rimStrength: { value: number };
  flashColor: { value: THREE.Color };
  flashAmount: { value: number };
}

/** Moonlit fresnel edge plus the hit flash, injected into the standard material. */
function addRim(material: THREE.MeshStandardMaterial, uniforms: RimUniforms): THREE.MeshStandardMaterial {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 rimColor; uniform float rimStrength; uniform vec3 flashColor; uniform float flashAmount;`,
      )
      .replace(
        '#include <opaque_fragment>',
        `float rim = pow(1.0 - saturate(dot(normalize(vViewPosition), normal)), 3.2);
        outgoingLight += rimColor * rim * rimStrength;
        outgoingLight = mix(outgoingLight, flashColor, flashAmount);
        #include <opaque_fragment>`,
      );
  };
  return material;
}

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

export class ProceduralFighter implements FighterModel {
  readonly object = new THREE.Group();
  readonly worldObject = new THREE.Group();
  /** Rotates the whole body around its centre of mass. */
  private readonly pivot = new THREE.Group();
  private readonly inner = new THREE.Group();
  private readonly bones: Record<BoneName, THREE.Bone>;
  private readonly skeleton: THREE.Skeleton;
  private readonly joints = createJointSet();
  private readonly rim: RimUniforms;
  private readonly tails: TailPart[] = [];
  private readonly disposables: { dispose(): void }[] = [];
  private readonly colliders: Capsule[] = [
    { a: vec(0, 0, 0), b: vec(0, 0, 0), radius: 0.115 },
    { a: vec(0, 0, 0), b: vec(0, 0, 0), radius: 0.115 },
    { a: vec(0, 0, 0), b: vec(0, 0, 0), radius: 0.085 },
    { a: vec(0, 0, 0), b: vec(0, 0, 0), radius: 0.085 },
    { a: vec(0, 0, 0), b: vec(0, 0, 0), radius: 0.15 },
    { a: vec(0, 0, 0), b: vec(0, 0, 0), radius: 0.095 },
  ];

  constructor(private readonly look: Appearance) {
    this.rim = {
      rimColor: { value: new THREE.Color(look.rim) },
      rimStrength: { value: 0.38 },
      flashColor: { value: new THREE.Color('#ffffff') },
      flashAmount: { value: 0 },
    };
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
    this.object.updateMatrixWorld(true);
    // Bone inverses must be taken in character space, without the height scale.
    const inverses = BONES.map((name) => new THREE.Matrix4().makeTranslation(bind[name].position.clone().negate()));
    this.skeleton = new THREE.Skeleton(BONES.map((name) => this.bones[name]), inverses);

    this.buildBody();
    this.buildClothes();
    this.buildLimbGear();
    this.buildHead();
    this.buildDynamics();
  }

  // --- construction --------------------------------------------------------

  private material(params: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
    const material = addRim(new THREE.MeshStandardMaterial(params), this.rim);
    this.disposables.push(material);
    if (params.map) this.disposables.push(params.map);
    return material;
  }

  private skinned(geometry: THREE.BufferGeometry, material: THREE.Material): THREE.SkinnedMesh {
    const mesh = new THREE.SkinnedMesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    this.inner.add(mesh);
    mesh.bind(this.skeleton, new THREE.Matrix4());
    this.disposables.push(geometry);
    return mesh;
  }

  private rigid(bone: BoneName, geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    this.bones[bone].add(mesh);
    this.disposables.push(geometry);
    return mesh;
  }

  private limb(side: 'L' | 'R', kind: 'arm' | 'leg', material: THREE.Material, range?: [number, number], thickness = 0): void {
    const sign = side === 'L' ? 1 : -1;
    const isArm = kind === 'arm';
    const rings = isArm ? armRings(this.look.bulk) : legRings(this.look.bulk);
    const topY = isArm ? BODY.shoulderY : BODY.hipJointY;
    const weights = isArm
      ? jointWeights(`upperArm${side}`, `foreArm${side}`, BODY.shoulderY - BODY.upperArm)
      : jointWeights(`thigh${side}`, `shin${side}`, BODY.hipJointY - BODY.thigh, 0.055);
    const geometry = loft(rings, {
      weights,
      thickness,
      segments: 22,
      rows: range ? 14 : 44,
      ...(range ? { range: [topY - range[1], topY - range[0]] as [number, number] } : {}),
    });
    geometry.translate(sign * (isArm ? this.look.shoulderX : BODY.hipJointX), 0, 0);
    this.skinned(geometry, material);
  }

  private buildBody(): void {
    const { skin } = this.look.face;
    const torsoMap = paint(1024, 1024, (ctx, w, h) => {
      ctx.fillStyle = skin;
      ctx.fillRect(0, 0, w, h);
      // Soft midline, navel and collarbones.
      const yOf = (y: number): number => h * (1 - (y - 0.79) / 0.75);
      ctx.strokeStyle = 'rgba(140,75,50,0.28)';
      ctx.lineCap = 'round';
      ctx.filter = 'blur(5px)';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(w / 2, yOf(1.17));
      ctx.lineTo(w / 2, yOf(1.06));
      for (const s of [-1, 1]) {
        ctx.moveTo(w / 2 + s * w * 0.075, yOf(1.15));
        ctx.quadraticCurveTo(w / 2 + s * w * 0.085, yOf(1.08), w / 2 + s * w * 0.06, yOf(0.99));
        ctx.moveTo(w / 2 + s * w * 0.03, yOf(1.405));
        ctx.lineTo(w / 2 + s * w * 0.17, yOf(1.385));
      }
      ctx.stroke();
      ctx.filter = 'blur(2px)';
      ctx.fillStyle = 'rgba(110,55,35,0.65)';
      ctx.beginPath();
      ctx.ellipse(w / 2, yOf(1.045), 6, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.filter = 'none';
    });
    const torso = this.material({ map: torsoMap, roughness: 0.52 });
    const plain = this.material({ color: skin, roughness: 0.52 });
    this.skinned(loft(TORSO, { weights: torsoWeights, segments: 44, rows: 64 }), torso);
    for (const side of ['L', 'R'] as const) {
      this.limb(side, 'arm', plain);
      this.limb(side, 'leg', plain);
    }
  }

  private buildClothes(): void {
    const { top, bottom, sash } = this.look;
    const topMaterial = this.material({
      map: paint(2048, 1024, top.painter),
      roughness: top.roughness,
      alphaTest: 0.5,
      side: THREE.DoubleSide,
    });
    this.skinned(loft(TORSO, { weights: torsoWeights, segments: 72, rows: 48, range: top.range, thickness: top.thickness }), topMaterial);
    const pelvisTop = sash ? 1.0 : 1.03;
    const pelvis = this.material({ map: paint(1024, 256, bottom.painter), roughness: bottom.roughness });
    this.skinned(loft(TORSO, { weights: torsoWeights, segments: 44, rows: 20, range: [0.79, pelvisTop], thickness: 0.011 }), pelvis);
    const legs = this.material({ map: paint(512, 256, bottom.legPainter), roughness: bottom.roughness, side: THREE.DoubleSide });
    for (const side of ['L', 'R'] as const) this.limb(side, 'leg', legs, [-0.06, bottom.legLength], 0.012);
    if (!sash) return;
    const cloth = this.material({ color: sash.color, roughness: 0.6 });
    this.skinned(loft(TORSO, { weights: torsoWeights, segments: 44, rows: 8, range: [0.985, 1.05], thickness: 0.018 }), cloth);
    const knot = this.rigid('hips', new THREE.SphereGeometry(0.028, 16, 12), cloth);
    knot.position.set(0, 1.015 - BODY.hipsY, 0.112);
    knot.scale.set(1.15, 0.9, 0.7);
    for (const s of [-1, 1]) {
      const loop = this.rigid('hips', new THREE.TorusGeometry(0.05, 0.017, 8, 20), cloth);
      loop.position.set(s * 0.062, 1.03 - BODY.hipsY, -0.125);
      loop.scale.set(1.25, 0.72, 1.6);
      loop.rotation.set(0, s * 0.35, s * 0.35);
    }
  }

  private buildLimbGear(): void {
    const { gloves, boots, face, grip } = this.look;
    const cuff = this.material({ color: gloves.cuff, roughness: 0.42, metalness: gloves.plated ? 0.35 : 0 });
    const trim = this.material({ color: gloves.cuffTrim, roughness: 0.5 });
    const glove = this.material({ color: gloves.hand, roughness: 0.45 });
    const skin = this.material({ color: face.skin, roughness: 0.52 });
    const shaft = this.material({ color: boots.shaft, roughness: 0.48 });
    const bootTrim = this.material({ color: boots.trim, roughness: 0.5 });
    const sole = this.material({ color: boots.sole, roughness: 0.85 });
    const silver = this.material({ color: '#b9c3d2', roughness: 0.25, metalness: 0.9 });
    const [cuffFrom, cuffTo] = gloves.cuffRange;
    for (const side of ['L', 'R'] as const) {
      const sign = side === 'L' ? 1 : -1;
      this.limb(side, 'arm', cuff, [cuffFrom, cuffTo], 0.008);
      this.limb(side, 'arm', trim, [cuffTo - 0.025, cuffTo], 0.0125);
      if (gloves.plated) {
        this.limb(side, 'arm', trim, [cuffFrom, cuffFrom + 0.02], 0.0125);
        const plate = this.rigid(`foreArm${side}`, new THREE.CapsuleGeometry(0.02, 0.12, 6, 12), cuff);
        plate.position.set(sign * 0.028, -0.12, 0.004);
        plate.scale.set(0.7, 1, 1.35);
        const edge = this.rigid(`foreArm${side}`, new THREE.TorusGeometry(0.03, 0.0035, 6, 20, Math.PI), silver);
        edge.position.set(sign * 0.03, -0.045, 0.004);
        edge.rotation.y = Math.PI / 2;
      }
      this.buildHand(side, sign, glove, skin, grip);
      this.limb(side, 'leg', shaft, [boots.shaftFrom, 0.84], 0.013);
      this.limb(side, 'leg', bootTrim, [boots.shaftFrom - 0.004, boots.shaftFrom + 0.022], 0.018);
      this.buildFoot(side, shaft, bootTrim, sole);
      if (boots.laces) this.buildLaces(side, bootTrim);
    }
  }

  private buildHand(side: 'L' | 'R', sign: number, glove: THREE.Material, skin: THREE.Material, grip: number): void {
    const palm = this.rigid(`hand${side}`, new THREE.CapsuleGeometry(0.026, 0.034, 6, 14), glove);
    palm.position.set(0, -0.04, 0);
    palm.scale.set(0.62, 1, 1.28);
    const joint = this.look.gloves.hand;
    const knuckle = this.material({ color: joint, roughness: 0.5 });
    for (let i = 0; i < 4; i++) {
      const z = 0.027 - i * 0.0175;
      const length = [0.032, 0.036, 0.034, 0.026][i]!;
      const finger = new THREE.Group();
      finger.position.set(0, -0.072 + Math.abs(i - 1.3) * 0.003, z);
      // Fingers curl toward the palm side (body side of the hanging arm).
      finger.rotation.z = -sign * (0.12 + grip * 1.35);
      this.bones[`hand${side}`].add(finger);
      const near = new THREE.Mesh(new THREE.CapsuleGeometry(0.0085, length, 4, 10), knuckle);
      near.position.y = -length / 2;
      const bend = new THREE.Group();
      bend.position.y = -length - 0.004;
      bend.rotation.z = -sign * (0.18 + grip * 1.5);
      const far = new THREE.Mesh(new THREE.CapsuleGeometry(0.0075, length * 0.85, 4, 10), skin);
      far.position.y = -length * 0.45;
      bend.add(far);
      finger.add(near, bend);
      near.castShadow = far.castShadow = true;
      this.disposables.push(near.geometry, far.geometry);
    }
    const thumb = this.rigid(`hand${side}`, new THREE.CapsuleGeometry(0.0095, 0.036, 4, 10), skin);
    thumb.position.set(-sign * (0.008 + grip * 0.012), -0.045 - grip * 0.012, 0.036);
    thumb.rotation.set(-0.55 + grip * 0.5, 0, -sign * grip * 0.8);
  }

  private buildFoot(side: 'L' | 'R', upper: THREE.Material, trim: THREE.Material, soleMaterial: THREE.Material): void {
    // Lofted along Y, then laid down so the foot runs from heel (-z) to toe (+z).
    const rings: Ring[] = [
      { y: -0.075, rx: 0.012, front: 0.012, back: 0.02 },
      { y: -0.062, rx: 0.034, front: 0.05, back: 0.03 },
      { y: -0.02, rx: 0.041, front: 0.082, back: 0.034 },
      { y: 0.03, rx: 0.042, front: 0.074, back: 0.034 },
      { y: 0.09, rx: 0.046, front: 0.034, back: 0.034 },
      { y: 0.14, rx: 0.045, front: 0.016, back: 0.034 },
      { y: 0.175, rx: 0.03, front: 0.004, back: 0.033 },
      { y: 0.186, rx: 0.008, front: -0.006, back: 0.03 },
    ];
    const foot = loft(rings, { segments: 26, rows: 30 });
    foot.rotateX(Math.PI / 2);
    foot.scale(1, -1, 1);
    flipWinding(foot);
    foot.translate(0, -0.034, 0);
    this.rigid(`foot${side}`, foot, upper);
    const sole = loft(
      rings.map((r) => ({ ...r, front: 0.004, back: 0.036, rx: r.rx + 0.003 })),
      { segments: 26, rows: 24 },
    );
    sole.rotateX(Math.PI / 2);
    sole.scale(1, -1, 1);
    flipWinding(sole);
    sole.translate(0, -0.034, 0.001);
    this.rigid(`foot${side}`, sole, soleMaterial);
    const strap = this.rigid(`foot${side}`, new THREE.TorusGeometry(0.043, 0.006, 8, 24), trim);
    strap.position.set(0, -0.006, 0.05);
    strap.rotation.x = 0.5;
    strap.scale.set(1, 0.9, 1);
  }

  private buildLaces(side: 'L' | 'R', material: THREE.Material): void {
    for (let i = 0; i < 6; i++) {
      const lace = this.rigid(`shin${side}`, new THREE.CapsuleGeometry(0.0035, 0.034, 3, 6), material);
      lace.position.set(0, -0.18 - i * 0.036, 0.062 - i * 0.0035);
      lace.rotation.z = Math.PI / 2 + (i % 2 ? 0.3 : -0.3);
    }
  }

  private buildHead(): void {
    const { face, hair, earrings, hairpins } = this.look;
    const faceMap = faceTexture(face);
    // A little self-illumination keeps the features readable in the night scene.
    const skin = this.material({ map: faceMap, emissiveMap: faceMap, emissive: '#ffffff', emissiveIntensity: 0.2, roughness: 0.55 });
    this.rigid('head', headGeometry(), skin);
    const ear = this.material({ color: face.skin, roughness: 0.52 });
    const hairMaterial = this.hairMaterial();
    this.rigid('head', hairCapGeometry(), hairMaterial);
    for (const geometry of fringeGeometries(hair.style)) this.rigid('head', geometry, hairMaterial);
    const gold = this.material({ color: '#e8b64c', roughness: 0.22, metalness: 1 });
    const silver = this.material({ color: '#cfd8e6', roughness: 0.22, metalness: 0.95 });
    for (const s of [-1, 1]) {
      const lobe = this.rigid('head', new THREE.SphereGeometry(0.018, 14, 10), ear);
      lobe.position.copy(EAR_POSITION).setX(s * EAR_POSITION.x);
      lobe.scale.set(0.4, 1.15, 0.75);
      if (earrings) {
        const ring = this.rigid('head', new THREE.TorusGeometry(0.014, 0.002, 8, 24), gold);
        ring.position.set(s * 0.077, 0.044, -0.002);
        ring.rotation.y = Math.PI / 2;
      }
      if (hairpins) {
        const pin = this.rigid('head', new THREE.CylinderGeometry(0.0022, 0.0022, 0.17, 8), silver);
        pin.position.set(0, 0.215, -0.05);
        pin.rotation.z = s * 1.15;
        const tip = this.rigid('head', new THREE.OctahedronGeometry(0.0095), silver);
        tip.position.set(s * 0.078, 0.25, -0.05);
        tip.scale.set(1.5, 0.8, 0.8);
      }
    }
    const bun = this.rigid('head', new THREE.SphereGeometry(0.036, 20, 16), hairMaterial);
    bun.position.copy(TAIL_ANCHOR).add(vec(0, -0.006, 0.004));
    bun.scale.set(1, 0.85, 1);
    const tie = this.rigid('head', new THREE.TorusGeometry(0.026, 0.008, 8, 20), this.material({ color: this.look.ribbon ?? '#2a1a12', roughness: 0.6 }));
    tie.position.copy(TAIL_ANCHOR).add(vec(0, 0.008, -0.022));
    tie.rotation.x = 0.5;
  }

  private hairMaterial(): THREE.MeshStandardMaterial {
    const { base, light, dark } = this.look.hair;
    return this.material({ map: hairStreaks(base, light, dark), roughness: 0.4, side: THREE.DoubleSide });
  }

  private addTail(part: Omit<TailPart, 'sync'> & { sync: TailPart['sync'] }, mesh: THREE.Mesh): void {
    this.tails.push(part);
    this.worldObject.add(mesh);
    this.disposables.push(mesh.geometry);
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

  private buildDynamics(): void {
    const { hair, sash, ribbon } = this.look;
    const wavy = hair.style === 'wavy';
    const locks: LockSpec[] = wavy
      ? [
          { offset: [0, 0], radius: 0.05, length: 1, wave: 0.02, phase: 0 },
          { offset: [0.045, 0.01], radius: 0.036, length: 0.92, wave: 0.028, phase: 1.4 },
          { offset: [-0.045, 0.012], radius: 0.036, length: 0.96, wave: 0.028, phase: 3.1 },
          { offset: [0.02, -0.034], radius: 0.034, length: 0.84, wave: 0.026, phase: 4.6 },
          { offset: [-0.022, -0.034], radius: 0.032, length: 0.88, wave: 0.03, phase: 5.7 },
          { offset: [0.0, 0.038], radius: 0.032, length: 0.8, wave: 0.026, phase: 2.2 },
        ]
      : [
          { offset: [0, 0], radius: 0.042, length: 1, wave: 0.004, phase: 0 },
          { offset: [0.024, 0.004], radius: 0.028, length: 0.93, wave: 0.006, phase: 1 },
          { offset: [-0.024, 0.006], radius: 0.028, length: 0.96, wave: 0.006, phase: 2 },
          { offset: [0.006, -0.022], radius: 0.026, length: 0.86, wave: 0.006, phase: 3 },
        ];
    const chain = new Chain({ segments: 10, length: hair.tailLength, stiffness: 0.02, damping: 0.95, gravity: 12 });
    const tail = new HairTail(chain, this.hairMaterial(), locks);
    this.addTail(
      {
        chain,
        bone: 'head',
        anchor: TAIL_ANCHOR.clone().add(vec(0, 0.004, -0.01)),
        rest: vec(0, -0.15, -0.7).normalize(),
        side: vec(1, 0, 0),
        collides: true,
        sync: (side) => tail.sync(side),
      },
      tail.mesh,
    );
    if (ribbon) {
      const material = this.material({ color: ribbon, roughness: 0.5, side: THREE.DoubleSide });
      for (const s of [-1, 1]) {
        this.addRibbon({ bone: 'head', anchor: TAIL_ANCHOR.clone().add(vec(s * 0.02, 0, -0.012)), rest: vec(s * 0.6, 0, -0.6).normalize(), length: 0.27, width: () => 0.02, material });
      }
    }
    if (!sash) return;
    const white = this.material({ color: sash.color, roughness: 0.6, side: THREE.DoubleSide });
    const panel = this.material({ map: panelTexture(sash.panel, sash.trim), roughness: 0.42, side: THREE.DoubleSide });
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
    this.rim.flashColor.value.set(color);
    this.rim.flashAmount.value = amount;
  }

  resetDynamics(): void {
    for (const tail of this.tails) tail.chain.reset();
  }

  dispose(): void {
    for (const item of this.disposables) item.dispose();
    this.skeleton.dispose();
  }
}

/** Mirroring a geometry reverses its triangles; restore outward faces and normals. */
function flipWinding(geometry: THREE.BufferGeometry): void {
  const index = geometry.getIndex()!;
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i);
    index.setX(i, index.getX(i + 1));
    index.setX(i + 1, a);
  }
  geometry.computeVertexNormals();
}

function panelTexture(color: string, trim: string): THREE.Texture {
  return paint(256, 512, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, w, 0);
    [color, '#a3d2e5', color, '#97cbe0', color].forEach((c, i, all) => g.addColorStop(i / (all.length - 1), c));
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
