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

const PLANKS = 12;

function plankPainter(base: [number, number, number], bump: boolean): Painter {
  return (ctx, w, h, rng) => {
    const ph = h / PLANKS;
    for (let i = 0; i < PLANKS; i++) {
      const y = i * ph;
      const shade = 0.78 + rng.next() * 0.4;
      const [r, g, b] = base.map((c) => Math.round(c * shade));
      ctx.fillStyle = bump ? `rgb(${150 + rng.next() * 30},0,0)` : `rgb(${r},${g},${b})`;
      ctx.fillRect(0, y, w, ph);
      for (let n = 0; n < 34; n++) {
        ctx.strokeStyle = bump ? `rgba(0,0,0,${rng.next() * 0.18})` : `rgba(${rng.chance(0.3) ? '150,95,60' : '10,4,2'},${rng.next() * 0.22})`;
        ctx.lineWidth = rng.range(0.5, 2);
        const gy = y + rng.next() * ph;
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.bezierCurveTo(w * 0.3, gy + rng.range(-5, 5), w * 0.7, gy + rng.range(-5, 5), w, gy);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(0,0,0,0.85)';
      ctx.fillRect(0, y, w, bump ? 5 : 3);
      const joint = rng.next() * w;
      ctx.fillRect(joint, y, 3, ph);
    }
  };
}

export const woodPlanks = (repeat: [number, number]): { map: THREE.Texture; bumpMap: THREE.Texture } => ({
  map: paint(1024, 1024, plankPainter([92, 52, 34], false), { repeat }),
  bumpMap: paint(1024, 1024, plankPainter([92, 52, 34], true), { repeat, srgb: false }),
});

export const woodGrain = (repeat: [number, number] = [1, 1]): THREE.Texture =>
  paint(256, 512, (ctx, w, h, rng) => {
    ctx.fillStyle = '#5b3524';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 130; i++) {
      ctx.strokeStyle = `rgba(${rng.chance(0.35) ? '150,92,58' : '20,8,4'},${rng.next() * 0.3})`;
      ctx.lineWidth = rng.range(0.5, 3);
      const x = rng.next() * w;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x + rng.range(-8, 8), h * 0.3, x + rng.range(-8, 8), h * 0.7, x, h);
      ctx.stroke();
    }
  }, { repeat });

function stonePainter(bump: boolean): Painter {
  return (ctx, w, h, rng) => {
    ctx.fillStyle = bump ? '#000' : '#1c2129';
    ctx.fillRect(0, 0, w, h);
    const rows = 6;
    const rh = h / rows;
    for (let r = 0; r < rows; r++) {
      const columns = 4;
      const cw = w / columns;
      const shift = r % 2 ? cw / 2 : 0;
      for (let c = -1; c <= columns; c++) {
        const tone = rng.range(62, 96);
        ctx.fillStyle = bump ? `rgb(${tone * 1.9},${tone * 1.9},${tone * 1.9})` : `rgb(${tone * 0.94},${tone},${tone * 1.12})`;
        ctx.fillRect(c * cw + shift + 4, r * rh + 4, cw - 8, rh - 8);
      }
    }
    for (let i = 0; i < 5200; i++) {
      ctx.fillStyle = `rgba(${rng.chance(0.5) ? '255,255,255' : '0,0,0'},${rng.next() * 0.09})`;
      const s = rng.range(1, 5);
      ctx.fillRect(rng.next() * w, rng.next() * h, s, s);
    }
  };
}

export const stoneTiles = (repeat: [number, number]): { map: THREE.Texture; bumpMap: THREE.Texture } => ({
  map: paint(1024, 1024, stonePainter(false), { repeat }),
  bumpMap: paint(1024, 1024, stonePainter(true), { repeat, srgb: false }),
});

export const roughStone = (): THREE.Texture =>
  paint(256, 256, (ctx, w, h, rng) => {
    ctx.fillStyle = '#7d848c';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      ctx.fillStyle = `rgba(${rng.chance(0.4) ? '220,228,235' : '18,26,30'},${rng.next() * 0.2})`;
      ctx.beginPath();
      ctx.arc(rng.next() * w, rng.next() * h, rng.range(0.5, 3.5), 0, Math.PI * 2);
      ctx.fill();
    }
  });

export const roofTiles = (repeat: [number, number]): THREE.Texture =>
  paint(256, 256, (ctx, w, h) => {
    const columns = 8;
    const cw = w / columns;
    for (let c = 0; c < columns; c++) {
      const g = ctx.createLinearGradient(c * cw, 0, (c + 1) * cw, 0);
      g.addColorStop(0, '#10161f');
      g.addColorStop(0.45, '#56677c');
      g.addColorStop(0.7, '#33404f');
      g.addColorStop(1, '#0c1118');
      ctx.fillStyle = g;
      ctx.fillRect(c * cw, 0, cw, h);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    for (let r = 0; r < 8; r++) ctx.fillRect(0, (r * h) / 8, w, 4);
  }, { repeat });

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

export const hairStreaks = (base: string, light: string, dark: string): THREE.Texture =>
  paint(256, 256, (ctx, w, h, rng) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 240; i++) {
      ctx.strokeStyle = rng.chance(0.45) ? light : dark;
      ctx.globalAlpha = rng.next() * 0.4;
      ctx.lineWidth = rng.range(0.5, 3);
      const x = rng.next() * w;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x + rng.range(-10, 10), h * 0.3, x + rng.range(-10, 10), h * 0.7, x + rng.range(-6, 6), h);
      ctx.stroke();
    }
  }, { repeat: [1, 1] });
