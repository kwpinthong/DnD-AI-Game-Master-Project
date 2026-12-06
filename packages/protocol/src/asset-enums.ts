import { PERIODS } from '@isekai/rules';

/**
 * GEN-183: the enum values of the game data sets (apps/server/assets, edited at /admin). The server's asset
 * schemas and the admin form both read these. Asset weathers are wider than the live `WEATHERS` of weather.ts.
 */
export const ASSET_RANKS = ['F', 'B', 'A', 'S', 'SS'] as const;
export const ASSET_ALIGNMENTS = ['Good', 'Evil', 'Neutral'] as const;
export const ASSET_PERIODS = PERIODS;
export const ASSET_WEATHERS = ['Clear', 'Clear Morning', 'Clear Night', 'Rain', 'Storm', 'Fog', 'Dark Night', 'Disaster'] as const;
export const ASSET_TRIGGER_TYPES = ['Active', 'Passive', 'Passive + Active'] as const;
/** What a numeric effect changes (Q-090 `Stat`). */
export const ASSET_STATS = ['HP', 'Stamina', 'd20', 'Karma', 'Coins'] as const;
/** Numeric effects the server computes itself (Q-090 `Effect_Type`); anything qualitative goes to the AI as text. */
export const ASSET_EFFECT_TYPES = [
  'restore',
  'damage_mult',
  'damage_reduce_pct',
  'damage_block',
  'flat_damage',
  'dot',
  'drain',
  'dice_bonus',
  'affinity',
  'stamina_cost',
  'env_stamina_reduce_pct',
  'secret_quota',
  'karma_lock',
  /** Cancels effects for the duration (Q-116: Day10_Strategies S4, Absolute Zero Law). */
  'nullify',
] as const;
/** The situations of a server line (server-lines.json); the server's SITUATION_SLOTS has the same keys. */
export const ASSET_SITUATIONS = ['time_announce', 'npc_arrive', 'npc_leave', 'farewell', 'generic_farewell'] as const;
/** Location `Safety` (Q-161). */
export const ASSET_LOCATION_SAFETIES = ['SAFE', 'NORMAL', 'DANGER', 'RESTRICTED'] as const;
/** Location `Rest_Quality` (Q-161). */
export const ASSET_REST_QUALITIES = ['poor', 'normal', 'good', 'excellent'] as const;
