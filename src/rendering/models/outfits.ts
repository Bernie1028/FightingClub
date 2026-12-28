/** Visual definition of each character, following the approved turnaround sheets in images/. */
import type { Painter } from '../textures';

export interface FaceStyle {
  skin: string;
  blush: string;
  iris: string;
  brow: string;
  lips: string;
  smile: number;
}

export interface Appearance {
  heightCm: number;
  /** Multiplier on limb thickness. */
  bulk: number;
  shoulderX: number;
  stance: 'ninja' | 'boxer';
  face: FaceStyle;
  hair: { base: string; light: string; dark: string; style: 'straight' | 'wavy'; tailLength: number };
  top: { painter: Painter; range: [number, number]; thickness: number; /** Colour of the binding round the armholes. */ piping: string | null };
  bottom: { painter: Painter; legLength: number };
  /** How the main fabric takes light. */
  fabric: { kind: 'silk' | 'jersey'; sheen: string };
  /** 0..1.5, how strongly muscles show. */
  definition: number;
  gloves: { cuff: string; cuffTrim: string; hand: string; cuffRange: [number, number]; plated: boolean };
  boots: { shaft: string; trim: string; sole: string; shaftFrom: number; laces: boolean };
  sash: { color: string; panel: string; trim: string } | null;
  ribbon: string | null;
  hairpins: boolean;
  earrings: boolean;
  /** Fingers curled into a fist (1) or relaxed open hand (0). */
  grip: number;
  rim: string;
  /** Degrees the clothes of a .glb model are turned round the colour wheel. */
  hueShift?: number;
  /** Colour of the ribbon behind punches and kicks. */
  trail: string;
}

const NAVY = '#1f2c55';

function silk(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const g = ctx.createLinearGradient(0, 0, w, 0);
  ['#66a4c4', '#a3cfe2', '#7db7d0', '#bcdfec', '#7db7d0', '#a3cfe2', '#66a4c4'].forEach((c, i, all) =>
    g.addColorStop(i / (all.length - 1), c),
  );
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

/** Sleeveless high-collar bodice with a small keyhole. Transparent = skin; the armholes are cut from the mesh. */
const ninjaTop: Painter = (ctx, w, h) => {
  const c = w / 2;
  silk(ctx, w, h);
  ctx.strokeStyle = NAVY;
  ctx.lineWidth = 3;
  ctx.globalAlpha = 0.45;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(c + s * w * 0.16, h);
    ctx.quadraticCurveTo(c + s * w * 0.15, h * 0.6, c + s * w * 0.19, h * 0.4);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // Collar and hem bands all the way round.
  ctx.fillStyle = '#98c9de';
  ctx.fillRect(0, 0, w, h * 0.12);
  ctx.fillStyle = NAVY;
  ctx.fillRect(0, 0, w, h * 0.03);
  ctx.fillRect(0, h * 0.93, w, h * 0.07);
  // Keyhole.
  const hole = new Path2D();
  hole.moveTo(c, h * 0.2);
  hole.bezierCurveTo(c + w * 0.035, h * 0.3, c + w * 0.045, h * 0.42, c, h * 0.47);
  hole.bezierCurveTo(c - w * 0.045, h * 0.42, c - w * 0.035, h * 0.3, c, h * 0.2);
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fill(hole);
  ctx.restore();
  ctx.strokeStyle = NAVY;
  ctx.lineWidth = 10;
  ctx.stroke(hole);
  // Crossed lapel below the keyhole, silver clasp above it.
  ctx.lineWidth = 15;
  ctx.beginPath();
  ctx.moveTo(c, h * 0.47);
  ctx.quadraticCurveTo(c - w * 0.02, h * 0.7, c - w * 0.1, h * 0.95);
  ctx.stroke();
  ctx.fillStyle = '#d5dce6';
  ctx.strokeStyle = '#6d7789';
  ctx.lineWidth = 3;
  for (const s of [-1, 0, 1]) {
    ctx.beginPath();
    ctx.ellipse(c + s * w * 0.011, h * 0.17, w * 0.006, h * 0.02, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
};

/** Shorts are painted from the waist (top) to the leg hem (bottom); the side seams sit at u = 0.25 and 0.75. */
const ninjaShorts: Painter = (ctx, w, h) => {
  silk(ctx, w, h);
  ctx.fillStyle = NAVY;
  ctx.fillRect(0, h * 0.91, w, h * 0.09);
  ctx.globalAlpha = 0.4;
  for (const u of [0.25, 0.75]) ctx.fillRect(w * u - 3, 0, 6, h);
};

/** Sports halter: black body, red princess panels, thin red straps. */
const boxerTop: Painter = (ctx, w, h) => {
  const c = w / 2;
  const body = (): void => {
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, h * 0.58);
    ctx.lineTo(w * 0.24, h * 0.58);
    ctx.quadraticCurveTo(w * 0.33, h * 0.52, w * 0.36, h * 0.36);
    ctx.lineTo(w * 0.4, h * 0.36);
    ctx.quadraticCurveTo(w * 0.42, h * 0.5, c, h * 0.52);
    ctx.quadraticCurveTo(w * 0.58, h * 0.5, w * 0.6, h * 0.36);
    ctx.lineTo(w * 0.64, h * 0.36);
    ctx.quadraticCurveTo(w * 0.67, h * 0.52, w * 0.76, h * 0.58);
    ctx.lineTo(w, h * 0.58);
    ctx.lineTo(w, h);
    ctx.closePath();
  };
  ctx.save();
  body();
  ctx.clip();
  ctx.fillStyle = '#17161a';
  ctx.fillRect(0, 0, w, h);
  for (const s of [-1, 1]) {
    const g = ctx.createLinearGradient(c + s * w * 0.04, 0, c + s * w * 0.2, 0);
    g.addColorStop(0, '#8f0f16');
    g.addColorStop(0.5, '#d4232b');
    g.addColorStop(1, '#8f0f16');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(c + s * w * 0.12, h * 0.36);
    ctx.quadraticCurveTo(c + s * w * 0.03, h * 0.65, c + s * w * 0.055, h);
    ctx.lineTo(c + s * w * 0.15, h);
    ctx.quadraticCurveTo(c + s * w * 0.2, h * 0.7, c + s * w * 0.16, h * 0.36);
    ctx.fill();
  }
  ctx.strokeStyle = '#050506';
  ctx.lineWidth = 14;
  body();
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = '#0d0d10';
  ctx.fillRect(0, h * 0.9, w, h * 0.1);
  for (const s of [-1, 1]) {
    ctx.strokeStyle = '#c21f27';
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.moveTo(c + s * w * 0.12, h * 0.4);
    ctx.quadraticCurveTo(c + s * w * 0.13, h * 0.2, c + s * w * 0.2, 0);
    ctx.stroke();
    ctx.fillStyle = '#c9ccd4';
    ctx.fillRect(c + s * w * 0.12 - 15, h * 0.3, 30, 15);
  }
  // Strap meets behind the neck.
  ctx.fillStyle = '#c21f27';
  ctx.fillRect(0, 0, w * 0.3, h * 0.07);
  ctx.fillRect(w * 0.7, 0, w * 0.3, h * 0.07);
};

const boxerShorts: Painter = (ctx, w, h) => {
  ctx.fillStyle = '#1b1a1f';
  ctx.fillRect(0, 0, w, h);
  for (const u of [0.25, 0.75]) {
    ctx.fillStyle = '#c01f27';
    ctx.beginPath();
    ctx.moveTo(w * u - w * 0.028, 0);
    ctx.lineTo(w * u + w * 0.028, 0);
    ctx.lineTo(w * u + w * 0.05, h);
    ctx.lineTo(w * u - w * 0.05, h);
    ctx.fill();
    ctx.strokeStyle = '#5c0c10';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  // Ribbed waistband and bound hem.
  ctx.fillStyle = '#0d0d10';
  ctx.fillRect(0, 0, w, h * 0.17);
  ctx.fillRect(0, h * 0.95, w, h * 0.05);
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 120; i++) {
    ctx.beginPath();
    ctx.moveTo((i / 120) * w, 0);
    ctx.lineTo((i / 120) * w, h * 0.17);
    ctx.stroke();
  }
};

export const APPEARANCES: Readonly<Record<string, Appearance>> = {
  ao_kannazuki: {
    heightCm: 162,
    bulk: 0.95,
    shoulderX: 0.16,
    stance: 'ninja',
    face: { skin: '#f0c3a1', blush: 'rgba(222,120,100,0.22)', iris: '#6d5a4a', brow: '#1d1a30', lips: '#c4746a', smile: -0.15 },
    hair: { base: '#23223f', light: '#5a5a94', dark: '#0c0b1a', style: 'straight', tailLength: 0.62 },
    top: { painter: ninjaTop, range: [1.15, 1.475], thickness: 0.009, piping: NAVY },
    bottom: { painter: ninjaShorts, legLength: 0.13 },
    fabric: { kind: 'silk', sheen: '#bfe6ff' },
    definition: 0.95,
    gloves: { cuff: '#1b2238', cuffTrim: '#35518f', hand: '#161a28', cuffRange: [0.3, 0.5], plated: true },
    boots: { shaft: '#232c4a', trim: '#38446e', sole: '#4a3526', shaftFrom: 0.68, laces: false },
    sash: { color: '#cdd6e4', panel: '#7db7d0', trim: NAVY },
    ribbon: '#a9d4ea',
    hairpins: true,
    earrings: false,
    grip: 0.35,
    rim: '#a8c8f0',
    trail: '#6fc8ff',
  },
  scarlett_walker: {
    heightCm: 173,
    bulk: 1.08,
    shoulderX: 0.172,
    stance: 'boxer',
    face: { skin: '#e8b088', blush: 'rgba(214,100,72,0.24)', iris: '#7a4a22', brow: '#6a4524', lips: '#c2604f', smile: 0.55 },
    hair: { base: '#a87a42', light: '#e6c284', dark: '#5f3d1b', style: 'wavy', tailLength: 0.44 },
    top: { painter: boxerTop, range: [1.13, 1.46], thickness: 0.009, piping: null },
    bottom: { painter: boxerShorts, legLength: 0.17 },
    fabric: { kind: 'jersey', sheen: '#7a6a74' },
    definition: 1.25,
    gloves: { cuff: '#b81d25', cuffTrim: '#5c0c10', hand: '#17161a', cuffRange: [0.42, 0.5], plated: false },
    boots: { shaft: '#19181c', trim: '#b01c24', sole: '#0c0b0c', shaftFrom: 0.55, laces: true },
    sash: null,
    ribbon: null,
    hairpins: false,
    earrings: true,
    grip: 1,
    rim: '#ffb38a',
    trail: '#ff1f38',
  },
};

/** Second-player colours, used when both sides pick the same character. */
const ALTERNATES: Readonly<Record<string, (base: Appearance) => Appearance>> = {
  ao_kannazuki: (base) => ({
    ...base,
    hair: { ...base.hair, base: '#b9bfd0', light: '#f2f5ff', dark: '#6c7388' },
    gloves: { ...base.gloves, cuff: '#5a1420', cuffTrim: '#b33a4a', hand: '#241016' },
    boots: { ...base.boots, shaft: '#571623', trim: '#a23444' },
    sash: { color: '#e9d9c8', panel: '#c2414f', trim: '#5a1420' },
    ribbon: '#e25563',
    rim: '#ffb0b8',
    hueShift: 145,
    trail: '#ff86b0',
  }),
  scarlett_walker: (base) => ({
    ...base,
    hair: { ...base.hair, base: '#3a2420', light: '#7a4a3c', dark: '#160d0c' },
    gloves: { ...base.gloves, cuff: '#1f5fb8', cuffTrim: '#0c2850' },
    boots: { ...base.boots, trim: '#1f5fb8' },
    rim: '#8ab8ff',
    hueShift: -143,
    trail: '#4f7bff',
  }),
};

export function appearanceFor(charId: string, isAlternate = false): Appearance {
  const base = APPEARANCES[charId] ?? APPEARANCES.scarlett_walker!;
  return isAlternate ? (ALTERNATES[charId]?.(base) ?? base) : base;
}
