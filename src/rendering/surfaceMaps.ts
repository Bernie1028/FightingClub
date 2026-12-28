/** Procedural PBR texture sets: colour, normal and roughness painted together so details line up. */
import * as THREE from 'three';
import { createRng, type Rng } from '../core/rng';

type Context = CanvasRenderingContext2D;
type SurfacePainter = (color: Context, height: Context, size: number, rng: Rng) => void;

export interface SurfaceMaps {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
}

interface SurfaceOptions {
  repeat?: [number, number];
  /** Slope exaggeration of the normal map. */
  relief?: number;
  /** Roughness where the height map is black / white. */
  roughness?: [number, number];
}

function createContext(size: number): Context {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('2D canvas is not available');
  return context;
}

function toTexture(context: Context, repeat: [number, number], srgb: boolean): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(context.canvas);
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(...repeat);
  texture.anisotropy = 8;
  return texture;
}

/** Tangent-space normals (RGB) of a tiling height field. Pure, so it can be tested. */
export function normalsFromHeight(height: Float32Array, size: number, relief: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(size * size * 4);
  const at = (x: number, y: number): number => height[((y + size) % size) * size + ((x + size) % size)]!;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x - 1, y) - at(x + 1, y)) * relief;
      // Canvas rows run downward while texture v runs upward.
      const dy = (at(x, y + 1) - at(x, y - 1)) * relief;
      const scale = 127.5 / Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      out[i] = 127.5 + dx * scale;
      out[i + 1] = 127.5 + dy * scale;
      out[i + 2] = 127.5 + scale;
      out[i + 3] = 255;
    }
  }
  return out;
}

function readHeight(context: Context, size: number): Float32Array {
  const { data } = context.getImageData(0, 0, size, size);
  return Float32Array.from({ length: size * size }, (_, i) => data[i * 4]! / 255);
}

function writePixels(size: number, pixels: Uint8ClampedArray): Context {
  const context = createContext(size);
  const image = context.createImageData(size, size);
  image.data.set(pixels);
  context.putImageData(image, 0, 0);
  return context;
}

function surface(size: number, painter: SurfacePainter, options: SurfaceOptions = {}): SurfaceMaps {
  const { repeat = [1, 1], relief = 3, roughness = [0.9, 0.6] } = options;
  const color = createContext(size);
  const height = createContext(size);
  painter(color, height, size, createRng(size * 31 + 7));
  const field = readHeight(height, size);
  const rough = new Uint8ClampedArray(size * size * 4);
  field.forEach((h, i) => {
    rough.set([255, (roughness[0] + (roughness[1] - roughness[0]) * h) * 255, 0, 255], i * 4);
  });
  return {
    map: toTexture(color, repeat, true),
    normalMap: toTexture(writePixels(size, normalsFromHeight(field, size, relief)), repeat, false),
    roughnessMap: toTexture(writePixels(size, rough), repeat, false),
  };
}

const gray = (value: number): string => `rgb(${value},${value},${value})`;

/** Wavy line drawn into both layers at the same place. */
function grainLine(layers: readonly (readonly [Context, string])[], points: readonly number[], width: number): void {
  const [x0, y0, x1, y1, x2, y2, x3, y3] = points as [number, number, number, number, number, number, number, number];
  for (const [context, style] of layers) {
    context.strokeStyle = style;
    context.lineWidth = width;
    context.beginPath();
    context.moveTo(x0, y0);
    context.bezierCurveTo(x1, y1, x2, y2, x3, y3);
    context.stroke();
  }
}

const PLANKS = 12;

/** Old hinoki deck boards with worn edges, joints and pegs. */
export const deckPlanks = (repeat: [number, number]): SurfaceMaps =>
  surface(1024, (color, height, size, rng) => {
    const board = size / PLANKS;
    for (let i = 0; i < PLANKS; i++) {
      const y = i * board;
      const shade = 0.72 + rng.next() * 0.5;
      const warm = rng.range(-5, 8);
      color.fillStyle = `rgb(${88 * shade + warm},${51 * shade},${34 * shade - warm * 0.4})`;
      color.fillRect(0, y, size, board);
      height.fillStyle = gray(168 + rng.next() * 40);
      height.fillRect(0, y, size, board);
      for (let n = 0; n < 40; n++) {
        const gy = y + rng.next() * board;
        const isLight = rng.chance(0.3);
        const layers = [
          [color, `rgba(${isLight ? '158,102,66' : '12,5,3'},${rng.next() * 0.24})`],
          [height, `rgba(${isLight ? '255,255,255' : '0,0,0'},${rng.next() * 0.2})`],
        ] as const;
        grainLine(layers, [0, gy, size * 0.3, gy + rng.range(-5, 5), size * 0.7, gy + rng.range(-5, 5), size, gy], rng.range(0.5, 2));
      }
      const joint = rng.next() * size;
      for (const [context, groove] of [[color, 'rgba(4,2,2,0.9)'], [height, '#000']] as const) {
        // Rounded board edges: a soft slope into the gap.
        const slope = context.createLinearGradient(0, y - 6, 0, y + 9);
        slope.addColorStop(0, 'rgba(0,0,0,0)');
        slope.addColorStop(0.42, groove);
        slope.addColorStop(0.58, groove);
        slope.addColorStop(1, 'rgba(0,0,0,0)');
        context.fillStyle = slope;
        context.fillRect(0, y - 6, size, 15);
        context.fillStyle = groove;
        context.fillRect(joint, y, 3, board);
        for (const side of [-15, 15]) {
          context.beginPath();
          context.arc(joint + side, y + board * 0.5, 4, 0, Math.PI * 2);
          context.fill();
        }
      }
    }
  }, { repeat, relief: 2.6, roughness: [0.95, 0.5] });

export const woodGrain = (): SurfaceMaps =>
  surface(512, (color, height, size, rng) => {
    color.fillStyle = '#5b3524';
    color.fillRect(0, 0, size, size);
    height.fillStyle = gray(170);
    height.fillRect(0, 0, size, size);
    for (let i = 0; i < 190; i++) {
      const isLight = rng.chance(0.35);
      const x = rng.next() * size;
      const layers = [
        [color, `rgba(${isLight ? '150,92,58' : '20,8,4'},${rng.next() * 0.3})`],
        [height, `rgba(${isLight ? '255,255,255' : '0,0,0'},${rng.next() * 0.28})`],
      ] as const;
      grainLine(layers, [x, 0, x + rng.range(-9, 9), size * 0.3, x + rng.range(-9, 9), size * 0.7, x, size], rng.range(0.6, 3.4));
    }
  }, { relief: 1.8, roughness: [0.85, 0.42] });

/** Courtyard paving, damp in the joints. */
export const stoneTiles = (repeat: [number, number]): SurfaceMaps =>
  surface(1024, (color, height, size, rng) => {
    color.fillStyle = '#161b22';
    color.fillRect(0, 0, size, size);
    height.fillStyle = '#000';
    height.fillRect(0, 0, size, size);
    const [rows, columns] = [6, 4];
    const [rh, cw] = [size / rows, size / columns];
    for (let r = 0; r < rows; r++) {
      const shift = r % 2 ? cw / 2 : 0;
      for (let c = 0; c < columns; c++) {
        const tone = rng.range(56, 98);
        const level = rng.range(165, 215);
        // The shifted row wraps around, so draw it twice.
        for (const wrap of [0, -size]) {
          const x = c * cw + shift + wrap;
          color.fillStyle = `rgb(${tone * 0.94},${tone},${tone * 1.12})`;
          color.fillRect(x + 4, r * rh + 4, cw - 8, rh - 8);
          for (let inset = 3; inset <= 9; inset += 2) {
            height.fillStyle = gray(level * (inset / 9));
            height.fillRect(x + inset, r * rh + inset, cw - inset * 2, rh - inset * 2);
          }
        }
      }
    }
    speckle([color, height], size, rng, 7000, 0.12);
  }, { repeat, relief: 2.4, roughness: [0.35, 0.8] });

function speckle(contexts: readonly Context[], size: number, rng: Rng, count: number, opacity: number): void {
  for (let i = 0; i < count; i++) {
    const style = `rgba(${rng.chance(0.5) ? '255,255,255' : '0,0,0'},${rng.next() * opacity})`;
    const [x, y, r] = [rng.next() * size, rng.next() * size, rng.range(0.6, 3.6)];
    for (const context of contexts) {
      context.fillStyle = style;
      context.beginPath();
      context.arc(x, y, r, 0, Math.PI * 2);
      context.fill();
    }
  }
}

export const roughStone = (): SurfaceMaps =>
  surface(512, (color, height, size, rng) => {
    color.fillStyle = '#767d85';
    color.fillRect(0, 0, size, size);
    height.fillStyle = gray(140);
    height.fillRect(0, 0, size, size);
    speckle([color, height], size, rng, 9000, 0.24);
    // Moss and rain stains.
    for (let i = 0; i < 26; i++) {
      const [x, y, r] = [rng.next() * size, rng.next() * size, rng.range(20, 70)];
      const stain = color.createRadialGradient(x, y, 0, x, y, r);
      stain.addColorStop(0, `rgba(${rng.chance(0.5) ? '58,74,52' : '40,46,54'},0.4)`);
      stain.addColorStop(1, 'rgba(0,0,0,0)');
      color.fillStyle = stain;
      color.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }, { relief: 3.2, roughness: [0.95, 0.7] });

/** Rounded clay tiles in overlapping rows. */
export const roofTiles = (): SurfaceMaps =>
  surface(512, (color, height, size, rng) => {
    const columns = 8;
    const cell = size / columns;
    for (let c = 0; c < columns; c++) {
      const ridge = height.createLinearGradient(c * cell, 0, (c + 1) * cell, 0);
      for (let i = 0; i <= 8; i++) ridge.addColorStop(i / 8, gray(20 + 200 * Math.sin((i / 8) * Math.PI) ** 0.7));
      height.fillStyle = ridge;
      height.fillRect(c * cell, 0, cell, size);
      for (let r = 0; r < columns; r++) {
        const tone = rng.range(0.75, 1.15);
        color.fillStyle = `rgb(${50 * tone},${63 * tone},${80 * tone})`;
        color.fillRect(c * cell, r * cell, cell, cell);
        const lap = height.createLinearGradient(0, r * cell, 0, (r + 1) * cell);
        lap.addColorStop(0, 'rgba(0,0,0,0.65)');
        lap.addColorStop(0.25, 'rgba(0,0,0,0)');
        height.fillStyle = lap;
        height.fillRect(c * cell, r * cell, cell, cell);
      }
      color.fillStyle = 'rgba(4,7,12,0.7)';
      color.fillRect(c * cell - 3, 0, 6, size);
    }
    for (let r = 0; r < columns; r++) color.fillRect(0, r * cell - 2, size, 5);
  }, { relief: 5, roughness: [0.92, 0.58] });

/** Pebbled leather for gloves and boots. */
export const leatherGrain = (repeat: [number, number]): SurfaceMaps =>
  surface(256, (color, height, size, rng) => {
    color.fillStyle = '#fff';
    color.fillRect(0, 0, size, size);
    height.fillStyle = '#222';
    height.fillRect(0, 0, size, size);
    for (let i = 0; i < 900; i++) {
      const [x, y, r] = [rng.next() * size, rng.next() * size, rng.range(4, 8)];
      const dome = height.createRadialGradient(x, y, 0, x, y, r);
      dome.addColorStop(0, `rgba(235,235,235,${rng.range(0.5, 0.95)})`);
      dome.addColorStop(1, 'rgba(120,120,120,0)');
      height.fillStyle = dome;
      height.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }, { repeat, relief: 1.5, roughness: [0.72, 0.34] });

/** Diagonal satin weave with a faint wave brocade. */
export const silkWeave = (repeat: [number, number]): SurfaceMaps =>
  surface(256, (color, height, size) => {
    color.fillStyle = '#fff';
    color.fillRect(0, 0, size, size);
    height.fillStyle = gray(128);
    height.fillRect(0, 0, size, size);
    height.lineWidth = 2;
    for (let i = -size; i < size; i += 8) {
      height.strokeStyle = 'rgba(255,255,255,0.35)';
      height.beginPath();
      height.moveTo(i, 0);
      height.lineTo(i + size, size);
      height.stroke();
    }
    // Overlapping wave crests; the pattern tiles every half texture.
    const step = size / 4;
    height.strokeStyle = 'rgba(0,0,0,0.5)';
    for (let r = -1; r <= 8; r++) {
      for (let c = -1; c <= 4; c++) {
        for (const radius of [0.48, 0.32, 0.16]) {
          height.beginPath();
          height.arc((c + (r % 2 ? 0.5 : 0)) * step, (r * step) / 2, radius * step, Math.PI, Math.PI * 2);
          height.stroke();
        }
      }
    }
  }, { repeat, relief: 0.9, roughness: [0.66, 0.46] });

/** Stretch jersey for sportswear. */
export const jerseyKnit = (repeat: [number, number]): SurfaceMaps =>
  surface(128, (color, height, size) => {
    color.fillStyle = '#fff';
    color.fillRect(0, 0, size, size);
    height.fillStyle = '#303030';
    height.fillRect(0, 0, size, size);
    height.strokeStyle = '#e0e0e0';
    height.lineWidth = 4;
    const cell = size / 8;
    for (let x = 0; x < 8; x++) {
      for (let y = -1; y < 9; y++) {
        height.beginPath();
        height.moveTo(x * cell + 1, y * cell);
        height.lineTo((x + 0.5) * cell, (y + 0.8) * cell);
        height.lineTo((x + 1) * cell - 1, y * cell);
        height.stroke();
      }
    }
  }, { repeat, relief: 1.1, roughness: [0.92, 0.7] });

/** Fine parallel strands running along v. */
export const hairStrands = (base: string, light: string, dark: string): SurfaceMaps =>
  surface(256, (color, height, size, rng) => {
    color.fillStyle = base;
    color.fillRect(0, 0, size, size);
    height.fillStyle = gray(120);
    height.fillRect(0, 0, size, size);
    for (let i = 0; i < 420; i++) {
      const isLight = rng.chance(0.45);
      const alpha = rng.next();
      const x = rng.next() * size;
      const layers = [[color, isLight ? light : dark], [height, isLight ? '#fff' : '#000']] as const;
      for (const [context] of layers) context.globalAlpha = alpha * 0.32;
      grainLine(layers, [x, 0, x + rng.range(-7, 7), size * 0.3, x + rng.range(-7, 7), size * 0.7, x, size], rng.range(0.5, 2.4));
    }
  }, { relief: 1.6, roughness: [0.75, 0.5] });

/**
 * Where water stands on the deck. R = film of water (clearcoat), G = roughness.
 * One texel grid covers the whole deck and is shared by the boards and the reflection.
 */
export function puddleMap(size = 512): THREE.DataTexture {
  const rng = createRng(4242);
  const lattice = Array.from({ length: 64 * 64 }, () => rng.next());
  const noise = (x: number, y: number): number => {
    const [ix, iy] = [Math.floor(x), Math.floor(y)];
    const smooth = (t: number): number => t * t * (3 - 2 * t);
    const [fx, fy] = [smooth(x - ix), smooth(y - iy)];
    const at = (a: number, b: number): number => lattice[(b & 63) * 64 + (a & 63)]!;
    const top = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * fx;
    const bottom = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * fx;
    return top + (bottom - top) * fy;
  };
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [u, v] = [x / size, y / size];
      const n = noise(u * 6, v * 6) * 0.56 + noise(u * 15 + 9, v * 15) * 0.29 + noise(u * 40, v * 40 + 5) * 0.15;
      const wet = THREE.MathUtils.smoothstep(n, 0.44, 0.62);
      const damp = THREE.MathUtils.smoothstep(n, 0.25, 0.5);
      data.set([wet * 255, (0.78 - damp * 0.3 - wet * 0.4) * 255, 0, 255], (y * size + x) * 4);
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/** Tiling cloud noise for mist and streaks. */
export function cloudNoise(size = 256): THREE.DataTexture {
  const rng = createRng(99);
  const field = new Float32Array(size * size);
  for (let octave = 0; octave < 5; octave++) {
    const cells = 4 << octave;
    const lattice = Array.from({ length: cells * cells }, () => rng.next());
    const at = (a: number, b: number): number => lattice[(b % cells) * cells + (a % cells)]!;
    for (let i = 0; i < field.length; i++) {
      const [x, y] = [((i % size) / size) * cells, (Math.floor(i / size) / size) * cells];
      const [ix, iy] = [Math.floor(x), Math.floor(y)];
      const [fx, fy] = [THREE.MathUtils.smoothstep(x - ix, 0, 1), THREE.MathUtils.smoothstep(y - iy, 0, 1)];
      const top = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * fx;
      const bottom = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * fx;
      field[i]! += (top + (bottom - top) * fy) * 0.5 ** (octave + 1);
    }
  }
  const data = new Uint8Array(size * size * 4);
  field.forEach((v, i) => data.set([v * 262, v * 262, v * 262, 255].map((c) => Math.min(255, c)), i * 4));
  const texture = new THREE.DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
