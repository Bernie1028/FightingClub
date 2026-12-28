/** Procedural canvas textures, so the first version ships without external art. */
import * as THREE from 'three';
import { createRng, type Rng } from '../core/rng';

export type Painter = (ctx: CanvasRenderingContext2D, width: number, height: number, rng: Rng) => void;

export function paint(width: number, height: number, painter: Painter, options: { srgb?: boolean; repeat?: [number, number] } = {}): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is not available');
  painter(ctx, width, height, createRng(width * 31 + height));
  const texture = new THREE.CanvasTexture(canvas);
  if (options.srgb !== false) texture.colorSpace = THREE.SRGBColorSpace;
  if (options.repeat) {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(...options.repeat);
  }
  texture.anisotropy = 8;
  return texture;
}

/** Shoji / lattice wall panel. `glow` paints light coming from inside. */
export const latticeWall = (repeat: [number, number], glow: boolean): THREE.Texture =>
  paint(512, 512, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, glow ? '#d98d4a' : '#8d8577');
    g.addColorStop(1, glow ? '#7c3d1c' : '#4b463f');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#2b1710';
    ctx.fillRect(0, h * 0.72, w, h * 0.28);
    for (let i = 0; i <= 8; i++) ctx.fillRect((i * w) / 8 - 5, 0, 10, h);
    for (let i = 0; i <= 6; i++) ctx.fillRect(0, (i * h * 0.72) / 6 - 4, w, 8);
    ctx.fillRect(0, 0, 22, h);
    ctx.fillRect(w - 22, 0, 22, h);
    ctx.fillRect(0, 0, w, 20);
  }, { repeat });

export const lanternPaper = (): THREE.Texture =>
  paint(256, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#a81a0c');
    g.addColorStop(0.35, '#ff5a30');
    g.addColorStop(0.58, '#ffc07a');
    g.addColorStop(0.8, '#ff5a30');
    g.addColorStop(1, '#96150a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(70,6,2,0.45)';
    for (let i = 0; i < 16; i++) ctx.fillRect(0, (i * h) / 16, w, 3);
  });

export const moonDisc = (): THREE.Texture =>
  paint(512, 512, (ctx, w, h, rng) => {
    const c = w / 2;
    const r = w * 0.47;
    ctx.beginPath();
    ctx.arc(c, c, r, 0, Math.PI * 2);
    ctx.clip();
    const g = ctx.createRadialGradient(c - 40, c - 40, 20, c, c, r);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.75, '#e3ecfa');
    g.addColorStop(1, '#a9bbd6');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) {
      const x = rng.range(60, w - 60);
      const y = rng.range(60, h - 60);
      const size = rng.range(6, i < 12 ? 70 : 22);
      const m = ctx.createRadialGradient(x, y, 0, x, y, size);
      m.addColorStop(0, `rgba(120,138,168,${rng.range(0.14, 0.4)})`);
      m.addColorStop(1, 'rgba(120,138,168,0)');
      ctx.fillStyle = m;
      ctx.fillRect(x - size, y - size, size * 2, size * 2);
    }
  });

/** Soft round sprite for particles, glows and mist. */
export const softDot = (inner = 0): THREE.Texture =>
  paint(128, 128, (ctx, w) => {
    const g = ctx.createRadialGradient(w / 2, w / 2, inner * w, w / 2, w / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.45)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, w);
  });

/** White-hot core with long soft spikes, for the frame of impact. */
export const starBurst = (): THREE.Texture =>
  paint(256, 256, (ctx, w, _h, rng) => {
    ctx.translate(w / 2, w / 2);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 22; i++) {
      const length = w * (i % 5 === 0 ? 0.48 : rng.range(0.16, 0.36));
      const width = rng.range(2, 6);
      ctx.save();
      ctx.rotate((i / 22) * Math.PI * 2 + rng.range(-0.12, 0.12));
      const g = ctx.createLinearGradient(0, 0, length, 0);
      g.addColorStop(0, 'rgba(255,255,255,0.75)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, -width);
      ctx.lineTo(length, 0);
      ctx.lineTo(0, width);
      ctx.fill();
      ctx.restore();
    }
    const core = ctx.createRadialGradient(0, 0, 0, 0, 0, w * 0.24);
    core.addColorStop(0, 'rgba(255,255,255,1)');
    core.addColorStop(0.4, 'rgba(255,255,255,0.7)');
    core.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = core;
    ctx.fillRect(-w / 2, -w / 2, w, w);
  });

export const petalShape = (): THREE.Texture =>
  paint(64, 64, (ctx, w) => {
    const g = ctx.createLinearGradient(0, 0, 0, w);
    g.addColorStop(0, '#fff3f7');
    g.addColorStop(1, '#f2a3bd');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(w / 2, w * 0.95);
    ctx.bezierCurveTo(-w * 0.05, w * 0.55, w * 0.15, 0, w * 0.42, w * 0.08);
    ctx.lineTo(w * 0.5, w * 0.18);
    ctx.lineTo(w * 0.58, w * 0.08);
    ctx.bezierCurveTo(w * 0.85, 0, w * 1.05, w * 0.55, w / 2, w * 0.95);
    ctx.fill();
  });

/** Spray of cherry blossoms on transparent ground, used on crossed cards. */
export const blossomCluster = (): THREE.Texture =>
  paint(256, 256, (ctx, w, h, rng) => {
    for (let i = 0; i < 210; i++) {
      const a = rng.next() * Math.PI * 2;
      const r = Math.sqrt(rng.next()) * w * 0.44;
      const x = w / 2 + Math.cos(a) * r;
      const y = h / 2 + Math.sin(a) * r * 0.85;
      const size = rng.range(5, 10);
      ctx.fillStyle = ['#ffe9f1', '#f7bfd2', '#ee9dbb', '#d97fa3'][Math.floor(rng.next() * 4)]!;
      for (let p = 0; p < 5; p++) {
        const b = a + (p / 5) * Math.PI * 2;
        ctx.beginPath();
        ctx.ellipse(x + Math.cos(b) * size * 0.55, y + Math.sin(b) * size * 0.55, size * 0.55, size * 0.4, b, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });
