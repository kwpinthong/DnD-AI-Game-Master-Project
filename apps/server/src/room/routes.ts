import { ROOM_HELLO_TIMEOUT_MS, ROOM_PATH, RoomClientMessage, type RoomErrorCode, type RoomServerMessage } from '@isekai/protocol';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { memberRowForToken, type Clock } from '../auth/join.ts';
import type { Db } from '../db/client.ts';
import { character, game } from '../db/schema.ts';
import { isPreparing } from '../game/late-join.ts';
import type { MemberRow } from '../game/service.ts';
import type { GameAssets } from '../assets/load.ts';
import type { WeatherService } from '../weather/service.ts';
import type { PhaseResolver } from './resolver.ts';
import type { Lobby } from './lobby.ts';
import { createRoomService, type RoomService } from './service.ts';
import { closureOf } from '../admin/games.ts';

export interface RoomOptions {
  resolver: PhaseResolver;
  /** The game data (GEN-062): places and travel rules (GEN-066). */
  assets: GameAssets;
  /** WEB_ORIGIN: a browser socket from any other origin (not same-origin, not listed) is refused before the upgrade. */
  webOrigins: readonly string[];
  log?: (line: string) => void;
  /** Picks each period's weather when it opens (GEN-068); without it the room shows no weather. */
  weather?: WeatherService;
  /** Q-185: after the turn that ends a game is published (the end-of-game backup). */
  onGameEnded?: (gameId: string, status: 'finale' | 'game_over') => void;
  /** Q-221: the game's AI budget notice for its owner / Human GM, shown as a lasting gmStatus. */
  budgetNotice?: (gameId: string) => string | null;
  /** ISK-017: the lobby sockets (`hello` with `lobby: true` before the start). */
  lobby: Lobby;
}

function sameHost(origin: string, host: string | undefined): boolean {
  try {
    return host !== undefined && new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** Close codes (4000-4999 are the application's own). */
const CLOSE: Record<RoomErrorCode, number> = { bad_message: 4000, unauthorized: 4001, no_character: 4003, game_not_started: 4009, game_closed: 4010 };

const ERROR_MESSAGE: Record<RoomErrorCode, string> = {
  bad_message: 'ข้อความไม่ถูกต้อง เชื่อมต่อใหม่อีกครั้ง',
  unauthorized: 'ยังไม่ได้เข้าเกม หรือ session หมดอายุ',
  no_character: 'ต้องสร้างตัวละครก่อนเข้าห้องเล่น',
  game_not_started: 'เกมยังไม่เริ่ม รอทุกคนกดพร้อมในห้องรอ',
  game_closed: 'เกมนี้ถูกผู้ดูแลปิดแล้ว ส่งคำสั่งไม่ได้',
};

/** Why `me` cannot enter the room yet; null = they can. The Human GM enters without a character. */
function entryRefusal(db: Db, me: MemberRow): RoomErrorCode | null {
  const row = db.select({ startedAt: game.startedAt }).from(game).where(eq(game.id, me.gameId)).get();
  if (!row || row.startedAt === null) return 'game_not_started';
  if (me.role === 'gm') return null;
  const own = db.select({ memberId: character.memberId }).from(character).where(eq(character.memberId, me.id)).get();
  // ISK-015: a late joiner enters once spawned (making the character includes the loot and the spawn).
  return own && !isPreparing(db, me.id) ? null : 'no_character';
}

/**
 * GET /api/game/room (WebSocket, GEN-056). The first message must be `hello` with the bearer token (never in
 * the URL: URLs are logged); then the socket gets the missed entries, the room and `ready`, and may send
 * `action`s. The token, action text and names are never logged.
 */
export function registerRoomRoutes(app: FastifyInstance, db: Db, now: Clock, options: RoomOptions): RoomService {
  const room = createRoomService(db, now, options.resolver, options.assets, options.log ?? ((line) => console.log(line)), options.weather, options.onGameEnded, options.budgetNotice);
  // Before the WebSocket plugin closes the sockets, so their close events find no room to update.
  app.addHook('preClose', async () => room.stop());

  app.get(
    ROOM_PATH,
    {
      websocket: true,
      preValidation: async (request, reply) => {
        // Browsers always send Origin; other clients still need a valid token in `hello`.
        const origin = request.headers.origin;
        // Same-origin = same host:port (scheme ignored: behind Railway's proxy Origin is https, the server sees http).
        if (origin !== undefined && !options.webOrigins.includes(origin) && !sameHost(origin, request.headers.host)) {
          return reply.code(403).send();
        }
      },
    },
    (socket) => {
      let me: MemberRow | undefined;
      let inLobby = false;
      const reply = (message: RoomServerMessage) => socket.send(JSON.stringify(message));
      const refuse = (code: RoomErrorCode) => {
        reply({ type: 'error', code, message: ERROR_MESSAGE[code] });
        socket.close(CLOSE[code]);
      };
      const helloTimer = setTimeout(() => refuse('unauthorized'), ROOM_HELLO_TIMEOUT_MS);

      socket.on('message', (data) => {
        let parsed: ReturnType<typeof RoomClientMessage.safeParse>;
        try {
          parsed = RoomClientMessage.safeParse(JSON.parse(String(data)));
        } catch {
          return refuse('bad_message');
        }
        if (!parsed.success) return refuse('bad_message');
        const message = parsed.data;

        if (message.type === 'hello') {
          if (me || inLobby) return refuse('bad_message');
          clearTimeout(helloTimer);
          const found = memberRowForToken(db, message.token, now);
          if (!found) return refuse('unauthorized');
          // ISK-001: a game closed in the lobby / setup has no room: say so, then end the socket.
          const closure = closureOf(db, found.gameId);
          if (closure && !closure.hasSummary) {
            reply({ type: 'game_closed', ...closure });
            return socket.close(CLOSE.game_closed);
          }
          const refusal = entryRefusal(db, found);
          // ISK-017: the lobby's socket stays open before the start, for its ready events only.
          if (refusal === 'game_not_started' && message.lobby) {
            inLobby = true;
            return options.lobby.join(found.gameId, socket);
          }
          if (refusal) return refuse(refusal);
          me = found;
          room.join(socket, me, message.afterSeq);
          return;
        }

        if (inLobby) return refuse('bad_message');
        if (!me) return refuse('unauthorized');
        // ISK-001: every command of a closed game is refused and changes nothing; the socket stays to show the end.
        if (closureOf(db, me.gameId)) return reply({ type: 'error', code: 'game_closed', message: ERROR_MESSAGE.game_closed });
        if (message.type === 'retry') return room.retry(socket);
        if (message.type === 'whisper') return reply(room.whisper(socket, message));
        if (message.type === 'move') return reply(room.move(socket, message));
        if (message.type === 'omen') return reply(room.omen(socket, message));
        reply(room.submit(socket, message));
      });

      socket.on('close', () => {
        clearTimeout(helloTimer);
        if (me) room.leave(socket);
        if (inLobby) options.lobby.leave(socket);
      });
    },
  );
  return room;
}
