import * as THREE from 'three';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { GameLoop } from '../src/core/GameLoop';
import { ResolutionGovernor } from '../src/core/ResolutionGovernor';
import { BEATS, beatEnvelope, CinematicBeat } from '../src/rendering/CinematicBeat';
import { type BodyMesh, createBodyMesh, garmentGeometry, shortsCut, skinGeometry, topCut } from '../src/rendering/models/bodyMesh';
import { PartAssembler } from '../src/rendering/models/PartAssembler';
import { bindJoints, boneIndex } from '../src/rendering/models/skeleton';
import { extractSurface } from '../src/rendering/models/surfaceNets';
import { isQuality, pixelRatioFor, QUALITY_LEVELS, QUALITY_PROFILES } from '../src/rendering/quality';
import { normalsFromHeight } from '../src/rendering/surfaceMaps';
import { parseSettings } from '../src/state/appStore';

afterEach(() => vi.unstubAllGlobals());

describe('quality presets', () => {
  test('never exceed twice the CSS resolution', () => {
    for (const level of QUALITY_LEVELS) expect(pixelRatioFor(QUALITY_PROFILES[level], 640, 360, 3)).toBeLessThanOrEqual(2);
  });

  test('stay inside the pixel budget on a large high-DPI window', () => {
    for (const level of QUALITY_LEVELS) {
      const ratio = pixelRatioFor(QUALITY_PROFILES[level], 2560, 1440, 2);
      expect(2560 * 1440 * ratio * ratio).toBeLessThanOrEqual(QUALITY_PROFILES[level].pixelBudget * 1.001);
    }
  });

  test('get cheaper from high to low', () => {
    const { low, medium, high } = QUALITY_PROFILES;
    for (const key of ['pixelBudget', 'shadowMapSize', 'particles', 'petals', 'mistCards', 'reflectionSize'] as const) {
      expect(low[key]).toBeLessThan(medium[key]);
      expect(medium[key]).toBeLessThan(high[key]);
    }
  });

  test('are saved and restored; unknown names fall back to high', () => {
    expect(parseSettings('{"quality":"medium"}').quality).toBe('medium');
    expect(parseSettings('{"quality":"ultra"}').quality).toBe('high');
    expect(isQuality(undefined)).toBe(false);
  });
});

describe('resolution recovery', () => {
  const feed = (g: ResolutionGovernor, seconds: number, frames: number): void => {
    for (let i = 0; i < frames; i++) g.sample(seconds);
  };

  test('returns to full resolution once frames are fast again', () => {
    const g = new ResolutionGovernor();
    feed(g, 1 / 30, 200);
    expect(g.scale).toBeLessThan(1);
    feed(g, 1 / 60, 3000);
    expect(g.scale).toBe(1);
  });

  test('waits longer after a raise that did not hold', () => {
    const framesToRaise = (g: ResolutionGovernor): number => {
      const before = g.scale;
      let frames = 0;
      while (g.scale <= before && frames < 10_000) {
        g.sample(1 / 60);
        frames += 1;
      }
      return frames;
    };
    const g = new ResolutionGovernor();
    feed(g, 1 / 30, 120);
    const first = framesToRaise(g);
    feed(g, 1 / 30, 120);
    expect(framesToRaise(g)).toBeGreaterThan(first * 1.5);
  });
});

test('the loop never reports negative time after a restart', () => {
  let frame: (now: number) => void = () => {};
  vi.stubGlobal('requestAnimationFrame', (callback: (now: number) => void) => {
    frame = callback;
    return 1;
  });
  const deltas: number[] = [];
  new GameLoop({ tick: () => {}, render: (_alpha, delta) => deltas.push(delta) }).start();
  frame(performance.now() - 50);
  expect(deltas).toEqual([0]);
});

describe('camera beats', () => {
  test('start and end at rest and peak in between', () => {
    expect(beatEnvelope(0)).toBe(0);
    expect(beatEnvelope(1)).toBe(0);
    expect(beatEnvelope(0.14)).toBeCloseTo(1);
  });

  test('a small moment does not interrupt a bigger one', () => {
    const beat = new CinematicBeat();
    beat.play('ko');
    beat.update(0.2);
    beat.play('throwImpact');
    expect(beat.update(0.02).push).toBeGreaterThan(BEATS.throwImpact.push);
  });

  test('is over after its duration', () => {
    const beat = new CinematicBeat();
    beat.play('hold');
    beat.update(BEATS.hold.seconds + 0.01);
    expect(beat.update(0.01)).toEqual({ push: 0, orbit: 0, zoom: 0, lower: 0 });
  });
});

describe('height to normal conversion', () => {
  test('a flat surface points straight up', () => {
    const pixels = normalsFromHeight(new Float32Array(16).fill(0.5), 4, 2);
    expect([...pixels.slice(0, 4)]).toEqual([128, 128, 255, 255]);
  });

  test('a slope tilts the normal away from the rise', () => {
    const size = 8;
    const ramp = Float32Array.from({ length: size * size }, (_, i) => (i % size) / size);
    const pixels = normalsFromHeight(ramp, size, 2);
    expect(pixels[(3 * size + 3) * 4]).toBeLessThan(128);
  });
});

/** Counts how often each undirected edge is used; a closed surface uses every edge twice. */
function openEdges(index: readonly number[]): number {
  const uses = new Map<string, number>();
  for (let i = 0; i < index.length; i += 3) {
    for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) {
      const pair = [index[i + a]!, index[i + b]!].sort((x, y) => x - y).join('-');
      uses.set(pair, (uses.get(pair) ?? 0) + 1);
    }
  }
  return [...uses.values()].filter((count) => count % 2 !== 0).length;
}

test('surface nets turn a sphere field into a closed, outward-facing sphere', () => {
  const radius = 0.4;
  const { positions, normals, index } = extractSurface((x, y, z) => Math.hypot(x, y, z) - radius, [-0.6, -0.6, -0.6], [0.6, 0.6, 0.6], 0.05);
  expect(openEdges(index)).toBe(0);
  const at = (list: readonly number[], i: number): THREE.Vector3 => new THREE.Vector3().fromArray(list as number[], i * 3);
  for (let i = 0; i < positions.length / 3; i++) {
    expect(at(positions, i).length()).toBeCloseTo(radius, 3);
    expect(at(normals, i).dot(at(positions, i))).toBeGreaterThan(0);
  }
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [at(positions, index[i]!), at(positions, index[i + 1]!), at(positions, index[i + 2]!)];
    const face = b.clone().sub(a).cross(c.clone().sub(a));
    expect(face.dot(a)).toBeGreaterThanOrEqual(0);
  }
});

describe('character body', () => {
  const body: BodyMesh = createBodyMesh({ shoulderX: 0.165, armScale: 1, legScale: 1, definition: 1 });

  test('is one closed surface', () => {
    expect(body.positions.length / 3).toBeGreaterThan(5000);
    expect(openEdges(body.index)).toBe(0);
  });

  test('every vertex has skin weights that add up to one', () => {
    const weights = skinGeometry(body).getAttribute('skinWeight');
    for (let i = 0; i < weights.count; i++) {
      expect(weights.getX(i) + weights.getY(i) + weights.getZ(i) + weights.getW(i)).toBeCloseTo(1, 4);
    }
  });

  test('clothes stay between their hems and leave the hands free', () => {
    const extent = (geometry: THREE.BufferGeometry): THREE.Box3 => new THREE.Box3().setFromBufferAttribute(geometry.getAttribute('position') as THREE.BufferAttribute);
    const top = extent(garmentGeometry(body, topCut([1.15, 1.47], 0.009)));
    expect(top.min.y).toBeGreaterThan(1.13);
    expect(top.max.y).toBeLessThan(1.49);
    const shorts = extent(garmentGeometry(body, shortsCut(1.0, 0.15, 0.011)));
    expect(shorts.max.x).toBeLessThan(0.28);
    expect(shorts.max.y).toBeLessThan(1.02);
  });
});

test('rigid parts are baked into one mesh per material, tied to their bone', () => {
  const bind = bindJoints({ shoulderX: 0.16 });
  const parts = new PartAssembler(bind);
  const [gold, cloth] = [new THREE.MeshBasicMaterial(), new THREE.MeshBasicMaterial()];
  parts.rigid('head', new THREE.BoxGeometry(0.1, 0.1, 0.1), gold);
  parts.rigid('handL', new THREE.OctahedronGeometry(0.1), gold);
  parts.rigid('hips', new THREE.BoxGeometry(0.1, 0.1, 0.1), cloth).position.y = 0.5;
  const built = parts.build();
  expect(built).toHaveLength(2);
  const { geometry } = built.find((part) => part.material === cloth)!;
  expect(geometry.getAttribute('skinIndex').getX(0)).toBe(boneIndex('hips'));
  const box = new THREE.Box3().setFromBufferAttribute(geometry.getAttribute('position') as THREE.BufferAttribute);
  expect(box.max.y).toBeCloseTo(bind.hips.position.y + 0.55);
});
