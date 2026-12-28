/** Head, face and hair cap geometry. Origin = head bone (base of the skull). */
import * as THREE from 'three';
import { paint } from '../textures';
import type { FaceStyle } from './outfits';

export const HEAD_CENTER_Y = 0.088;
const RADII = { x: 0.073, y: 0.104, z: 0.088 };

export function headSurface(direction: THREE.Vector3): THREE.Vector3 {
  const { x, y, z } = direction;
  const below = Math.max(0, -y);
  const jaw = 1 - 0.46 * below ** 1.7;
  const isFront = z > 0;
  // Flatter face, fuller back of the skull, chin pulled slightly forward.
  const depth = isFront ? 0.92 - 0.08 * below : 1.04 - 0.35 * below ** 2;
  const out = new THREE.Vector3(x * RADII.x * jaw, y * RADII.y, z * RADII.z * depth);
  if (isFront) out.z += 0.012 * below ** 2;
  return out.add(new THREE.Vector3(0, HEAD_CENTER_Y, 0));
}

/** Facial relief as soft blobs: [x, y, width, height, push forward]; mirrored in x. */
const RELIEF: readonly (readonly [number, number, number, number, number])[] = [
  [0, -0.27, 0.075, 0.1, 0.0105], // nose tip
  [0, -0.1, 0.07, 0.17, 0.0062], // bridge
  [0.085, -0.31, 0.045, 0.05, 0.003], // nostril wings
  [0.38, -0.05, 0.2, 0.11, -0.0036], // eye sockets
  [0.37, -0.05, 0.14, 0.08, 0.0022], // eyeballs
  [0.36, 0.17, 0.26, 0.08, 0.0014], // brow ridge
  [0.52, -0.26, 0.2, 0.15, 0.0026], // cheekbones
  [0, -0.48, 0.21, 0.036, 0.0032], // upper lip
  [0, -0.527, 0.26, 0.013, -0.0016], // mouth line
  [0, -0.575, 0.18, 0.04, 0.0036], // lower lip
  [0, -0.655, 0.15, 0.036, -0.0018], // below the lip
  [0, -0.8, 0.2, 0.13, 0.0034], // chin
];

export function headGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.SphereGeometry(1, 128, 96);
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  const p = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i);
    const s = headSurface(p);
    if (p.z > 0) {
      for (const [x, y, w, h, push] of RELIEF) {
        const q = ((Math.abs(p.x) - x) / w) ** 2 + ((p.y - y) / h) ** 2;
        if (q < 9) s.z += push * Math.exp(-q);
      }
    }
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
  ctx.scale(side * 1.14, 1.14);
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
  for (let i = 0; i < 7; i++) {
    const t = 0.35 + i * 0.1;
    const [lx, ly] = [-54 + 118 * t, 10 - Math.sin(t * Math.PI * 0.86) * 38];
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(lx, ly);
    ctx.quadraticCurveTo(lx + 6 + i * 1.5, ly - 7, lx + 13 + i * 2.5, ly - 10 - i * 0.4);
    ctx.stroke();
  }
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

/** Soft make-up style shading that keeps the features readable under flat light. */
function paintContours(ctx: CanvasRenderingContext2D, at: (x: number, y: number) => [number, number]): void {
  const blob = (x: number, y: number, rx: number, ry: number, color: string): void => {
    const [cx, cy] = at(x, y);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(-rx, -rx, rx * 2, rx * 2);
    ctx.restore();
  };
  for (const s of [1, -1]) {
    blob(s * 0.66, -0.44, 95, 120, 'rgba(150,72,50,0.13)');
    blob(s * 0.38, 0.03, 84, 44, 'rgba(120,56,56,0.17)');
    blob(s * 0.13, -0.02, 24, 60, 'rgba(140,72,52,0.12)');
    blob(s * 0.1, -0.35, 24, 14, 'rgba(130,56,44,0.2)');
    blob(s * 0.5, -0.17, 70, 34, 'rgba(255,240,226,0.14)');
  }
  blob(0, -0.12, 13, 105, 'rgba(255,244,232,0.2)');
  blob(0, -0.27, 17, 17, 'rgba(255,240,228,0.22)');
  blob(0, -0.66, 60, 15, 'rgba(130,60,44,0.16)');
  blob(0, -0.98, 260, 40, 'rgba(110,54,40,0.25)');
}

/** Roughness: wet eyes and lips on otherwise soft skin. */
export function faceRoughness(): THREE.Texture {
  return paint(1024, 512, (ctx, w, h) => {
    ctx.fillStyle = 'rgb(0,255,0)';
    ctx.fillRect(0, 0, w, h);
    ctx.filter = 'blur(3px)';
    for (const side of [1, -1]) {
      const [x, y] = facePixel(side * 0.4, -0.05, w, h);
      ctx.fillStyle = 'rgb(0,40,0)';
      ctx.beginPath();
      ctx.ellipse(x, y, 27, 11, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    const [x, y] = facePixel(0, -0.53, w, h);
    ctx.fillStyle = 'rgb(0,120,0)';
    ctx.beginPath();
    ctx.ellipse(x, y + 3, 34, 10, 0, 0, Math.PI * 2);
    ctx.fill();
  }, { srgb: false });
}

export function faceTexture(style: FaceStyle): THREE.Texture {
  return paint(2048, 1024, (ctx, w, h) => {
    ctx.fillStyle = style.skin;
    ctx.fillRect(0, 0, w, h);
    const at = (x: number, y: number): [number, number] => facePixel(x, y, w, h);
    paintContours(ctx, at);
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
    ctx.translate(...at(0, -0.53));
    ctx.scale(1.42, 1.2);
    const [mx, my] = [0, 0];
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

const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

export const EAR_POSITION = v(0.071, 0.078, -0.004);
/** Where the ponytail leaves the head. */
export const TAIL_ANCHOR = v(0, 0.205, -0.062);
