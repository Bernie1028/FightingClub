/** Everything that changes between the graphics presets, in one table. */
export const QUALITY_LEVELS = ['low', 'medium', 'high'] as const;
export type Quality = (typeof QUALITY_LEVELS)[number];

export interface QualityProfile {
  maxPixelRatio: number;
  /** Upper bound on shaded pixels, so large high-DPI windows still reach 60 FPS. */
  pixelBudget: number;
  shadowMapSize: number;
  /** MSAA samples of the HDR target; FXAA runs on top at every level. */
  samples: number;
  bloom: boolean;
  /** Side length of the wet-floor reflection, 0 = off. */
  reflectionSize: number;
  /** Multiplier on particles per effect. */
  particles: number;
  petals: number;
  mistCards: number;
  /** Clearcoat and sheen lobes. */
  layeredMaterials: boolean;
}

export const QUALITY_PROFILES: Readonly<Record<Quality, QualityProfile>> = {
  low: {
    maxPixelRatio: 1,
    pixelBudget: 1_000_000,
    shadowMapSize: 1024,
    samples: 0,
    bloom: false,
    reflectionSize: 0,
    particles: 0.5,
    petals: 90,
    mistCards: 5,
    layeredMaterials: false,
  },
  medium: {
    maxPixelRatio: 1.5,
    pixelBudget: 1_700_000,
    shadowMapSize: 2048,
    samples: 2,
    bloom: true,
    reflectionSize: 512,
    particles: 0.8,
    petals: 170,
    mistCards: 9,
    layeredMaterials: true,
  },
  high: {
    maxPixelRatio: 2,
    pixelBudget: 2_400_000,
    shadowMapSize: 4096,
    samples: 4,
    bloom: true,
    reflectionSize: 1024,
    particles: 1,
    petals: 240,
    mistCards: 14,
    layeredMaterials: true,
  },
};

export const isQuality = (value: unknown): value is Quality => QUALITY_LEVELS.includes(value as Quality);

/** Device pixels per CSS pixel for a window of the given size. */
export function pixelRatioFor(profile: QualityProfile, width: number, height: number, devicePixelRatio: number): number {
  return Math.min(devicePixelRatio, profile.maxPixelRatio, Math.sqrt(profile.pixelBudget / Math.max(1, width * height)));
}
