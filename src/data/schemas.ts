import { z } from 'zod';
import type { MovesJson, StageJson } from '../engine/types';

const hitLevel = z.enum(['HIGH', 'MID', 'LOW']);
const frameCount = z.number().int().positive();
const window = z.tuple([frameCount, frameCount]);
const frames = z.object({ startup: frameCount, active: frameCount, recovery: frameCount });
const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/);

const strike = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    input: z.string().min(1),
    hitLevels: z.array(hitLevel).min(1),
    frames,
    damage: z.array(z.number().positive()).min(1),
    onBlock: z.number().int(),
    onHit: z.number().int().optional(),
    hitReaction: z
      .enum(['CRITICAL_STUN', 'LOW_LAUNCH', 'HIGH_LAUNCH', 'WALL_SPLAT', 'WALL_BOUNCE', 'KNOCKBACK', 'KNOCKDOWN'])
      .optional(),
    properties: z.array(z.enum(['LOW_CRUSH', 'AIRBORNE_LOW_CRUSH', 'GUARD_BREAK', 'SUPER_ARMOR_6_14F'])).optional(),
    advanceMeters: z.number().positive().optional(),
    notes: z.string(),
  })
  .refine((s) => s.hitLevels.length === s.damage.length, {
    message: 'hitLevels and damage must have one entry per hit',
  });

const throwMove = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  input: z.string().min(1),
  type: z.enum(['HIGH_THROW', 'LOW_THROW', 'COMMAND_THROW']),
  frames,
  damage: z.number().positive(),
  wallBonusDamage: z.number().positive().optional(),
  hiCounterDamage: z.number().positive().optional(),
  notes: z.string(),
});

const holdMove = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  input: z.string().min(1),
  type: z.enum(['HOLD_HIGH', 'HOLD_MID', 'HOLD_MID_P', 'HOLD_MID_K', 'HOLD_LOW']),
  activeWindow: window,
  damage: z.number().positive(),
  notes: z.string(),
});

const character = z.object({
  id: z.string().min(1),
  name: z.string(),
  nameEn: z.string(),
  image: z.string(),
  profile: z.object({
    nationality: z.string(),
    age: z.number().int().min(18),
    heightCm: z.number().positive(),
    weightKg: z.number().positive(),
    bloodType: z.string(),
    birthday: z.string(),
    style: z.string(),
    archetype: z.string(),
  }),
  stats: z.object({
    moveSpeedMps: z.number().positive(),
    sideStepEvadeFrames: window,
    throwDamageTier: z.string(),
    holdDamageTier: z.string(),
  }),
  strikes: z.array(strike).min(1),
  throwsAndHolds: z.array(z.union([throwMove, holdMove])).min(1),
});

export const movesSchema: z.ZodType<MovesJson> = z.object({
  system: z.object({
    fps: z.literal(60),
    baseHp: z.number().positive(),
    trianglePriority: z.string(),
    counterHitMultiplier: z.number().min(1),
    hiCounterMultiplier: z.number().min(1),
    holdWindowFrames: window,
    holdWhiffRecoveryFrames: frameCount,
    tagIn: z.object({ input: z.string(), startup: frameCount, onBlock: z.number() }),
  }),
  characters: z.array(character).min(1),
  tagCombos: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      trigger: z.string(),
      totalDamage: z.number(),
      unblockable: z.boolean(),
      stageInteraction: z.boolean(),
    }),
  ),
});

const tierId = z.enum(['TIER_UPPER', 'TIER_LOWER']);

export const stageSchema: z.ZodType<StageJson> = z.object({
  stageId: z.string(),
  name: z.string(),
  nameEn: z.string(),
  conceptArtFilename: z.string(),
  tiers: z.array(
    z.object({
      id: tierId,
      name: z.string(),
      dimensionsMeters: z.object({ width: z.number().positive(), depth: z.number().positive() }),
      surfaceMaterial: z.string(),
      elevationMeters: z.number(),
      ambientEffects: z.array(z.string()),
    }),
  ),
  dangerZones: z.array(
    z.object({
      id: z.string(),
      tierId: z.union([tierId, z.literal('BOTH')]),
      type: z.enum(['BREAKABLE_RAILING', 'DESTRUCTIBLE_PROP', 'SOLID_WALL']),
      bonusDamage: z.number().nonnegative(),
      triggersStageDrop: z.boolean().optional(),
      dropFallBonusDamage: z.number().optional(),
      targetTierId: tierId.optional(),
      hitReaction: z.string().optional(),
    }),
  ),
  lighting: z.object({
    keyLightColor: hexColor,
    keyLightIntensity: z.number().positive(),
    lanternAccentColor: hexColor,
    fogColor: hexColor,
    timeOfDay: z.string(),
  }),
});
