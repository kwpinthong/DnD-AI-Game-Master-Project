import {
  PLAYER_TEXT_MAX,
  ActionVisibility,
  OMEN_MAX_LENGTH,
  actionTextProblem,
  normalizeActionText,
  type HitChange,
  type PlaceView,
  type RoomActionCode,
  type RoomGmStatus,
  type RoomEntry,
  type RoomLockCode,
  type RoomMoveCode,
  type RoomOmenCode,
  type RematchReadyEvent,
  type RematchStartedEvent,
  type RoomServerMessage,
  type RoomState,
  type RoomWhisperCode,
} from '@isekai/protocol';
import {
  NIGHT_PERIOD,
  isDrowsy,
  phaseStep,
  revealsPlayerName,
  secretQuotaUsed,
  type PeriodWeather,
  type PhaseErrorCode,
  type PhaseState,
  type PlayerResult,
  type TurnPoint,
} from '@isekai/rules';
import { and, eq } from 'drizzle-orm';
import type { Clock } from '../auth/join.ts';
import type { Db, DbOrTx } from '../db/client.ts';
import { game, roomEntry } from '../db/schema.ts';
import { arrivalText, dropLateJoiners, hasSpawnedLate, seatArrivals } from '../game/late-join.ts';
import { activeMembers, type MemberRow } from '../game/service.ts';
import { CryptoRng } from '../rng.ts';
import { characterNameOf, entryViewOf, placeViewOf } from './entry-view.ts';
import { moveChangesOf, nameOf, snapshotsOf, turnChangesOf } from './turn-changes.ts';
import { forbiddenKeysIn } from '../visibility/guard.ts';
import {
  ASTRAL_PLANE,
  closeAlliesOf,
  leaveHiddenEvidence,
  locationSnapshot,
  playerBondBetween,
  presenceOf,
  presencesInGame,
} from '../visibility/store.ts';
import { witnessesOf } from '../visibility/views.ts';
import { advanceTimeline, gmEventLines } from '../timeline/store.ts';
import type { GameAssets } from '../assets/load.ts';
import { drowsyStatusOf } from '../statuses/curses.ts';
import { completeTravel, travel, travellingTo, withHazard } from '../travel/service.ts';
import {
  applyLocationLog,
  locationActionRefusal,
  TRAIN_CAP_MESSAGE,
  TRAIN_USED_MESSAGE,
  withLocationRest,
} from '../game/location-actions.ts';
import { isOwnRestText } from '../game/rest-text.ts';
import { weatherAt, type WeatherService } from '../weather/service.ts';
import { applyCrisisLog, astralMembers, astralViewOf, omenCheck } from '../game/crisis.ts';
import { settleTurnProgress, withPeriodEndEffects } from '../skills/progress.ts';
import type { ClosedAction, DialogueStage, FinaleResolution, PhaseResolution, PhaseResolver, PlaceReaders, ResolutionEntry, ResolverStuck } from './resolver.ts';
import { getEnding, markNarrated, settleEnding } from '../finale/store.ts';
import { templateFinaleEntries } from '../gm/finale.ts';
import { closureOf } from '../admin/games.ts';
import { hasNews, insertNews, templateNews } from '../gm/news.ts';
import { periodAnnouncement } from '../gm/scene.ts';
import {
  ensurePhaseState,
  entriesFor,
  insertEntry,
  karmaOf,
  recordAction,
  savePhaseState,
  syncCharacterStats,
  withoutKicked,
  type RoomEntryRow,
} from './store.ts';

/** What the room needs of a socket: send text, and close it (a kicked member's, ISK-018). */
export interface RoomSocket {
  send(data: string): void;
  close(code: number): void;
}

/** ISK-018: a kicked member's socket ends like a refused session (`unauthorized`, the same close code as routes.ts). */
const KICKED_MESSAGE = 'ผู้ดูแลเชิญคุณออกจากเกมนี้แล้ว';
const KICKED_CLOSE = 4001;

const LOCK_MESSAGE: Record<RoomLockCode, string> = {
  not_a_player: 'GM ไม่มีตัวละคร จึงส่ง action ไม่ได้',
  exhausted: 'ตัวละครหมดแรง (Stamina 0) เทิร์นนี้ถูกบังคับพัก (REST ฟื้น +6) และถ้าโดนโจมตีจะเจ็บหนักขึ้น ส่ง action ไม่ได้',
  unconscious: 'ตัวละครสลบ (HP 0) 1 เทิร์น ส่ง action ไม่ได้ ระหว่างนี้คนอื่นขโมยของหรือปลิดชีพได้',
  recovering: 'ตัวละครถูกหามมาพักฟื้นที่สถานพยาบาลกลาง (2 เทิร์น) ส่ง action ไม่ได้จนกว่าจะหาย',
  astral_spirit: 'ตัวละครตายถาวร กลายเป็น Astral Spirit ส่ง action ไม่ได้อีก เห็นเหตุการณ์สาธารณะได้ทุกที่ และส่งลางสังหรณ์ได้คืนละครั้งในช่วง NOCTHERION',
  resolving: 'เทิร์นนี้ปิดรับ action แล้ว กำลังสรุปผล รอเทิร์นถัดไป',
  game_ended: 'เกมจบแล้ว ส่ง action ไม่ได้',
  traveling: 'เทิร์นนี้ใช้ไปกับการเดินทางข้ามโซนแล้ว ส่ง action ได้อีกเมื่อถึงที่หมายเทิร์นถัดไป',
  arriving: 'คุณเพิ่งข้ามมาถึงโลกนี้ ส่ง action ได้ตั้งแต่เทิร์นถัดไป',
};

const WHISPER_MESSAGE: Record<RoomWhisperCode, string> = {
  empty: 'พิมพ์ข้อความก่อนส่ง Whisper',
  text_too_long: `Whisper ยาวได้ไม่เกิน ${PLAYER_TEXT_MAX} ตัวอักษร`,
  not_a_player: 'GM ไม่มีตัวละคร จึงส่ง Whisper ไม่ได้',
  not_allowed: 'ส่ง Whisper ถึงคนนี้ไม่ได้ ต้องเป็นพันธมิตรที่สนิทกันพอก่อน',
  game_ended: 'เกมจบแล้ว ส่ง Whisper ไม่ได้',
  unconscious: LOCK_MESSAGE.unconscious,
  astral_spirit: 'Astral Spirit ส่ง Whisper ไม่ได้ ส่งได้แค่ลางสังหรณ์ในช่วง NOCTHERION',
};

const OMEN_MESSAGE: Record<RoomOmenCode, string> = {
  empty: 'พิมพ์ลางสังหรณ์ก่อนส่ง',
  too_long: `ลางสังหรณ์ยาวได้ไม่เกิน ${OMEN_MAX_LENGTH} ตัวอักษร`,
  not_astral: 'ส่งลางสังหรณ์ได้เฉพาะ Astral Spirit',
  not_noctherion: 'ส่งลางสังหรณ์ได้เฉพาะช่วง NOCTHERION',
  already_sent: 'คืนนี้ส่งลางสังหรณ์ไปแล้ว (ได้คืนละครั้ง)',
  unknown_target: 'ไม่มีผู้เล่นคนนี้ให้ส่งลางสังหรณ์ถึง',
  game_ended: 'เกมจบแล้ว ส่งลางสังหรณ์ไม่ได้',
};

/** When the resolver threw: the room shows this and offers `retry`. */
const GM_STUCK_MESSAGE = 'AI GM ติดขัด สรุปผลเทิร์นนี้ไม่ได้ action ทุกอันยังอยู่ กด "ลองใหม่" ได้';

const SECRET_QUOTA_MESSAGE = 'วันนี้ใช้ Secret ไปแล้ว (ได้วันละ 1 เทิร์น และฟรีอีก 1 เทิร์นในช่วง NOCTHERION) ส่งเป็น Public แทนได้';
const NIGHT_SECRET_QUOTA_MESSAGE = 'คืนนี้ใช้ Secret ฟรีของช่วง NOCTHERION ไปแล้ว (ได้คืนละ 1 เทิร์น) ส่งเป็น Public แทนได้';

export type SubmitReply = { type: 'action_accepted' } | { type: 'action_rejected'; code: RoomActionCode; message: string };
export type WhisperReply = { type: 'whisper_accepted' } | { type: 'whisper_rejected'; code: RoomWhisperCode; message: string };
export type OmenReply = { type: 'omen_accepted' } | { type: 'omen_rejected'; code: RoomOmenCode; message: string };
export type MoveReply =
  | { type: 'move_accepted'; kind: 'same_zone' | 'cross_zone' | 'rift'; place: PlaceView; arrives: 'now' | 'next_turn' }
  | { type: 'move_rejected'; code: RoomMoveCode; message: string };


export interface RoomService {
  /** Registers an authenticated socket: replays entries after `afterSeq`, then sends the room and `ready`. */
  join(socket: RoomSocket, me: MemberRow, afterSeq: number): void;
  leave(socket: RoomSocket): void;
  submit(socket: RoomSocket, input: { text: string; visibility: string; rest?: boolean; train?: boolean }): SubmitReply;
  /** A Whisper to one ally (GEN-067): stored as a `whisper` entry for sender, target and the Human GM. */
  whisper(socket: RoomSocket, input: { to: string; text: string }): WhisperReply;
  /** GEN-070 (Q-193): an Astral Spirit's one omen a night, stored as an `omen` entry for the target (and the Human GM). */
  omen(socket: RoomSocket, input: { to: string; text: string }): OmenReply;
  /** Tries a stuck turn again (GEN-057 C2); does nothing when the AI GM is not stuck. */
  retry(socket: RoomSocket): void;
  /** A walk to another place (GEN-066): no weather, start right, password or INFILTRATE from the room yet. */
  move(socket: RoomSocket, input: { to: string }): MoveReply;
  /** GEN-058 (Q-030): the resolved turn of a game with a Human GM, held until the GM approves it; undefined = none. */
  heldTurn(gameId: string): HeldTurn | undefined;
  /**
   * Publishes the held turn as `edit` returns it (the GM's narration / result changes), then goes on with the
   * game. false = nothing was held, or the publish failed (the room then offers retry).
   */
  approve(gameId: string, edit: (turn: HeldTurn) => PhaseResolution): boolean;
  /** Starts resolving a closed turn nobody works on (after a restart, before anyone entered the room). */
  wake(gameId: string): void;
  /** GEN-149: sends entries stored outside the turn (the NPC chat) to the open sockets of their recipients. */
  publish(gameId: string, rows: readonly { row: RoomEntryRow; recipients: ReadonlySet<string> }[]): void;
  /** ISK-001: the server owner closed the game (already stored): drop what waits for it and tell every open socket. */
  closed(gameId: string, event: { reason: string | null; hasSummary: boolean }): void;
  /** ISK-023: sends `message` to every open socket of the game (the end page hears the new round's readies). */
  notify(gameId: string, message: RematchReadyEvent | RematchStartedEvent): void;
  /**
   * ISK-018: the server owner kicked `memberId` (already stored): their open sockets get `unauthorized` and close
   * (like an ended session); `turnClosed` = the kick closed the turn, so it is resolved now.
   */
  kicked(gameId: string, memberId: string, turnClosed: boolean): void;
  /** Shutdown: forgets every socket (their close events no longer touch the database), then waits for running resolves. */
  stop(): Promise<void>;
}

/** A resolved turn before it is published. */
export interface HeldTurn {
  readonly at: TurnPoint;
  /** The engine state at the close (status `resolving`). */
  readonly state: PhaseState;
  readonly actions: readonly ClosedAction[];
  readonly resolution: PhaseResolution;
  /** GEN-059 (Q-205): the game's ending (entries only); approving publishes it instead of a turn. */
  readonly finale?: boolean;
  /** GEN-186: the scene of a period that just opened (`at` = its turn 1, entries only); approving publishes it, then the turn goes on. */
  readonly scene?: boolean;
  /** GEN-128: the NPC lines of a published turn (`at` = that turn, entries only); approving stores and sends them. */
  readonly dialogue?: boolean;
  /** GEN-197: with `dialogue`, who read each place's feed of that turn; approving sends the place's lines to them. */
  readonly places?: PlaceReaders;
}

const AWAITING_GM_PLAYER_MESSAGE = 'ผลของเทิร์นนี้รอ GM ตรวจและอนุมัติก่อน แล้วจะส่งให้ทุกคน';
const AWAITING_GM_MESSAGE = 'ผลของเทิร์นนี้รอคุณตรวจใน GM console แก้ได้ แล้วกดอนุมัติเพื่อส่งให้ผู้เล่น';

/**
 * The play room (GEN-056). Presence lives in memory (who has a socket open); everything players must not
 * lose lives in the database: the engine state, the actions, and every feed / narration entry with its
 * recipients. All database work is synchronous (better-sqlite3), so a replay and the socket registration
 * happen in one tick and no live entry can slip between them.
 */
export function createRoomService(
  db: Db,
  now: Clock,
  resolver: PhaseResolver,
  assets: GameAssets,
  log: (line: string) => void,
  weather?: WeatherService,
  /** Q-185: called once, after the publish that ends the game (finale / game_over) committed. */
  onGameEnded?: (gameId: string, status: 'finale' | 'game_over') => void,
  /** Q-221: the AI budget notice of a game for its owner / Human GM (null = under the ceiling). Default none. */
  budgetNotice?: (gameId: string) => string | null,
): RoomService {
  /** gameId → socket → member. */
  const rooms = new Map<string, Map<RoomSocket, MemberRow>>();
  const resolving = new Map<string, Promise<void>>();
  /** Games whose closed turn the resolver could not finish (GEN-057); cleared by `retry` or a restart. */
  const stuck = new Map<string, ResolverStuck>();
  /** Games with a Human GM whose resolved turn waits for approval (GEN-058); lost on restart, resolved again then. */
  const held = new Map<string, HeldTurn>();
  /** GEN-128: what waits behind the held one (NPC lines, a scene, an ending), shown in this order as each is approved. */
  const queued = new Map<string, HeldTurn[]>();
  /** Endings being told (GEN-059), awaited on shutdown. */
  const finaling = new Map<string, Promise<void>>();
  const shutdown = new AbortController();
  /** Weather picks still running (GEN-068), awaited on shutdown. */
  const picking = new Set<Promise<unknown>>();
  const rng = new CryptoRng();
  /** GEN-116: dialogue stages still running (the next turn does not wait for them), awaited on shutdown. */
  const dialogues = new Set<Promise<void>>();
  /** GEN-128: per game, the dialogue stages running; with a Human GM the next turn waits for them (their lines go to the console first). */
  const dialogueOf = new Map<string, Promise<void>>();
  /** GEN-157: after-turn work (the day summary) still running, awaited on shutdown; the games whose catch-up ran. */
  const afters = new Set<Promise<void>>();
  const caughtUp = new Set<string>();
  /** GEN-145: the period-change scene being written per game; the turn it opens waits for it before resolving. */
  const scenes = new Map<string, Promise<void>>();
  /** GEN-185: the games whose missing scene was looked for since this process started. */
  const sceneChecked = new Set<string>();
  /**
   * ISK-009: where each player who moved during the open turn was when it opened (their first move), for the arrival narration.
   * shortcut: in memory, so a restart mid-turn forgets a same-zone move made before it (no arrival paragraph then); store it if that shows in play.
   */
  const movedFrom = new Map<string, { turn: string; from: Map<string, string> }>();
  const turnKeyOf = (at: TurnPoint) => `${at.day}:${at.phase}:${at.turn}`;
  let stopped = false;

  function memberOf(socket: RoomSocket): MemberRow | undefined {
    for (const sockets of rooms.values()) {
      const me = sockets.get(socket);
      if (me) return me;
    }
    return undefined;
  }

  /** Every payload passes the GEN-050 guard; a payload with a GM-only key is dropped, never sent. */
  function send(socket: RoomSocket, message: RoomServerMessage): void {
    const leaks = forbiddenKeysIn(message);
    if (leaks.length > 0) {
      log(`[room] dropped a ${message.type} message with GM-only keys: ${leaks.join(', ')}`);
      return;
    }
    socket.send(JSON.stringify(message));
  }

  const placeView = (gameId: string, locationId: string | null) => placeViewOf(db, gameId, locationId, assets);
  const characterName = (memberId: string | null) => characterNameOf(db, memberId);
  const entryView = (row: RoomEntryRow, viewer: MemberRow): RoomEntry => entryViewOf(db, row, viewer, assets);

  /** Allies `me` may Whisper to and whose real name they see (GEN-067), by their presence ref. A discovered name alone (Q-134) opens no Whisper. */
  function alliesOf(me: MemberRow): { ref: string; name: string }[] {
    if (me.role === 'gm') return [];
    const visible = closeAlliesOf(db, me.id);
    if (visible.size === 0) return [];
    const active = new Set(activeMembers(db, me.gameId).map((m) => m.id));
    // GEN-070: the dead are nobody's Whisper ally.
    const presences = new Map(presencesInGame(db, me.gameId).flatMap((p) => (p.locationId === ASTRAL_PLANE ? [] : [[p.memberId, p.ref] as const])));
    return [...visible].flatMap((id) => {
      const ref = presences.get(id);
      return ref !== undefined && active.has(id) ? [{ ref, name: characterName(id) }] : [];
    });
  }

  /** The stored weather of the period `state` is in (GEN-068); null before it is picked. */
  function weatherView(gameId: string, state: PhaseState): PeriodWeather | null {
    const stored = weatherAt(db, gameId, state);
    return stored ? { weather: stored.weather, disaster: stored.disaster } : null;
  }

  const isEnded = (state: PhaseState) => state.status === 'finale' || state.status === 'game_over';
  const playing = (state: PhaseState) => state.status === 'collecting' || state.status === 'resolving';

  /** The period's weather, picked on first use; null without a weather service or when the pick failed. */
  async function weatherFor(gameId: string, state: PhaseState): Promise<PeriodWeather | null> {
    if (!weather || !playing(state)) return null;
    const run = weather.ensure(gameId, state);
    picking.add(run);
    try {
      const { weather: w, disaster } = await run;
      return { weather: w, disaster };
    } catch (error) {
      log(`[room] weather pick failed (game ${gameId}): ${error instanceof Error ? error.name : 'unknown error'}`);
      return null;
    } finally {
      picking.delete(run);
    }
  }

  /** A period just opened (or the room did): pick its weather if it has none yet, then show it to everyone. */
  function openPeriodWeather(gameId: string): void {
    if (!weather || stopped) return;
    const state = ensurePhaseState(db, gameId, now());
    if (!playing(state) || weatherAt(db, gameId, state) !== null) return;
    void weatherFor(gameId, state).then((w) => {
      if (w !== null && !stopped) broadcastRoom(gameId);
    });
  }

  function lockOf(me: MemberRow, state: PhaseState): RoomLockCode | null {
    if (me.role === 'gm') return 'not_a_player';
    if (!state.players[me.id]) return hasSpawnedLate(db, me.id) && !isEnded(state) ? 'arriving' : 'not_a_player';
    if (state.status === 'finale' || state.status === 'game_over') return 'game_ended';
    if (state.status === 'resolving') return 'resolving';
    const condition = state.players[me.id]!.condition;
    return condition === 'awake' ? null : condition;
  }

  function gmStatusFor(me: MemberRow, state: PhaseState): RoomGmStatus | null {
    if (closureOf(db, me.gameId)) return null; // ISK-001: a closed game waits for nothing
    if (held.has(me.gameId) && (state.status === 'resolving' || isEnded(state))) {
      return { code: 'awaiting_gm', message: me.role === 'gm' ? AWAITING_GM_MESSAGE : AWAITING_GM_PLAYER_MESSAGE, canRetry: false };
    }
    const s = stuck.get(me.gameId);
    // GEN-059: an untold ending of an ended game is stuck the same way (retry tells it).
    if (s && (state.status === 'resolving' || isEnded(state))) {
      // ISK-017: no owner: every member sees what only the owner / Human GM saw (the reason, not the generic line).
      return { code: s.code, message: s.ownerMessage, canRetry: s.code === 'stuck' };
    }
    // Q-221: while the game runs over its AI budget everyone keeps seeing why (from the stored usage).
    const notice = !isEnded(state) ? (budgetNotice?.(me.gameId) ?? null) : null;
    return notice === null ? null : { code: 'budget_reached', message: notice, canRetry: false };
  }

  function roomStateFor(
    me: MemberRow,
    state: PhaseState,
    members: MemberRow[],
    online: Set<string>,
    gameRow: { mode: 'online' | 'single' },
  ): RoomState {
    const { mode } = gameRow;
    // Q-229: the trip to another zone is this turn's action; shown as a lock, while `move` keeps its own refusal code.
    const lock = lockOf(me, state) ?? (me.role !== 'gm' && travellingTo(db, me.id) !== null ? ('traveling' as const) : null);
    const mine = state.submissions[me.id];
    const player = state.players[me.id];
    return {
      type: 'room',
      gameId: me.gameId,
      mode,
      day: state.day,
      phase: state.phase,
      turn: state.turn,
      status: state.status,
      weather: weatherView(me.gameId, state),
      // Q-195: who sent is the GM's to see; a player gets the count and their own flag only.
      members: members.map((m) => ({
        memberId: m.id,
        name: m.name,
        role: m.role,
        online: online.has(m.id),
        ...(me.role === 'gm' || m.id === me.id ? { submitted: m.id in state.submissions } : {}),
      })),
      submittedCount: Object.keys(state.submissions).length,
      you: {
        memberId: me.id,
        role: me.role,
        place: me.role === 'gm' ? null : placeView(me.gameId, presenceOf(db, me.id)?.locationId ?? null),
        lock: lock ? { code: lock, message: LOCK_MESSAGE[lock] } : null,
        secretUsed: player ? secretQuotaUsed(player, state) : false,
        drowsy: player ? isDrowsy(player, state.day) : false,
        drowsyStatus: drowsyStatusOf(assets, player ? isDrowsy(player, state.day) : false),
        action: mine ? { text: mine.text, visibility: mine.visibility, rest: mine.rest === true, ...(mine.train ? { train: true as const } : {}) } : null,
        allies: alliesOf(me),
        astral: me.role === 'gm' ? null : astralViewOf(db, me.gameId, state, me.id),
      },
      gmStatus: gmStatusFor(me, state),
    };
  }

  function broadcastRoom(gameId: string): void {
    const sockets = rooms.get(gameId);
    if (!sockets || sockets.size === 0) return;
    const state = ensurePhaseState(db, gameId, now());
    const members = activeMembers(db, gameId);
    const gameRow = db.select({ mode: game.mode }).from(game).where(eq(game.id, gameId)).get() ?? { mode: 'online' as const };
    const online = new Set([...sockets.values()].map((m) => m.id));
    for (const [socket, me] of sockets) send(socket, roomStateFor(me, state, members, online, gameRow));
  }

  function deliver(gameId: string, rows: readonly { row: RoomEntryRow; recipients: ReadonlySet<string> }[]): void {
    const sockets = rooms.get(gameId);
    if (!sockets) return;
    for (const { row, recipients } of rows) {
      for (const [socket, me] of sockets) if (recipients.has(me.id)) send(socket, { type: 'entry', entry: entryView(row, me) });
    }
  }

  /**
   * Who receives an entry: the GEN-050 witnesses (feed) or the one player (narration), plus the Human GM.
   * GEN-070 (Q-192): every Astral Spirit gets every feed, whatever the place (a feed is public by definition).
   */
  function recipientsOf(tx: DbOrTx, gameId: string, state: PhaseState, entry: NonNullable<PhaseResolution['entries']>[number]): Set<string> {
    const members = activeMembers(tx, gameId);
    const ids = new Set(members.map((m) => m.id));
    const recipients = new Set(members.filter((m) => m.role === 'gm' && !(entry.kind === 'feed' && entry.only)).map((m) => m.id));
    if (entry.kind === 'feed' && entry.only) {
      for (const id of entry.only) if (ids.has(id)) recipients.add(id);
      return recipients;
    }
    const only = entry.kind === 'narration' || entry.kind === 'npc' ? entry.memberId : null;
    if (only !== null) {
      if (ids.has(only)) recipients.add(only);
      return recipients;
    }
    for (const id of astralMembers(state)) if (ids.has(id)) recipients.add(id);
    const locations = locationSnapshot(tx, gameId);
    const actor = entry.kind === 'feed' && entry.actorMemberId !== null && ids.has(entry.actorMemberId) ? entry.actorMemberId : null;
    const at = entry.kind === 'narration' ? null : entry.locationId;
    const witnesses =
      at === null
        ? [...locations.keys(), ...(actor ? [actor] : [])]
        : witnessesOf({ locationId: at, actorMemberId: actor, visibility: 'public' }, locations);
    const own = new Set(entry.kind === 'feed' ? entry.except : []);
    for (const id of witnesses) if (ids.has(id) && !own.has(id)) recipients.add(id);
    return recipients;
  }

  /**
   * The resolver's results with every player's karma filled in from the character where the resolver did
   * not give one, so the engine's Q-087 Evil check reads the karma the cross-player rules wrote (GEN-060).
   */
  function withKarma(tx: DbOrTx, state: PhaseState, results: Readonly<Record<string, PlayerResult>>): Record<string, PlayerResult> {
    const karma = karmaOf(tx, state.order);
    const out: Record<string, PlayerResult> = { ...results };
    for (const id of state.order) {
      const k = karma.get(id);
      if (k !== undefined && out[id]?.karma === undefined) out[id] = { ...out[id], karma: k };
    }
    return out;
  }

  function hasHumanGm(gameId: string): boolean {
    return db.select({ humanGm: game.humanGm }).from(game).where(eq(game.id, gameId)).get()?.humanGm === true;
  }

  function autoApprovesLines(gameId: string): boolean {
    return db.select({ on: game.autoApproveLines }).from(game).where(eq(game.id, gameId)).get()?.on === true;
  }

  /**
   * Publishes a resolved turn in one transaction and opens the next turn. false = it is not published: the
   * turn is no longer the closed one, or the transaction failed (rolled back; the room then offers retry).
   */
  function publishTurn(gameId: string, turn: HeldTurn): boolean {
    const { state, actions, resolution } = turn;
    const outcome: { ended: 'finale' | 'game_over' | null } = { ended: null };
    /** Who read each place's feed of this turn: the late NPC lines of that place go to the same people, wherever they stand by then. */
    const placeAudience = new Map<string, ReadonlySet<string>>();
    const publish = () => db.transaction((tx) => {
          outcome.ended = null;
          const t = now();
          const current = ensurePhaseState(tx, gameId, t);
          if (current.status !== 'resolving' || current.day !== state.day || current.phase !== state.phase || current.turn !== state.turn) {
            return null;
          }
          const at = { day: current.day, phase: current.phase, turn: current.turn };
          // GEN-114: what each player's own values were before this turn's effects.
          const s0 = snapshotsOf(tx, assets, gameId, current, current.order);
          // GEN-129: each Public action, as it was typed, for the others at its place (never the actor; a Secret one gives none).
          const doers = actions.filter((a) => a.visibility === 'public' && a.locationId !== null);
          const seen = doers.map((a) => {
            const recipients = recipientsOf(tx, gameId, current, { kind: 'feed', locationId: a.locationId, actorMemberId: a.memberId, text: a.text, except: [a.memberId] });
            return { row: insertEntry(tx, gameId, { kind: 'player', at, locationId: a.locationId, text: a.text, meta: { actor: a.memberId } }, [...recipients], t), recipients };
          });
          const rows = [...seen, ...(resolution.entries ?? [])].map((entry) => {
            if ('row' in entry) return entry;
            const recipients = recipientsOf(tx, gameId, current, entry);
            const locationId = entry.kind === 'narration' ? null : entry.locationId;
            if (entry.kind === 'feed' && entry.locationId !== null && entry.actorMemberId === null) placeAudience.set(entry.locationId, new Set([...(placeAudience.get(entry.locationId) ?? []), ...recipients]));
            const fallback = entry.fallback ? { fallback: entry.fallback } : {};
            const meta =
              entry.kind === 'narration' && (entry.roll || entry.clue)
                ? { meta: { ...(entry.roll ? { roll: entry.roll } : {}), ...(entry.clue ? { clue: true as const } : {}) } }
                : entry.kind === 'npc'
                  ? { meta: { npc: { id: entry.npcId, kind: entry.npcKind, ...(entry.memberId !== null ? { private: true as const } : {}) } } }
                  : {};
            return { row: insertEntry(tx, gameId, { kind: entry.kind, at, locationId, text: entry.text, ...meta, ...fallback }, [...recipients], t), recipients };
          });
          // Q-229: what another player did to someone, for them (and the Human GM) only.
          const gmIds = activeMembers(tx, gameId).filter((m) => m.role === 'gm').map((m) => m.id);
          for (const h of resolution.hits ?? []) {
            const recipients = new Set([h.memberId, ...gmIds]);
            rows.push({ row: insertEntry(tx, gameId, { kind: 'hit', at, locationId: null, text: h.text, meta: { hit: h.hit } }, [...recipients], t), recipients });
          }
          // GEN-067: every Secret action that stood leaves a Hidden Evidence Tag at its place for this game day.
          for (const a of actions) {
            if (a.visibility === 'secret' && a.locationId !== null) {
              leaveHiddenEvidence(tx, { gameId, locationId: a.locationId, day: at.day, actorMemberId: a.memberId }, t);
            }
          }
          resolution.apply?.(tx);
          const s1 = snapshotsOf(tx, assets, gameId, current, current.order);
          // Stamina each player loses to a hazard place this turn (read before trips arrive).
          const hazard = new Map<string, number>();
          for (const [id, r] of Object.entries(withHazard(tx, assets, gameId, current, {}))) hazard.set(id, (current.players[id]?.stamina ?? 0) - (r.stamina ?? 0));
          // GEN-066: a turn spent in the forest / at the sea from day 5 costs Stamina, on top of what the resolver said.
          // GEN-055: on the period's last turn, end_of_period restores of skills / items (capped at max).
          // GEN-069 / Q-209 / Q-218: where each player rests (Rest_Quality, the inn / infirmary, REST passives).
          const settled = (results: Readonly<Record<string, PlayerResult>>) =>
            withLocationRest(
              tx,
              assets,
              gameId,
              current,
              withPeriodEndEffects(tx, assets, gameId, current, withHazard(tx, assets, gameId, current, withKarma(tx, current, results))),
            );
          let step = phaseStep(current, { type: 'resolved', results: settled(resolution.results ?? {}) }, rng);
          if (!step.ok) {
            log(`[room] resolver results refused (game ${gameId}): ${step.error.code}; the turn advances without them`);
            step = phaseStep(current, { type: 'resolved', results: settled({}) }, rng);
          }
          if (!step.ok) throw new Error(`phase engine refused an empty result: ${step.error.code}`);
          // ISK-015: who spawned after joining late takes a seat in the turn that opens now.
          const seated = isEnded(step.state) ? { state: step.state, arrived: [] } : seatArrivals(tx, gameId, step.state, t);
          applyLocationLog(tx, step.log, t);
          // GEN-070: carried to the clinic (half the coins), or dead for good (no place any more).
          applyCrisisLog(tx, assets, gameId, step.log, t);
          // ISK-018: a player kicked while this turn was resolved has no seat in the next one.
          const next = withoutKicked(tx, gameId, seated.state, rng);
          savePhaseState(tx, gameId, next, t);
          syncCharacterStats(tx, seated.state, t);
          // GEN-055: karma per day / period for the unlock rules, then the skills that unlock now.
          settleTurnProgress(tx, assets, gameId, current, t);
          // GEN-066: trips to another zone arrive, rift visitors go back (after the feed's witnesses were taken).
          completeTravel(tx, gameId, t);
          // The timeline follows each turn (GEN-053, GEN-096): events starting on the next turn become active for it.
          // GEN-114: the player's own log of the turn: numbers from the server's before / after, reasons from the engine's log.
          const s2 = snapshotsOf(tx, assets, gameId, next, current.order);
          const hits = new Map<string, readonly HitChange[]>((resolution.hits ?? []).map((h) => [h.memberId, h.hit.changes]));
          for (const id of current.order) {
            const [b0, b1, b2] = [s0.get(id), s1.get(id), s2.get(id)];
            if (!b0 || !b1 || !b2) continue;
            const changes = turnChangesOf(id, b0, b1, b2, { log: step.log, hazard, hits, ...(resolution.causes ? { causes: resolution.causes } : {}) });
            if (changes.length === 0) continue;
            const recipients = new Set([id, ...gmIds]);
            rows.push({ row: insertEntry(tx, gameId, { kind: 'changes', at, locationId: null, text: nameOf(tx, id), meta: { changes } }, [...recipients], t), recipients });
          }
          if (isEnded(next)) {
            advanceTimeline(tx, gameId, 'end', t);
            // The one place a game ends (GEN-052 engine → finale / game_over). Q-185 hooks its backup after commit.
            outcome.ended = next.status === 'finale' ? 'finale' : 'game_over';
            // GEN-059: the ending is decided with the end itself (positions and items as this turn left them).
            settleEnding(tx, assets, gameId, next, t);
          } else {
            const moved = advanceTimeline(tx, gameId, { day: next.day, phase: next.phase, turn: next.turn }, t);
            // Q-771: a GM-inserted event that starts now gets one feed line.
            if (moved.ok) rows.push(...gmEventLines(tx, gameId, moved.activated, { day: next.day, phase: next.phase, turn: next.turn }, t));
          }
          // GEN-145: a new period began: the server's announcement for the whole room, under the new period's first turn.
          const opened = !isEnded(next) && (next.day !== current.day || next.phase !== current.phase) ? { day: next.day, phase: next.phase, turn: next.turn } : null;
          if (opened) {
            const text = periodAnnouncement(assets, opened, current, rng);
            const recipients = recipientsOf(tx, gameId, next, { kind: 'feed', locationId: null, actorMemberId: null, text });
            rows.push({ row: insertEntry(tx, gameId, { kind: 'time', at: opened, locationId: null, text }, [...recipients], t), recipients });
            // ISK-015: a newcomer still not spawned a whole period after the one they joined in leaves (the seat is free).
            dropLateJoiners(tx, gameId, opened);
          }
          // ISK-015: everyone sees someone new arrive, by look and title (nobody knows them yet).
          for (const id of seated.arrived) {
            const text = arrivalText(tx, id);
            const recipients = recipientsOf(tx, gameId, next, { kind: 'feed', locationId: null, actorMemberId: null, text, except: [id] });
            rows.push({ row: insertEntry(tx, gameId, { kind: 'time', at: { day: next.day, phase: next.phase, turn: next.turn }, locationId: null, text }, [...recipients], t), recipients });
          }
          return { rows, ended: isEnded(next), opened };
        });
    let published: ReturnType<typeof publish>;
    const dbStart = performance.now();
    try {
      published = publish();
    } catch (error) {
      // Rolled back as a whole: nothing of the turn is written; the room offers retry.
      log(`[room] publish failed (game ${gameId}): ${error instanceof Error ? error.name : 'unknown error'}`);
      stuck.set(gameId, { code: 'stuck', message: GM_STUCK_MESSAGE, ownerMessage: GM_STUCK_MESSAGE });
      broadcastRoom(gameId);
      return false;
    }
    if (published === null) return false;
    stuck.delete(gameId);
    const socketStart = performance.now();
    deliver(gameId, published.rows);
    broadcastRoom(gameId);
    // GEN-115: counts only, never text.
    log(`[room] game=${gameId} publish db_ms=${Math.round(socketStart - dbStart)} socket_ms=${Math.round(performance.now() - socketStart)}`);
    const { dialogue, entries } = resolution;
    if (dialogue) startDialogue(gameId, turn.at, (publish) => dialogue(publish, entries, placeAudience), placeAudience);
    if (published.opened) startScene(gameId, published.opened);
    if (published.ended) startFinale(gameId);
    if (outcome.ended !== null) {
      try {
        onGameEnded?.(gameId, outcome.ended);
      } catch (error) {
        log(`[room] game-end hook failed (game ${gameId}): ${error instanceof Error ? error.name : 'unknown error'}`);
      }
    }
    return true;
  }

  /**
   * GEN-116: runs the second stage of a published turn in the background. Each batch it hands over is stored under the
   * turn's own day / phase / turn (a late line still belongs to its turn) and sent to the readers of the narration it
   * follows; nothing here holds the game, and a failure only costs the lines.
   */
  function startDialogue(
    gameId: string,
    at: HeldTurn['at'],
    run: (publish: Parameters<DialogueStage>[0]) => Promise<void>,
    places: PlaceReaders,
  ): void {
    if (stopped) return;
    // GEN-128 C3: with a Human GM the lines wait in the console like a turn; they count as stored once the GM approves them.
    // GEN-198: unless the GM switched on "อนุมัติบทพูดอัตโนมัติ": then they go out at once, as without a GM.
    const humanGm = hasHumanGm(gameId) && !autoApprovesLines(gameId);
    const kept: { entries: ResolutionEntry[]; stored: (() => void)[] } = { entries: [], stored: [] };
    const publishLate: Parameters<DialogueStage>[0] = (entries, stored) => {
      if (stopped || entries.length === 0) return;
      if (humanGm) {
        kept.entries.push(...entries);
        if (stored) kept.stored.push(stored);
        return;
      }
      // `stored` runs inside the same transaction (one connection), so a restart never sees lines stored but still to do.
      deliver(gameId, storeLines(gameId, at, entries, places, stored));
    };
    const task: Promise<void> = run(publishLate)
      .then(() => {
        if (stopped || kept.entries.length === 0) return;
        const resolution: PhaseResolution = { entries: kept.entries, apply: () => kept.stored.forEach((done) => done()) };
        hold(gameId, { at, state: ensurePhaseState(db, gameId, now()), actions: [], resolution, dialogue: true, places });
      })
      .catch((error) => log(`[room] game=${gameId} dialogue stage failed: ${error instanceof Error ? error.name : 'unknown error'}`))
      .finally(() => {
        dialogues.delete(task);
        if (dialogueOf.get(gameId) === running) dialogueOf.delete(gameId);
      });
    dialogues.add(task);
    const running = Promise.all([dialogueOf.get(gameId), task]).then(() => {});
    dialogueOf.set(gameId, running);
  }

  /**
   * Stores NPC lines under their own turn (a late line still belongs to it) and returns the rows to send. A place's lines go
   * to who read that place's feed (`places`), else to who is there now. `apply` runs in the same transaction.
   */
  function storeLines(gameId: string, at: TurnPoint, entries: readonly ResolutionEntry[], places: PlaceReaders, apply?: (tx: DbOrTx) => void) {
    return db.transaction((tx) => {
      if (closureOf(tx, gameId)) return []; // ISK-001: late lines of a closed game are dropped
      const t = now();
      const state = ensurePhaseState(tx, gameId, t);
      const rows = entries.map((entry) => {
        const recipients = (entry.kind === 'npc' && entry.locationId !== null ? places.get(entry.locationId) : undefined) ?? recipientsOf(tx, gameId, state, entry);
        const meta = entry.kind === 'npc' ? { meta: { npc: { id: entry.npcId, kind: entry.npcKind, ...(entry.memberId !== null ? { private: true as const } : {}) } } } : {};
        const locationId = entry.kind === 'narration' ? null : entry.locationId;
        return { row: insertEntry(tx, gameId, { kind: entry.kind, at, locationId, text: entry.text, ...meta }, [...recipients], t), recipients };
      });
      apply?.(tx);
      return rows;
    });
  }

  /** GEN-128: holds `turn` for the Human GM, or queues it behind what is held already. */
  function hold(gameId: string, turn: HeldTurn): void {
    if (closureOf(db, gameId)) return; // ISK-001: what the AI finishes after a close never reaches the GM console
    if (held.has(gameId)) queued.set(gameId, [...(queued.get(gameId) ?? []), turn]);
    else held.set(gameId, turn);
    broadcastRoom(gameId);
  }

  /** After an approval: the next queued hold, if any; true when there was one. */
  function release(gameId: string): boolean {
    const next = queued.get(gameId)?.shift();
    if (!next) return false;
    held.set(gameId, next);
    broadcastRoom(gameId);
    return true;
  }

  /**
   * GEN-145: the scene of each place with players for the period that just opened, in the background (the next turn's
   * resolve waits for it, so it comes before that turn's results). A failure only costs the scene; the announcement stays.
   * ISK-014: a day's first turn also gets the morning news, out before the scene. `parts`: only what a restart left missing.
   */
  function startScene(gameId: string, at: HeldTurn['at'], parts = { scene: true, news: at.phase === 'EOSORIA' && at.turn === 1 }): void {
    const scene = parts.scene && resolver.scene !== undefined;
    if (stopped || (!scene && !parts.news)) return;
    const sceneFailed = (error: unknown): readonly ResolutionEntry[] => {
      log(`[room] game=${gameId} scene failed: ${error instanceof Error ? error.name : 'unknown error'}`);
      return [];
    };
    const task: Promise<void> = (async () => {
      // The scene is written meanwhile; only its publish waits for the news.
      const written = scene
        ? (async () => resolver.scene!({ gameId, at, weather: await weatherFor(gameId, ensurePhaseState(db, gameId, now())), signal: shutdown.signal }))().catch(sceneFailed)
        : Promise.resolve([]);
      if (parts.news) await publishNews(gameId, at.day);
      const entries = await written;
      if (stopped || entries.length === 0) return;
      // GEN-186: with a Human GM the scene waits in the console like a turn (the announcement is already out),
      // GEN-128: after the NPC lines of the turn before.
      if (hasHumanGm(gameId)) {
        await dialogueOf.get(gameId);
        hold(gameId, { at, state: ensurePhaseState(db, gameId, now()), actions: [], resolution: { entries }, scene: true });
        return;
      }
      publishScene(gameId, at, { entries });
    })()
      .catch((error) => log(`[room] game=${gameId} scene failed: ${error instanceof Error ? error.name : 'unknown error'}`))
      .finally(() => scenes.delete(gameId));
    scenes.set(gameId, task);
  }

  /** ISK-014: the morning news of `day` once (the AI's, else the server's template) to everyone in the game, unless the day is over. */
  async function publishNews(gameId: string, day: number): Promise<void> {
    const written = (await resolver.news?.({ gameId, day }).catch(() => null)) ?? null;
    if (stopped) return;
    try {
      const out = db.transaction((tx) => {
        if (ensurePhaseState(tx, gameId, now()).day !== day) return null;
        return insertNews(tx, gameId, day, written && written.length > 0 ? written : templateNews(tx, assets, gameId, day), now());
      });
      if (out) deliver(gameId, [out]);
    } catch (error) {
      log(`[room] news publish failed (game ${gameId}): ${error instanceof Error ? error.name : 'unknown error'}`);
    }
  }

  /** Stores and sends a period's scene under its turn 1, unless the game has moved past that turn; false = the transaction failed. */
  function publishScene(gameId: string, at: TurnPoint, resolution: PhaseResolution): boolean {
    const publish = () => db.transaction((tx) => {
      const t = now();
      const state = ensurePhaseState(tx, gameId, t);
      if (state.day !== at.day || state.phase !== at.phase || state.turn !== at.turn || closureOf(tx, gameId)) return [];
      const out = (resolution.entries ?? []).map((entry) => {
        const recipients = recipientsOf(tx, gameId, state, entry);
        const locationId = entry.kind === 'narration' ? null : entry.locationId;
        return { row: insertEntry(tx, gameId, { kind: entry.kind, at, locationId, text: entry.text }, [...recipients], t), recipients };
      });
      resolution.apply?.(tx);
      return out;
    });
    try {
      deliver(gameId, publish());
      return true;
    } catch (error) {
      log(`[room] scene publish failed (game ${gameId}): ${error instanceof Error ? error.name : 'unknown error'}`);
      return false;
    }
  }

  /**
   * GEN-185: turn 1 of a period that opened (its announcement is stored) and is not finished, with no scene yet: a
   * restart cut the scene short. Before turn 1 is published its only feed entries are the scene's (one transaction).
   */
  function missingScene(gameId: string, state: PhaseState): TurnPoint | null {
    if (!playing(state) || state.turn !== 1) return null;
    const kinds = new Set(
      db
        .select({ kind: roomEntry.kind })
        .from(roomEntry)
        .where(and(eq(roomEntry.gameId, gameId), eq(roomEntry.day, state.day), eq(roomEntry.phase, state.phase), eq(roomEntry.turn, 1)))
        .all()
        .map((r) => r.kind),
    );
    return kinds.has('time') && !kinds.has('feed') ? { day: state.day, phase: state.phase, turn: 1 } : null;
  }

  /** ISK-014 (C10): a day's first turn, not finished, without its morning news: a restart cut it short. */
  function missingNews(gameId: string, state: PhaseState): TurnPoint | null {
    return playing(state) && state.phase === 'EOSORIA' && state.turn === 1 && !hasNews(db, gameId, state.day) ? { day: state.day, phase: state.phase, turn: 1 } : null;
  }

  /**
   * GEN-059: tells the stored ending of an ended game once (whole-town feed + one narration per player). An
   * AI failure leaves the game ended and the ending untold: the room offers retry, and a restart tries again.
   */
  function startFinale(gameId: string): void {
    if (finaling.has(gameId) || stopped) return;
    const ending = getEnding(db, gameId);
    if (!ending || ending.narrated) return;
    const run = (async () => {
      let told: FinaleResolution;
      try {
        told = resolver.finale ? await resolver.finale({ gameId, signal: shutdown.signal }) : { entries: templateFinaleEntries(db, assets, gameId) };
      } catch (error) {
        log(`[room] finale failed (game ${gameId}): ${error instanceof Error ? error.name : 'unknown error'}`);
        told = { stuck: { code: 'stuck', message: GM_STUCK_MESSAGE, ownerMessage: GM_STUCK_MESSAGE } };
      }
      if (stopped) return;
      if (told.stuck) {
        stuck.set(gameId, told.stuck);
        broadcastRoom(gameId);
        return;
      }
      stuck.delete(gameId);
      // Q-205 (Q-030): with a Human GM the ending waits for approval like a turn; without one it goes out at once.
      if (hasHumanGm(gameId)) {
        const state = ensurePhaseState(db, gameId, now());
        hold(gameId, { at: { day: state.day, phase: state.phase, turn: state.turn }, state, actions: [], resolution: { entries: told.entries }, finale: true });
        return;
      }
      publishFinale(gameId, told.entries);
    })().finally(() => finaling.delete(gameId));
    finaling.set(gameId, run);
  }

  /** Stores and sends the ending entries once; false when the transaction failed (the room then offers retry). */
  function publishFinale(gameId: string, entries: readonly NonNullable<PhaseResolution['entries']>[number][]): boolean {
    const publish = () => db.transaction((tx) => {
      if (getEnding(tx, gameId)?.narrated !== false) return null;
      const t = now();
      const state = ensurePhaseState(tx, gameId, t);
      const at = { day: state.day, phase: state.phase, turn: state.turn };
      const out = entries.map((entry) => {
        const recipients = recipientsOf(tx, gameId, state, entry);
        const locationId = entry.kind === 'feed' ? entry.locationId : null;
        return { row: insertEntry(tx, gameId, { kind: entry.kind, at, locationId, text: entry.text, meta: { finale: true } }, [...recipients], t), recipients };
      });
      markNarrated(tx, gameId, t);
      return out;
    });
    let rows: ReturnType<typeof publish>;
    try {
      rows = publish();
    } catch (error) {
      log(`[room] finale publish failed (game ${gameId}): ${error instanceof Error ? error.name : 'unknown error'}`);
      stuck.set(gameId, { code: 'stuck', message: GM_STUCK_MESSAGE, ownerMessage: GM_STUCK_MESSAGE });
      broadcastRoom(gameId);
      return false;
    }
    if (rows) deliver(gameId, rows);
    broadcastRoom(gameId);
    return true;
  }

  /** GEN-157: work after a published turn (the day summary), in the background; a failure is logged and never blocks the game. */
  function startAfter(gameId: string, run: ((signal: AbortSignal) => Promise<void>) | undefined): void {
    if (!run || stopped) return;
    const task: Promise<void> = run(shutdown.signal)
      .catch((error) => log(`[room] after-turn work failed (game ${gameId}): ${error instanceof Error ? error.name : 'unknown error'}`))
      .finally(() => afters.delete(task));
    afters.add(task);
  }

  /**
   * Hands the closed turn to the resolver once and publishes what comes back, or (GEN-058) holds it for the
   * Human GM; `first` runs before (the after-turn work of a turn the GM just approved).
   */
  function startResolving(gameId: string, first?: () => Promise<void>): void {
    if (resolving.has(gameId)) return;
    const run = (async () => {
      if (first) await first();
      for (;;) {
        if (stopped) return;
        const state = ensurePhaseState(db, gameId, now());
        if (state.status !== 'resolving') return;
        const locations = locationSnapshot(db, gameId);
        const actions: ClosedAction[] = state.order.flatMap((id) => {
          const a = state.submissions[id];
          return a
            ? [{ memberId: id, text: a.text, visibility: a.visibility, rest: a.rest === true, locationId: locations.get(id) ?? null, travelingTo: travellingTo(db, id) }]
            : [];
        });

        // The resolver always gets the period's weather: picked now if the period opened without one.
        const periodWeather = await weatherFor(gameId, state);
        // GEN-145: the period's scene goes out before the results of its first turn. GEN-190: without a Human GM the turn
        // is resolved while the scene is written (the resolver gets it) and only its publish waits for the scene.
        const scene = scenes.get(gameId);
        // GEN-128: with a Human GM the NPC lines of the turn before reach the console first.
        if (hasHumanGm(gameId)) {
          await scene;
          await dialogueOf.get(gameId);
        }
        // GEN-186: a scene (or NPC lines) held for the Human GM goes first; approving it starts this turn again.
        if (held.has(gameId)) {
          broadcastRoom(gameId);
          return;
        }

        const at = { day: state.day, phase: state.phase, turn: state.turn };
        let resolution: PhaseResolution;
        try {
          const moves = movedFrom.get(gameId);
          resolution = await resolver.resolve({
            gameId,
            at,
            actions,
            state,
            signal: shutdown.signal,
            weather: periodWeather,
            ...(scene ? { scene } : {}),
            ...(moves?.turn === turnKeyOf(at) ? { movedFrom: moves.from } : {}),
          });
          await scene;
        } catch (error) {
          // Stays `resolving`; after a restart the next player to enter starts it again, otherwise `retry` does.
          log(`[room] resolver failed (game ${gameId}): ${error instanceof Error ? error.name : 'unknown error'}`);
          if (!stopped) {
            stuck.set(gameId, { code: 'stuck', message: GM_STUCK_MESSAGE, ownerMessage: GM_STUCK_MESSAGE });
            broadcastRoom(gameId);
          }
          return;
        }
        if (stopped) return;
        if (resolution.stuck) {
          stuck.set(gameId, resolution.stuck);
          broadcastRoom(gameId);
          return;
        }

        const turn: HeldTurn = { at, state, actions, resolution };
        // Q-030: with a Human GM the turn waits for approval (`approve`); without one it is published at once (C6).
        if (hasHumanGm(gameId)) {
          hold(gameId, turn);
          return;
        }
        if (!publishTurn(gameId, turn)) return;
        startAfter(gameId, resolution.after);
        openPeriodWeather(gameId);
        // Loop: the next phase may close at once (nobody able to act).
      }
    })().finally(() => resolving.delete(gameId));
    resolving.set(gameId, run);
  }

  /** An ended game whose ending is untold (after a restart): tell it, unless it is stuck (waits for `retry`). */
  function wakeFinale(gameId: string): void {
    if (!stuck.has(gameId) && !held.has(gameId)) startFinale(gameId);
  }

  /** A closed turn nobody works on: resolve it, unless it is stuck (waits for `retry`) or held for the GM. */
  function wakeTurn(gameId: string): void {
    if (!stuck.has(gameId) && !held.has(gameId)) startResolving(gameId);
  }

  const rejectedBy: Record<PhaseErrorCode, RoomActionCode | null> = {
    not_collecting: 'resolving',
    game_ended: 'game_ended',
    // Not seated: `lockOf` tells a GM (not_a_player) from a late joiner who just spawned (arriving, ISK-015).
    unknown_player: null,
    cannot_act: null,
    secret_quota_used: 'secret_quota_used',
    train_used: 'train_used',
    train_cap: 'train_cap',
    invalid_action: 'invalid_action',
    not_resolving: 'invalid_action',
    invalid_result: 'invalid_action',
  };

  function reject(code: RoomActionCode, message?: string): SubmitReply {
    const text = message ?? (code in LOCK_MESSAGE ? LOCK_MESSAGE[code as RoomLockCode] : 'ส่ง action นี้ไม่ได้');
    return { type: 'action_rejected', code, message: text };
  }

  function rejectWhisper(code: RoomWhisperCode): WhisperReply {
    return { type: 'whisper_rejected', code, message: WHISPER_MESSAGE[code] };
  }

  return {
    join(socket, me, afterSeq) {
      if (stopped) return;
      const state = ensurePhaseState(db, me.gameId, now());
      let sockets = rooms.get(me.gameId);
      if (!sockets) rooms.set(me.gameId, (sockets = new Map()));
      sockets.set(socket, me);
      for (const row of entriesFor(db, me.gameId, me.id, afterSeq)) send(socket, { type: 'entry', entry: entryView(row, me) });
      broadcastRoom(me.gameId);
      const lastSeq = entriesFor(db, me.gameId, me.id, 0).at(-1)?.id ?? 0;
      send(socket, { type: 'ready', lastSeq: Math.max(lastSeq, afterSeq) });
      // ISK-001: a closed game is only shown; nothing is woken (no AI after the close).
      const closure = closureOf(db, me.gameId);
      if (closure) return send(socket, { type: 'game_closed', ...closure });
      // GEN-157: a summary a restart cut short is redone (before the turn below, so its prompt waits for it).
      if (!caughtUp.has(me.gameId)) {
        caughtUp.add(me.gameId);
        if (resolver.catchUp) startAfter(me.gameId, (signal) => resolver.catchUp!({ gameId: me.gameId, signal }));
        // GEN-128 C2: NPC lines a restart cut short are asked again, under their own turn, for who read that turn's feed (GEN-197).
        for (const left of resolver.dialogueLeft?.({ gameId: me.gameId, signal: shutdown.signal }) ?? []) startDialogue(me.gameId, left.at, left.dialogue, left.places);
      }
      // GEN-185: a scene a restart cut short is written (before the turn below, so its resolve waits for it); ISK-014: the news too.
      if (!sceneChecked.has(me.gameId)) {
        sceneChecked.add(me.gameId);
        const sceneAt = scenes.has(me.gameId) || !resolver.scene ? null : missingScene(me.gameId, state);
        const newsAt = scenes.has(me.gameId) ? null : missingNews(me.gameId, state);
        const at = sceneAt ?? newsAt;
        if (at) startScene(me.gameId, at, { scene: sceneAt !== null, news: newsAt !== null });
      }
      // After a restart a phase can be left `resolving` with nobody working on it. A stuck turn waits for `retry`.
      if (state.status === 'resolving') wakeTurn(me.gameId);
      else if (isEnded(state)) wakeFinale(me.gameId);
      else openPeriodWeather(me.gameId);
    },

    heldTurn(gameId) {
      return held.get(gameId);
    },

    approve(gameId, edit) {
      const turn = held.get(gameId);
      if (!turn || stopped) return false;
      held.delete(gameId);
      const resolution = edit(turn);
      if (turn.finale) {
        if (!publishFinale(gameId, resolution.entries ?? [])) return false;
        release(gameId);
        return true;
      }
      if (turn.dialogue) {
        try {
          deliver(gameId, storeLines(gameId, turn.at, resolution.entries ?? [], turn.places ?? new Map(), resolution.apply));
        } catch (error) {
          log(`[room] dialogue publish failed (game ${gameId}): ${error instanceof Error ? error.name : 'unknown error'}`);
          held.set(gameId, turn);
          return false;
        }
      }
      if (turn.scene && !publishScene(gameId, turn.at, resolution)) {
        // A failed publish puts the scene back in the console for another approve.
        held.set(gameId, turn);
        return false;
      }
      if (turn.scene || turn.dialogue) {
        broadcastRoom(gameId);
        if (!release(gameId)) startResolving(gameId);
        return true;
      }
      if (!publishTurn(gameId, { ...turn, resolution })) return false;
      release(gameId);
      // The after-turn work and the new period's weather (GEN-068), then the next turn if it closes at once.
      startAfter(gameId, resolution.after);
      startResolving(gameId, async () => openPeriodWeather(gameId));
      return true;
    },

    publish: deliver,

    closed(gameId, event) {
      // Nothing that waited for this game is published any more (the store refuses late entries too).
      held.delete(gameId);
      queued.delete(gameId);
      stuck.delete(gameId);
      for (const socket of rooms.get(gameId)?.keys() ?? []) send(socket, { type: 'game_closed', ...event });
      broadcastRoom(gameId);
    },

    notify(gameId, message) {
      for (const socket of rooms.get(gameId)?.keys() ?? []) send(socket, message);
    },

    kicked(gameId, memberId, turnClosed) {
      const sockets = rooms.get(gameId);
      for (const [socket, me] of [...(sockets ?? [])]) {
        if (me.id !== memberId) continue;
        sockets!.delete(socket);
        send(socket, { type: 'error', code: 'unauthorized', message: KICKED_MESSAGE });
        socket.close(KICKED_CLOSE);
      }
      if (sockets?.size === 0) rooms.delete(gameId);
      else if (sockets) broadcastRoom(gameId);
      if (turnClosed) wakeTurn(gameId);
    },

    wake(gameId) {
      const state = ensurePhaseState(db, gameId, now());
      if (state.status === 'resolving') wakeTurn(gameId);
      else if (isEnded(state)) wakeFinale(gameId);
    },

    retry(socket) {
      const me = memberOf(socket);
      if (!me || !stuck.has(me.gameId)) return;
      stuck.delete(me.gameId);
      broadcastRoom(me.gameId);
      if (isEnded(ensurePhaseState(db, me.gameId, now()))) startFinale(me.gameId);
      else startResolving(me.gameId);
    },

    leave(socket) {
      const me = memberOf(socket);
      if (!me) return;
      const sockets = rooms.get(me.gameId)!;
      sockets.delete(socket);
      if (sockets.size === 0) rooms.delete(me.gameId);
      else broadcastRoom(me.gameId);
    },

    submit(socket, input) {
      const me = memberOf(socket);
      if (!me) return reject('not_a_player');
      if (me.role === 'gm') return reject('not_a_player');
      const visibility = ActionVisibility.safeParse(input.visibility);
      if (!visibility.success) return reject('invalid_action', 'เลือก Public หรือ Secret');
      const problem = actionTextProblem(input.text);
      if (problem) return reject(problem.code, problem.message);
      const text = normalizeActionText(input.text);
      const rest = input.rest === true || isOwnRestText(text); // GEN-113: typed rest words = REST, not the AI's guess
      const train = input.train === true;
      if (travellingTo(db, me.id) !== null) return reject('traveling');

      const outcome = db.transaction((tx): SubmitReply | PhaseState => {
        const t = now();
        const state = ensurePhaseState(tx, me.gameId, t);
        const action = { text, visibility: visibility.data, rest, ...(train ? { train } : {}) };
        const step = phaseStep(state, { type: 'submit', playerId: me.id, action }, rng);
        if (!step.ok) {
          const mapped = rejectedBy[step.error.code];
          if (mapped === 'secret_quota_used') return reject(mapped, state.phase === NIGHT_PERIOD ? NIGHT_SECRET_QUOTA_MESSAGE : SECRET_QUOTA_MESSAGE);
          if (mapped === 'train_used') return reject(mapped, TRAIN_USED_MESSAGE);
          if (mapped === 'train_cap') return reject(mapped, TRAIN_CAP_MESSAGE);
          if (mapped) return reject(mapped);
          const lock = lockOf(me, state);
          return reject(lock ?? 'invalid_action');
        }
        // GEN-069: the inn's REST costs coins, TRAIN needs the guild.
        const refusal = locationActionRefusal(tx, assets, me.gameId, me.id, { rest, train });
        if (refusal) return reject(refusal.code, refusal.message);
        recordAction(tx, me.gameId, { day: state.day, phase: state.phase, turn: state.turn }, me.id, action, t);
        savePhaseState(tx, me.gameId, step.state, t);
        return step.state;
      });
      if ('type' in outcome) return outcome;
      broadcastRoom(me.gameId);
      // Online: closes once every player who must act has sent; Single: that is the one player (C7).
      if (outcome.status === 'resolving') startResolving(me.gameId);
      return { type: 'action_accepted' };
    },

    whisper(socket, input) {
      const me = memberOf(socket);
      if (!me || me.role === 'gm') return rejectWhisper('not_a_player');
      const text = normalizeActionText(input.text);
      if (text.length === 0) return rejectWhisper('empty');
      if ([...text].length > PLAYER_TEXT_MAX) return rejectWhisper('text_too_long');

      const published = db.transaction((tx) => {
        const t = now();
        const state = ensurePhaseState(tx, me.gameId, t);
        if (state.status === 'finale' || state.status === 'game_over') return 'game_ended' as const;
        // Q-136: HP 0 locks Whisper like an action. GEN-070: the dead speak only through the omen.
        const condition = state.players[me.id]?.condition;
        if (condition === 'unconscious') return 'unconscious' as const;
        if (condition === 'astral_spirit') return 'astral_spirit' as const;
        const target = presencesInGame(tx, me.gameId).find((p) => p.ref === input.to);
        const members = activeMembers(tx, me.gameId);
        if (!target || target.memberId === me.id || target.locationId === ASTRAL_PLANE || !members.some((m) => m.id === target.memberId)) return 'not_allowed' as const;
        if (!revealsPlayerName(playerBondBetween(tx, me.id, target.memberId))) return 'not_allowed' as const;

        const recipients = new Set([me.id, target.memberId, ...members.filter((m) => m.role === 'gm').map((m) => m.id)]);
        const entry = { kind: 'whisper' as const, at: { day: state.day, phase: state.phase, turn: state.turn }, locationId: null, text, fromMemberId: me.id, toMemberId: target.memberId };
        return { row: insertEntry(tx, me.gameId, entry, [...recipients], t), recipients };
      });
      if (typeof published === 'string') return rejectWhisper(published);
      deliver(me.gameId, [published]);
      return { type: 'whisper_accepted' };
    },

    omen(socket, input) {
      const me = memberOf(socket);
      const refuse = (code: RoomOmenCode): OmenReply => ({ type: 'omen_rejected', code, message: OMEN_MESSAGE[code] });
      if (!me || me.role === 'gm') return refuse('not_astral');
      const text = normalizeActionText(input.text);
      const published = db.transaction((tx) => {
        const t = now();
        const state = ensurePhaseState(tx, me.gameId, t);
        const checked = omenCheck(tx, me.gameId, state, me.id, { to: input.to, text });
        if (!checked.ok) return checked.code;
        // Q-193: the target (and the Human GM) only; the sender is stored, never shown to the target.
        const gms = activeMembers(tx, me.gameId).filter((m) => m.role === 'gm').map((m) => m.id);
        const recipients = new Set([checked.to, ...gms]);
        const entry = { kind: 'omen' as const, at: { day: state.day, phase: state.phase, turn: state.turn }, locationId: null, text, fromMemberId: me.id, toMemberId: checked.to };
        return { row: insertEntry(tx, me.gameId, entry, [...recipients], t), recipients };
      });
      if (typeof published === 'string') return refuse(published);
      deliver(me.gameId, [published]);
      broadcastRoom(me.gameId);
      return { type: 'omen_accepted' };
    },

    move(socket, input) {
      const me = memberOf(socket);
      if (!me || me.role === 'gm') return { type: 'move_rejected', code: 'cannot_act', message: LOCK_MESSAGE.not_a_player };
      const outcome = db.transaction((tx) => {
        const lock = lockOf(me, ensurePhaseState(tx, me.gameId, now()));
        if (lock) return { ok: false as const, code: 'cannot_act' as const, message: LOCK_MESSAGE[lock] };
        const turnState = ensurePhaseState(tx, me.gameId, now());
        const before = snapshotsOf(tx, assets, me.gameId, turnState, [me.id]).get(me.id);
        const was = presenceOf(tx, me.id)?.locationId;
        const moved = travel(tx, assets, me.gameId, me.id, { to: normalizeActionText(input.to) }, now());
        if (moved.ok && was !== undefined) {
          const turn = turnKeyOf(turnState);
          if (movedFrom.get(me.gameId)?.turn !== turn) movedFrom.set(me.gameId, { turn, from: new Map() });
          const from = movedFrom.get(me.gameId)!.from;
          if (!from.has(me.id)) from.set(me.id, was);
        }
        if (!moved.ok || !before) return { ...moved, changed: null };
        // GEN-114: what the trip cost, in the mover's own log right now (the turn's close adds the rest).
        const after = snapshotsOf(tx, assets, me.gameId, moved.state, [me.id]).get(me.id);
        const changes = after ? moveChangesOf(before, after, moved.kind) : [];
        if (changes.length === 0) return { ...moved, changed: null };
        const recipients = new Set([me.id, ...activeMembers(tx, me.gameId).filter((m) => m.role === 'gm').map((m) => m.id)]);
        const at = { day: turnState.day, phase: turnState.phase, turn: turnState.turn };
        const row = insertEntry(tx, me.gameId, { kind: 'changes', at, locationId: null, text: nameOf(tx, me.id), meta: { changes } }, [...recipients], now());
        return { ...moved, changed: { row, recipients } };
      });
      if (!outcome.ok) {
        const code: RoomMoveCode = outcome.code === 'infiltrate_invalid' ? 'cannot_act' : outcome.code;
        return { type: 'move_rejected', code, message: outcome.message };
      }
      if (outcome.changed) deliver(me.gameId, [outcome.changed]);
      broadcastRoom(me.gameId);
      if (outcome.state.status === 'resolving') startResolving(me.gameId);
      return { type: 'move_accepted', kind: outcome.kind, place: placeView(me.gameId, outcome.place.id) ?? outcome.place, arrives: outcome.arrives };
    },

    async stop() {
      stopped = true;
      rooms.clear();
      shutdown.abort();
      while (resolving.size > 0 || picking.size > 0 || finaling.size > 0 || dialogues.size > 0 || afters.size > 0)
        await Promise.allSettled([...resolving.values(), ...picking, ...finaling.values(), ...dialogues, ...afters, ...scenes.values()]);
    },
  };
}
