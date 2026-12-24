import { STRIKE_ANIMS, type StrikeAnim } from './strikeAnims';

export const STRIKE_LOOKUP: Readonly<Record<string, StrikeAnim | undefined>> = STRIKE_ANIMS;
export const DEFAULT_ANIM: StrikeAnim = STRIKE_ANIMS.jabL!;
