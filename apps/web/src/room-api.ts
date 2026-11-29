import { ROOM_PATH, RoomServerMessage, type ActionVisibility, type PlaceActionId, type PlaceView, type RoomEntry, type RoomErrorCode, type RoomState } from '@isekai/protocol';

/** ws(s)://<server>/api/game/room. An empty base URL means this page's own origin (the Vite proxy). */
export function roomSocketUrl(baseUrl: string, pageUrl: string = window.location.href): string {
  const url = new URL(baseUrl || pageUrl);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.pathname = (baseUrl ? url.pathname.replace(/\/+$/, '') : '') + ROOM_PATH;
  url.search = '';
  url.hash = '';
  return url.toString();
}

export type RoomConnectionStatus = 'connecting' | 'online' | 'reconnecting' | 'closed';

export interface RoomListener {
  status(status: RoomConnectionStatus): void;
  room(state: RoomState): void;
  /** Each entry once: an entry the tab already has (same or lower seq) is never passed on again. */
  entry(entry: RoomEntry): void;
  /** The server answered the last action. */
  actionReply(reply: { ok: true } | { ok: false; message: string }): void;
  /** The server answered the last Whisper (GEN-067). */
  whisperReply(reply: { ok: true } | { ok: false; message: string }): void;
  /** The server refused the socket for good (no reconnect). */
  fatal(code: RoomErrorCode, message: string): void;
  /** The server answered the last move (GEN-066): where you are / are going, or why not. */
  moveReply?(reply: { ok: true; place: PlaceView; arrives: 'now' | 'next_turn' } | { ok: false; message: string }): void;
  /** The server answered the last omen of an Astral Spirit (GEN-070). */
  omenReply?(reply: { ok: true } | { ok: false; message: string }): void;
  /** ISK-001: the server owner closed the game. */
  gameClosed?(closed: { reason: string | null; hasSummary: boolean }): void;
  /** ISK-023: after the end, a player pressed / took back "เล่นรอบใหม่". */
  rematchReady?(memberId: string, ready: boolean): void;
  /** ISK-023: everyone was ready, the next round exists. */
  rematchStarted?(gameId: string): void;
}

export interface RoomConnection {
  /** `train`: TRAIN at the guild (GEN-069), never with `rest`. `placeAction`: the chip of the place used (GEN-069). */
  sendAction(text: string, visibility: ActionVisibility, rest?: boolean, train?: boolean, placeAction?: PlaceActionId): boolean;
  /** `to`: a destination id of the travel sheet (GEN-066). */
  sendMove(to: string): boolean;
  /** An Astral Spirit's omen to one player (`to`: a ref of `you.astral.omen.targets`, Q-193). */
  sendOmen(to: string, text: string): boolean;
  /** `to`: the ally's ref from `you.allies`. */
  sendWhisper(to: string, text: string): boolean;
  /** Asks the AI GM to try a stuck turn again (GEN-057). */
  sendRetry(): boolean;
  close(): void;
}

/** Waits before reconnecting: 1 s, 2 s, 4 s, then every 8 s. */
const backoff = (attempt: number) => Math.min(8_000, 1_000 * 2 ** attempt);

export interface LobbyListener {
  ready(memberId: string, ready: boolean): void;
  /** Everyone is ready but the AI GM is not, so the game did not start (`reason`: Thai). */
  startBlocked(reason: string): void;
}

/**
 * ISK-017 / ISK-019: the lobby's socket (`hello` with `lobby: true`). It only hears the ready marks and the blocked
 * start; the start itself still shows on GET /api/game. Reconnects by itself after a drop.
 */
export function connectLobby(baseUrl: string, token: string, listener: LobbyListener): { close(): void } {
  let socket: WebSocket | undefined;
  let attempt = 0;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function open() {
    const ws = new WebSocket(roomSocketUrl(baseUrl));
    socket = ws;
    ws.onopen = () => {
      attempt = 0;
      ws.send(JSON.stringify({ type: 'hello', token, afterSeq: 0, lobby: true }));
    };
    ws.onmessage = (event) => {
      const parsed = RoomServerMessage.safeParse(safeJson(String(event.data)));
      if (!parsed.success) return;
      const message = parsed.data;
      if (message.type === 'lobby_ready') listener.ready(message.memberId, message.ready);
      else if (message.type === 'lobby_start_blocked') listener.startBlocked(message.reason);
      // A refusal (bad session, closed game) is for GET /api/game to tell; this socket just stops.
      else if (message.type === 'error' || message.type === 'game_closed') stopped = true;
    };
    ws.onclose = () => {
      if (socket !== ws || stopped) return;
      timer = setTimeout(open, backoff(attempt++));
    };
  }

  open();
  return {
    close() {
      stopped = true;
      clearTimeout(timer);
      socket?.close();
    },
  };
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/**
 * One play-room socket that reconnects by itself after a drop. The token goes in the first message, not
 * the URL. On every (re)connect it asks for the entries after the last one it has (C6).
 */
export function connectRoom(baseUrl: string, token: string, listener: RoomListener): RoomConnection {
  let socket: WebSocket | undefined;
  let lastSeq = 0;
  let attempt = 0;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function open() {
    listener.status(attempt === 0 ? 'connecting' : 'reconnecting');
    const ws = new WebSocket(roomSocketUrl(baseUrl));
    socket = ws;
    ws.onopen = () => ws.send(JSON.stringify({ type: 'hello', token, afterSeq: lastSeq }));
    ws.onmessage = (event) => {
      let message: RoomServerMessage;
      try {
        message = RoomServerMessage.parse(JSON.parse(String(event.data)));
      } catch {
        return;
      }
      switch (message.type) {
        case 'room':
          return listener.room(message);
        case 'entry':
          if (message.entry.seq <= lastSeq) return;
          lastSeq = message.entry.seq;
          return listener.entry(message.entry);
        case 'ready':
          attempt = 0;
          return listener.status('online');
        case 'action_accepted':
          return listener.actionReply({ ok: true });
        case 'action_rejected':
          return listener.actionReply({ ok: false, message: message.message });
        case 'whisper_accepted':
          return listener.whisperReply({ ok: true });
        case 'whisper_rejected':
          return listener.whisperReply({ ok: false, message: message.message });
        case 'move_accepted':
          return listener.moveReply?.({ ok: true, place: message.place, arrives: message.arrives });
        case 'move_rejected':
          return listener.moveReply?.({ ok: false, message: message.message });
        case 'omen_accepted':
          return listener.omenReply?.({ ok: true });
        case 'omen_rejected':
          return listener.omenReply?.({ ok: false, message: message.message });
        case 'game_closed':
          // ISK-001: nothing changes in the game any more; the server may end the socket (4010), so no reconnect.
          stopped = true;
          return listener.gameClosed?.({ reason: message.reason, hasSummary: message.hasSummary });
        case 'rematch_ready':
          return listener.rematchReady?.(message.memberId, message.ready);
        case 'rematch_started':
          return listener.rematchStarted?.(message.gameId);
        case 'error':
          stopped = true;
          listener.status('closed');
          return listener.fatal(message.code, message.message);
      }
    };
    ws.onclose = () => {
      if (socket !== ws || stopped) return;
      attempt++;
      listener.status('reconnecting');
      timer = setTimeout(open, backoff(attempt - 1));
    };
  }

  function send(message: Record<string, unknown>): boolean {
    if (!socket || socket.readyState !== WebSocket.OPEN) return false;
    socket.send(JSON.stringify(message));
    return true;
  }

  open();
  return {
    sendAction: (text, visibility, rest = false, train = false, placeAction) =>
      send({ type: 'action', text, visibility, rest, ...(train ? { train } : {}), ...(placeAction ? { placeAction } : {}) }),
    sendMove: (to) => send({ type: 'move', to }),
    sendOmen: (to, text) => send({ type: 'omen', to, text }),
    sendWhisper: (to, text) => send({ type: 'whisper', to, text }),
    sendRetry: () => send({ type: 'retry' }),
    close() {
      stopped = true;
      clearTimeout(timer);
      socket?.close();
    },
  };
}
