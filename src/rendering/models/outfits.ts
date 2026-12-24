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
  top: { painter: Painter; range: [number, number]; thickness: number; roughness: number };
  bottom: { painter: Painter; legPainter: Painter; legLength: number; roughness: number };
  gloves: { cuff: string; cuffTrim: string; hand: string; cuffRange: [number, number]; plated: boolean };
  boots: { shaft: string; trim: string; sole: string; shaftFrom: number; laces: boolean };
  sash: { color: string; panel: string; trim: string } | null;
  ribbon: string | null;
  hairpins: boolean;
  earrings: boolean;
  /** Fingers curled into a fist (1) or relaxed open hand (0). */
  grip: number;
  rim: string;
  accent: string;
}

const NAVY = '#1f2c55';

function silk(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const g = ctx.createLinearGradient(0, 0, w, 0);
  ['#4d8fb5', '#8cc3dc', '#62a5c6', '#a9d6e8', '#62a5c6', '#8cc3dc', '#4d8fb5'].forEach((c, i, all) =>
    g.addColorStop(i / (all.length - 1), c),
  );
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

/** Sleeveless high-collar bodice with a small keyhole and navy piping. Transparent = skin. */
const ninjaTop: Painter = (ctx, w, h) => {
  const c = w / 2;
  const outline = (): void => {
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, h * 0.5);
    // Front half: cut-in shoulders rising to the collar.
    ctx.lineTo(w * 0.23, h * 0.5);
    ctx.bezierCurveTo(w * 0.31, h * 0.42, w * 0.33, h * 0.22, w * 0.3, h * 0.12);
    ctx.lineTo(w * 0.3, 0);
    ctx.lineTo(w * 0.7, 0);
    ctx.lineTo(w * 0.7, h * 0.12);
    ctx.bezierCurveTo(w * 0.67, h * 0.22, w * 0.69, h * 0.42, w * 0.77, h * 0.5);
    ctx.lineTo(w, h * 0.5);
    ctx.lineTo(w, h);
    ctx.closePath();
  };
  ctx.save();
  outline();
  ctx.clip();
  silk(ctx, w, h);
  ctx.strokeStyle = NAVY;
  ctx.lineWidth = 20;
  outline();
  ctx.stroke();
  ctx.lineWidth = 3;
  ctx.globalAlpha = 0.45;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(c + s * w * 0.16, h);
    ctx.quadraticCurveTo(c + s * w * 0.15, h * 0.6, c + s * w * 0.19, h * 0.4);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // Back panel continues to the collar.
  ctx.restore();
  ctx.save();
  for (const [x0, x1] of [[0, w * 0.13], [w * 0.87, w]] as const) {
    ctx.fillStyle = '#6aabca';
    ctx.fillRect(x0, 0, x1 - x0, h * 0.52);
  }
  ctx.restore();
  // Collar and hem bands all the way round.
  ctx.fillStyle = '#86bfd9';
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
  ctx.lineWidth = 13;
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
    ctx.ellipse(c + s * w * 0.022, h * 0.17, w * 0.014, h * 0.022, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
};

const ninjaShorts: Painter = (ctx, w, h) => {
  silk(ctx, w, h);
  ctx.fillStyle = NAVY;
  ctx.fillRect(0, h * 0.9, w, h * 0.1);
  ctx.globalAlpha = 0.35;
  ctx.strokeStyle = NAVY;
  ctx.lineWidth = 3;
  for (const u of [0.22, 0.78]) {
    ctx.beginPath();
    ctx.moveTo(w * u, 0);
    ctx.lineTo(w * u, h);
    ctx.stroke();
  }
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
  ctx.fillStyle = '#1a191d';
  ctx.fillRect(0, 0, w, h);
  for (const u of [0.25, 0.75]) {
    ctx.fillStyle = '#c01f27';
    ctx.fillRect(w * u - w * 0.035, 0, w * 0.07, h);
  }
  ctx.fillStyle = '#0d0d10';
  ctx.fillRect(0, 0, w, h * 0.24);
  ctx.strokeStyle = 'rgba(255,255,255,0.07)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 90; i++) {
    ctx.beginPath();
    ctx.moveTo((i / 90) * w, 0);
    ctx.lineTo((i / 90) * w, h * 0.24);
    ctx.stroke();
  }
};

/** Shorts leg; the outer seam is at u = 0.75 (left leg) or 0.25 (right leg), painted on both. */
const boxerLeg: Painter = (ctx, w, h) => {
  ctx.fillStyle = '#1a191d';
  ctx.fillRect(0, 0, w, h);
  for (const u of [0.25, 0.75]) {
    ctx.fillStyle = '#c01f27';
    ctx.fillRect(w * u - w * 0.07, 0, w * 0.14, h);
  }
  ctx.fillStyle = '#0a0a0c';
  ctx.fillRect(0, h * 0.94, w, h * 0.06);
};

const ninjaLeg: Painter = (ctx, w, h) => {
  silk(ctx, w, h);
  ctx.fillStyle = NAVY;
  ctx.fillRect(0, h * 0.82, w, h * 0.18);
};

export const APPEARANCES: Readonly<Record<string, Appearance>> = {
  ao_kannazuki: {
    heightCm: 162,
    bulk: 0.95,
    shoulderX: 0.16,
    stance: 'ninja',
    face: { skin: '#f0c3a1', blush: 'rgba(222,120,100,0.22)', iris: '#6d5a4a', brow: '#1d1a30', lips: '#c4746a', smile: -0.15 },
    hair: { base: '#23223f', light: '#5a5a94', dark: '#0c0b1a', style: 'straight', tailLength: 0.62 },
    top: { painter: ninjaTop, range: [1.15, 1.475], thickness: 0.009, roughness: 0.42 },
    bottom: { painter: ninjaShorts, legPainter: ninjaLeg, legLength: 0.06, roughness: 0.42 },
    gloves: { cuff: '#1b2238', cuffTrim: '#35518f', hand: '#161a28', cuffRange: [0.3, 0.5], plated: true },
    boots: { shaft: '#232c4a', trim: '#38446e', sole: '#4a3526', shaftFrom: 0.68, laces: false },
    sash: { color: '#cdd6e4', panel: '#6fb0cf', trim: NAVY },
    ribbon: '#a9d4ea',
    hairpins: true,
    earrings: false,
    grip: 0.35,
    rim: '#a8c8f0',
    accent: '#7fd0ff',
  },
  scarlett_walker: {
    heightCm: 173,
    bulk: 1.08,
    shoulderX: 0.172,
    stance: 'boxer',
    face: { skin: '#e8b088', blush: 'rgba(214,100,72,0.24)', iris: '#7a4a22', brow: '#6a4524', lips: '#c2604f', smile: 0.55 },
    hair: { base: '#a87a42', light: '#e6c284', dark: '#5f3d1b', style: 'wavy', tailLength: 0.44 },
    top: { painter: boxerTop, range: [1.13, 1.46], thickness: 0.009, roughness: 0.36 },
    bottom: { painter: boxerShorts, legPainter: boxerLeg, legLength: 0.13, roughness: 0.52 },
    gloves: { cuff: '#b81d25', cuffTrim: '#5c0c10', hand: '#17161a', cuffRange: [0.42, 0.5], plated: false },
    boots: { shaft: '#19181c', trim: '#b01c24', sole: '#0c0b0c', shaftFrom: 0.55, laces: true },
    sash: null,
    ribbon: null,
    hairpins: false,
    earrings: true,
    grip: 1,
    rim: '#ffb38a',
    accent: '#ff5a3c',
  },
};

/** Neutral look for characters that only exist in JSON so far. */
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
    accent: '#ff7a8a',
  }),
  scarlett_walker: (base) => ({
    ...base,
    hair: { ...base.hair, base: '#3a2420', light: '#7a4a3c', dark: '#160d0c' },
    gloves: { ...base.gloves, cuff: '#1f5fb8', cuffTrim: '#0c2850' },
    boots: { ...base.boots, trim: '#1f5fb8' },
    rim: '#8ab8ff',
    accent: '#4f9bff',
  }),
};

export function appearanceFor(charId: string, isAlternate = false): Appearance {
  const base = APPEARANCES[charId] ?? APPEARANCES.scarlett_walker!;
  return isAlternate ? (ALTERNATES[charId]?.(base) ?? base) : base;
}
