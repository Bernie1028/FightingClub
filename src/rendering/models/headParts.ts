/** Head, face and hair cap geometry. Origin = head bone (base of the skull). */
import * as THREE from 'three';
import { paint } from '../textures';
import { strand } from './loft';
import type { Appearance, FaceStyle } from './outfits';

const CENTER_Y = 0.088;
const RADII = { x: 0.073, y: 0.104, z: 0.088 };

function headSurface(direction: THREE.Vector3, inflate = 1): THREE.Vector3 {
  const { x, y, z } = direction;
  const below = Math.max(0, -y);
  const jaw = 1 - 0.42 * below ** 1.6;
  const isFront = z > 0;
  // Flatter face, fuller back of the skull, chin pulled slightly forward.
  const depth = isFront ? 0.92 - 0.08 * below : 1.04 - 0.35 * below ** 2;
  const out = new THREE.Vector3(x * RADII.x * jaw, y * RADII.y, z * RADII.z * depth);
  if (isFront) out.z += 0.012 * below ** 2;
  return out.multiplyScalar(inflate).add(new THREE.Vector3(0, CENTER_Y, 0));
}

export function headGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.SphereGeometry(1, 64, 48);
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  const p = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i);
    const s = headSurface(p);
    // Nose bridge and tip; shallow eye sockets.
    const nose = Math.exp(-((p.x / 0.11) ** 2)) * Math.exp(-(((p.y + 0.24) / 0.17) ** 2));
    const bridge = Math.exp(-((p.x / 0.1) ** 2)) * Math.exp(-(((p.y + 0.02) / 0.2) ** 2));
    const socket = Math.exp(-(((Math.abs(p.x) - 0.4) / 0.2) ** 2)) * Math.exp(-(((p.y + 0.02) / 0.13) ** 2));
    const lips = Math.exp(-((p.x / 0.2) ** 2)) * Math.exp(-(((p.y + 0.53) / 0.08) ** 2));
    if (p.z > 0) s.z += nose * 0.015 + bridge * 0.005 - socket * 0.005 + lips * 0.004;
    position.setXYZ(i, s.x, s.y, s.z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** Texture pixel for a direction on the front of the head (x to the character's left). */
function facePixel(x: number, y: number, w: number, h: number): [number, number] {
  const theta = Math.acos(THREE.MathUtils.clamp(y, -1, 1));
  const phi = Math.PI / 2 - Math.asin(THREE.MathUtils.clamp(x / Math.sin(theta), -1, 1));
  return [((Math.PI - phi) / (Math.PI * 2)) * w, (theta / Math.PI) * h];
}

function drawEye(ctx: CanvasRenderingContext2D, x: number, y: number, side: 1 | -1, style: FaceStyle): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(side, 1);
  ctx.rotate(-0.09);
  const eye = new Path2D();
  eye.moveTo(-52, 9);
  eye.quadraticCurveTo(-14, -35, 40, -19);
  eye.quadraticCurveTo(54, -11, 58, -7);
  eye.quadraticCurveTo(28, 23, -14, 21);
  eye.quadraticCurveTo(-38, 18, -52, 9);
  ctx.fillStyle = '#f7f3f0';
  ctx.fill(eye);
  ctx.save();
  ctx.clip(eye);
  const iris = ctx.createRadialGradient(2, 3, 3, 2, -2, 27);
  iris.addColorStop(0, style.iris);
  iris.addColorStop(0.65, style.iris);
  iris.addColorStop(1, '#150e0b');
  ctx.fillStyle = iris;
  ctx.beginPath();
  ctx.ellipse(2, -3, 23, 26, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#080506';
  ctx.beginPath();
  ctx.arc(2, -3, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(40,20,20,0.35)';
  ctx.fillRect(-60, -40, 130, 18);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(-5, -11, 6.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = '#120b10';
  ctx.lineCap = 'round';
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(-54, 10);
  ctx.quadraticCurveTo(-14, -38, 42, -21);
  ctx.quadraticCurveTo(58, -14, 68, -18);
  ctx.stroke();
  ctx.lineWidth = 2.5;
  ctx.globalAlpha = 0.6;
  ctx.beginPath();
  ctx.moveTo(-40, 17);
  ctx.quadraticCurveTo(10, 30, 56, -5);
  ctx.stroke();
  ctx.globalAlpha = 0.35;
  ctx.beginPath();
  ctx.moveTo(-40, -20);
  ctx.quadraticCurveTo(-4, -48, 50, -32);
  ctx.stroke();
  ctx.restore();
}

export function faceTexture(style: FaceStyle): THREE.Texture {
  return paint(2048, 1024, (ctx, w, h) => {
    ctx.fillStyle = style.skin;
    ctx.fillRect(0, 0, w, h);
    const at = (x: number, y: number): [number, number] => facePixel(x, y, w, h);
    for (const side of [1, -1] as const) {
      const [cx, cy] = at(side * 0.55, -0.3);
      const blush = ctx.createRadialGradient(cx, cy, 4, cx, cy, 80);
      blush.addColorStop(0, style.blush);
      blush.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = blush;
      ctx.fillRect(cx - 90, cy - 90, 180, 180);
      const [ex, ey] = at(side * 0.4, -0.05);
      drawEye(ctx, ex, ey, side, style);
      ctx.strokeStyle = style.brow;
      ctx.lineCap = 'round';
      const [bx, by] = at(side * 0.4, 0.17);
      ctx.beginPath();
      ctx.lineWidth = 11;
      ctx.moveTo(bx - side * 52, by + 12);
      ctx.quadraticCurveTo(bx, by - 14, bx + side * 36, by - 8);
      ctx.stroke();
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(bx + side * 30, by - 8);
      ctx.quadraticCurveTo(bx + side * 52, by - 4, bx + side * 66, by + 8);
      ctx.stroke();
      const [nx, ny] = at(side * 0.075, -0.33);
      ctx.fillStyle = 'rgba(120,60,45,0.5)';
      ctx.beginPath();
      ctx.ellipse(nx, ny, 7, 4, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    const [mx, my] = at(0, -0.53);
    const lift = style.smile * 12;
    ctx.fillStyle = style.lips;
    ctx.beginPath();
    ctx.moveTo(mx - 48, my - lift);
    ctx.quadraticCurveTo(mx - 18, my - 17, mx, my - 10);
    ctx.quadraticCurveTo(mx + 18, my - 17, mx + 48, my - lift);
    ctx.quadraticCurveTo(mx, my + 32, mx - 48, my - lift);
    ctx.fill();
    ctx.strokeStyle = 'rgba(80,24,24,0.8)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(mx - 50, my - lift);
    ctx.quadraticCurveTo(mx, my + 6 + lift * 0.4, mx + 50, my - lift);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.beginPath();
    ctx.ellipse(mx, my + 13, 16, 4, 0, 0, Math.PI * 2);
    ctx.fill();
  });
}

/** Skull-hugging hair, cut away around the face. */
export function hairCapGeometry(): THREE.BufferGeometry {
  const sphere = new THREE.SphereGeometry(1, 56, 40);
  const position = sphere.getAttribute('position') as THREE.BufferAttribute;
  const source = sphere.getIndex()!;
  const p = new THREE.Vector3();
  const isHair: boolean[] = [];
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i);
    const hairline = 0.54 - 0.4 * Math.abs(p.x) ** 2;
    const onFace = p.z > 0.12 && p.y < hairline;
    const underEar = p.z > -0.35 && p.y < -0.12;
    isHair.push(!onFace && !underEar && p.y > -0.72);
    const s = headSurface(p, 1);
    const lift = 1.07 + 0.05 * Math.max(0, p.y) + 0.04 * Math.max(0, -p.z);
    position.setXYZ(i, s.x * lift, (s.y - CENTER_Y) * lift + CENTER_Y, s.z * lift);
  }
  const index: number[] = [];
  for (let i = 0; i < source.count; i += 3) {
    const tri = [source.getX(i), source.getX(i + 1), source.getX(i + 2)];
    if (tri.every((v) => isHair[v])) index.push(...tri);
  }
  sphere.setIndex(index);
  sphere.computeVertexNormals();
  return sphere;
}

const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

/** Bangs and side locks. */
export function fringeGeometries(style: Appearance['hair']['style']): THREE.BufferGeometry[] {
  const locks: THREE.BufferGeometry[] = [];
  const both = (points: [number, number, number][], radius: number): void => {
    for (const s of [1, -1]) locks.push(strand(points.map(([x, y, z]) => v(x * s, y, z)), radius));
  };
  if (style === 'straight') {
    both([[0.004, 0.192, 0.045], [0.024, 0.182, 0.083], [0.046, 0.15, 0.09], [0.056, 0.105, 0.079]], 0.02);
    both([[0.016, 0.194, 0.035], [0.046, 0.176, 0.071], [0.067, 0.13, 0.066], [0.074, 0.08, 0.054]], 0.021);
    both([[0.03, 0.19, 0.02], [0.066, 0.16, 0.045], [0.078, 0.09, 0.042], [0.076, 0.0, 0.04], [0.068, -0.05, 0.044]], 0.019);
    both([[0.0, 0.192, 0.05], [0.01, 0.186, 0.085], [0.017, 0.16, 0.096], [0.015, 0.13, 0.093]], 0.012);
  } else {
    both([[0.006, 0.194, 0.04], [0.03, 0.192, 0.082], [0.06, 0.165, 0.083], [0.076, 0.12, 0.062]], 0.023);
    both([[0.02, 0.196, 0.03], [0.056, 0.186, 0.062], [0.08, 0.14, 0.055], [0.083, 0.08, 0.044], [0.09, 0.03, 0.042]], 0.021);
    both([[0.03, 0.19, 0.01], [0.075, 0.15, 0.035], [0.088, 0.075, 0.028], [0.08, 0.01, 0.036], [0.093, -0.05, 0.03]], 0.018);
  }
  return locks;
}

export const EAR_POSITION = v(0.071, 0.078, -0.004);
/** Where the ponytail leaves the head. */
export const TAIL_ANCHOR = v(0, 0.205, -0.062);
