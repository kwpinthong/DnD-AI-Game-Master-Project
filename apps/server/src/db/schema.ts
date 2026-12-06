import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

// Times are Unix epoch milliseconds (integer).

/** Key/value facts about this database (e.g. when it was created). */
export const appMeta = sqliteTable('app_meta', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

/**
 * A game players join with its invite code. `invite_code` is stored normalised: upper-case, no
 * spaces or dashes; the owner can replace it (the old code stops working).
 */
export const game = sqliteTable('game', {
  id: text('id').primaryKey(),
  inviteCode: text('invite_code').notNull().unique(),
  name: text('name').notNull().default(''),
  /** 'online' (2-6 players) or 'single' (1 player). */
  mode: text('mode', { enum: ['online', 'single'] }).notNull().default('online'),
  /** The creator is a Human GM (no character, not a player). Single games never have one. */
  humanGm: integer('human_gm', { mode: 'boolean' }).notNull().default(false),
  /** GEN-198: the Human GM's NPC lines go out at once instead of waiting in the console (off by default). */
  autoApproveLines: integer('auto_approve_lines', { mode: 'boolean' }).notNull().default(false),
  /** GEN-116: how many NPC lines a turn may carry (an old game has the default: normal). */
  npcDialogue: text('npc_dialogue', { enum: ['low', 'normal', 'high'] }).notNull().default('normal'),
  /** GEN-177: the language tone, set at creation and locked at the start (an old game has A). */
  tone: text('tone', { enum: ['A', 'B', 'C'] }).notNull().default('A'),
  /** GEN-083: the source game ids of "ความทรงจำจากเกมก่อน" (JSON string[], 1-3); null = off (an old game is off). Locked at the start. */
  learningSources: text('learning_sources', { mode: 'json' }).$type<string[]>(),
  /** The member who created the game. ISK-017: no rights any more; only finds the creator's player key for the memory (GEN-083) at creation. */
  ownerMemberId: text('owner_member_id'),
  /** Set once by the start; mode and members are locked from then on. */
  startedAt: integer('started_at'),
  createdAt: integer('created_at').notNull(),
  /**
   * ISK-023: the round this one was played after in the same room (null = the room's first round, every old game).
   * No FK: deleting an old round must not touch the newer one. Unique: a round has at most one next round.
   */
  previousGameId: text('previous_game_id'),
  /** ISK-023: 1 for the room's first round (every old game), then previous + 1. */
  roundNo: integer('round_no').notNull().default(1),
}, (t) => [uniqueIndex('game_previous_game_id').on(t.previousGameId)]);

/**
 * A player inside one game, identified by name + PIN. The same name in another game is another
 * member. `name` is the normalised display name; `name_key` (lower-case) decides uniqueness.
 */
export const member = sqliteTable(
  'member',
  {
    id: text('id').primaryKey(),
    gameId: text('game_id')
      .notNull()
      .references(() => game.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    nameKey: text('name_key').notNull(),
    /** `scrypt$N$r$p$<salt b64>$<hash b64>`; the PIN itself is never stored. */
    pinHash: text('pin_hash').notNull(),
    /** Set when the 5th wrong PIN in 10 minutes arrives; joins are refused until then. */
    lockedUntil: integer('locked_until'),
    /** 'gm' only for the Human GM (the creator of a game with one). */
    role: text('role', { enum: ['player', 'gm'] }).notNull().default('player'),
    /** Set when the owner kicks the member: sessions are gone and the name cannot join again. */
    kickedAt: integer('kicked_at'),
    /** ISK-017: when the player pressed ready in the lobby; null = not ready (a newcomer, and everyone of an old game). */
    readyAt: integer('ready_at'),
    /** ISK-098: the first day whose talk is not in the player's memory yet (its summary failed); null = none waiting. */
    memoryPendingFromDay: integer('memory_pending_from_day'),
    /** ISK-023: when the player pressed "เล่นรอบใหม่" after the end; null = not (everyone of an old game). */
    rematchReadyAt: integer('rematch_ready_at'),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [uniqueIndex('member_game_name_key').on(t.gameId, t.nameKey)],
);

/** Wrong PINs since the member's last successful join (cleared on success and on lock). */
export const pinFailure = sqliteTable(
  'pin_failure',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    memberId: text('member_id')
      .notNull()
      .references(() => member.id, { onDelete: 'cascade' }),
    at: integer('at').notNull(),
  },
  (t) => [index('pin_failure_member_at').on(t.memberId, t.at)],
);

/** A logged-in browser. Only the SHA-256 of the bearer token is stored. */
export const session = sqliteTable(
  'session',
  {
    tokenHash: text('token_hash').primaryKey(),
    memberId: text('member_id')
      .notNull()
      .references(() => member.id, { onDelete: 'cascade' }),
    createdAt: integer('created_at').notNull(),
    expiresAt: integer('expires_at').notNull(),
  },
  (t) => [index('session_member').on(t.memberId)],
);

/**
 * Each game's own copy of its scenario (GEN-045), made from the template when the game is created.
 * `data` is the Scenario JSON of `@isekai/protocol`; always read it back through `parseScenario`.
 */
export const gameScenario = sqliteTable('game_scenario', {
  gameId: text('game_id')
    .primaryKey()
    .references(() => game.id, { onDelete: 'cascade' }),
  schemaVersion: integer('schema_version').notNull(),
  data: text('data').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

/**
 * A player's character: one per member, so one per player per game (the Human GM has none).
 * GEN-025 created the row as the "has a character" marker for the start check; GEN-047 adds the
 * identity (GDD §2) and the stats. The stats start at STARTING_STATS and only the engine changes
 * them; `karma` and `reputation` are never sent to players (they see the Social Title).
 */
export const character = sqliteTable('character', {
  memberId: text('member_id')
    .primaryKey()
    .references(() => member.id, { onDelete: 'cascade' }),
  createdAt: integer('created_at').notNull(),
  // --- GEN-047 (migration 0005_character) ---
  name: text('name').notNull().default(''),
  appearance: text('appearance').notNull().default(''),
  personality: text('personality').notNull().default(''),
  hp: integer('hp').notNull().default(100),
  hpMax: integer('hp_max').notNull().default(100),
  stamina: integer('stamina').notNull().default(30),
  staminaMax: integer('stamina_max').notNull().default(30),
  reputation: integer('reputation').notNull().default(0),
  karma: integer('karma').notNull().default(0),
  updatedAt: integer('updated_at'),
  // --- GEN-065: the start scenario sets these (and hp / hpMax / stamina / karma) at game start ---
  coins: integer('coins').notNull().default(0),
  /** Initial_Title of the start scenario; null before the start (the Social Title of Reputation then). */
  initialTitle: text('initial_title'),
  // --- ISK-006: preset avatar + the chips (JSON AppearanceTraits) `appearance` was built from; null = made before ---
  avatarId: text('avatar_id'),
  appearanceTraits: text('appearance_traits'),
});

// GEN-038: AI usage lives in its own file so parallel schema work merges cleanly.
export * from './schema-ai.ts';

// GEN-053: timeline event state, own file for the same reason.
export * from './schema-timeline.ts';

// GEN-048: the character loot step, own file for the same reason.
export * from './schema-loot.ts';

// GEN-050: who is where and who knows whose name, own file for the same reason.
export * from './schema-visibility.ts';

// GEN-056: the play room (phase state, actions, feed / narration), own file for the same reason.
export * from './schema-room.ts';

// GEN-060: items that changed hands between players, own file for the same reason.
export * from './schema-items.ts';

// GEN-064: Active skill / item uses per game day (Daily_Limit), own file for the same reason.
export * from './schema-tags.ts';
// GEN-054: NPC handles for companions, own file for the same reason.
export * from './schema-companion.ts';

// GEN-057: the AI GM turn loop (stored turn work, Constraint Lock, day memory), own file for the same reason.
export * from './schema-gm.ts';

// GEN-066: a trip that ends when the turn closes, own file for the same reason.
export * from './schema-travel.ts';

// GEN-068: the weather of each period, own file for the same reason.
export * from './schema-weather.ts';
// GEN-055: unlocked skills, unlock progress and library reveals, own file for the same reason.
export * from './schema-skills.ts';
// GEN-058: the Human GM's override log, own file for the same reason.
export * from './schema-gm-console.ts';
// GEN-059: how the game ended, own file for the same reason.
export * from './schema-finale.ts';
// GEN-065: each character's start scenario (origin), own file for the same reason.
export * from './schema-origin.ts';
export * from './schema-strategy.ts';
// GEN-095: timed curses on players and NPCs, own file for the same reason.
export * from './schema-statuses.ts';
// GEN-078: the score, comment and 👍 members give after the end, own file for the same reason.
export * from './schema-rating.ts';
// GEN-147: the game data (seeded once from the asset files) and its edit log, own file for the same reason.
export * from './schema-game-data.ts';
// GEN-178: the style review rounds and their proposed Voice rules, own file for the same reason.
export * from './schema-style-review.ts';
// GEN-167: the Thai style eval rounds, own file for the same reason.
export * from './schema-style-eval.ts';
// GEN-080: the learning entries kept across games and the per-game extract state, own file for the same reason.
export * from './schema-learning.ts';
// GEN-149: chat with an NPC outside the turn, own file for the same reason.
export * from './schema-npc-chat.ts';
// ISK-001: games the server owner closed early (state + audit), own file for the same reason.
export * from './schema-close.ts';
// ISK-010: players' bug reports / ideas and the owner's status changes, own file for the same reason.
export * from './schema-feedback.ts';
// ISK-116: the server owner's admin sessions (token SHA-256 only), own file for the same reason.
export * from './schema-admin.ts';
// ISK-120: uploaded icon images (PNG / WebP bytes), own file for the same reason.
export * from './schema-images.ts';
