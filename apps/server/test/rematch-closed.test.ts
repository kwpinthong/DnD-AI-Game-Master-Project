import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { hashPin } from '../src/auth/pin.ts';
import { loadAiConfig } from '../src/ai/config.ts';
import { ensurePhaseState, savePhaseState } from '../src/room/store.ts';
import { startServer, type RunningServer } from '../src/server.ts';
import { makeTempDir } from './helpers.ts';
import { isReady, openRoom, type RoomClient } from './room-client.ts';
import { caller, CLOCK, CREATE_CODE, startedTable, type Call, type Table } from './visibility-fixture.ts';

/**
 * ISK-104: a played game that the admin closed early still has an end page; its room sockets stay open
 * and hear rematch_ready / rematch_started live (a game closed in lobby / setup keeps closing 4010: ISK-001 C7).
 */
const ADMIN_CODE = 'ทดสอบ-ปิดเกม-isk104';
const GAME_NAME = 'ห้องปิดก่อนกำหนด';
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('ISK-104 rematch on an early-closed game', { timeout: 120_000 }, () => {
  let dir = '';
  let cleanup = () => {};
  let server: RunningServer | undefined;
  let call: Call;
  const sockets: RoomClient[] = [];
  const closedAt = new Map<RoomClient, number>();

  beforeEach(async () => {
    closedAt.clear();
    ({ dir, cleanup } = makeTempDir());
    server = await startServer(
      { host: '127.0.0.1', port: 0, dbPath: `${dir}/isekai.sqlite`, createCodeHash: await hashPin(CREATE_CODE), adminCodeHash: await hashPin(ADMIN_CODE) },
      { now: () => CLOCK, ai: loadAiConfig({ AI_PROVIDER: 'mock' }), aiLog: () => {}, rng: null },
    );
    call = caller(server);
  });
  afterEach(async () => {
    await Promise.all(sockets.splice(0).map((s) => s.close()));
    await server?.close();
    server = undefined;
    cleanup();
  });

  const gameOf = (memberId: string) => (server!.db.prepare('select game_id as id from member where id = ?').get(memberId) as { id: string }).id;
  const entryCount = (gameId: string) => (server!.db.prepare('select count(*) as n from room_entry where game_id = ?').get(gameId) as { n: number }).n;
  const rematch = (seat: { token: string }) => call('POST', '/api/game/rematch-ready', { token: seat.token, body: { ready: true } });

  /** A played game (collecting, day 4) that the admin closed early. */
  async function closedTable(): Promise<Table & { gameId: string }> {
    const t = await startedTable(server!, false, { gameName: GAME_NAME });
    const gameId = gameOf(t.a.memberId);
    savePhaseState(server!.orm, gameId, { ...ensurePhaseState(server!.orm, gameId, CLOCK), day: 4, phase: 'EOSORIA', turn: 1, status: 'collecting', submissions: {} }, CLOCK);
    const session = await call('POST', '/api/admin/session', { body: { code: ADMIN_CODE } });
    const token = (session.body as { token: string }).token;
    const closed = await call('POST', `/api/admin/games/${gameId}/close`, { token, body: { confirmName: GAME_NAME } });
    expect(closed.status, JSON.stringify(closed.body)).toBe(200);
    return { ...t, gameId };
  }

  async function enter(seat: { token: string }): Promise<RoomClient> {
    const c = await openRoom(server!, { token: seat.token });
    sockets.push(c);
    void c.closed.then(() => closedAt.set(c, Date.now()));
    await c.waitFor((m) => m.type === 'game_closed');
    return c;
  }

  it('ISK104_C1_rematch_ready_live_on_closed_game', async () => {
    const t = await closedTable();
    const a = await enter(t.a);
    const b = await enter(t.b);
    expect((await rematch(t.a)).status).toBe(200);
    expect(await b.waitFor((m) => m.type === 'rematch_ready' && m.memberId === t.a.memberId)).toEqual({ type: 'rematch_ready', memberId: t.a.memberId, ready: true });
    await pause(200);
    expect(closedAt.has(a)).toBe(false);
    expect(closedAt.has(b)).toBe(false);
  });

  it('ISK104_C2_all_ready_starts_round_2_live', async () => {
    const t = await closedTable();
    const watchers = [await enter(t.a), await enter(t.b)];
    for (const seat of [t.a, t.b, t.c]) expect((await rematch(seat)).status).toBe(200);
    const next = server!.db.prepare('select id, round_no from game where previous_game_id = ?').all(t.gameId) as { id: string; round_no: number }[];
    expect(next).toHaveLength(1);
    expect(next[0]!.round_no).toBe(2);
    for (const w of watchers) expect(await w.waitFor((m) => m.type === 'rematch_started')).toEqual({ type: 'rematch_started', gameId: next[0]!.id });
    for (const w of watchers) expect(closedAt.has(w)).toBe(false);
  });

  it('ISK104_C3_late_socket_gets_closed_then_stays_open_and_hears_rematch', async () => {
    const t = await closedTable();
    const c = await openRoom(server!, { token: t.a.token });
    sockets.push(c);
    void c.closed.then(() => closedAt.set(c, Date.now()));
    expect(await c.waitFor((m) => m.type === 'game_closed')).toEqual({ type: 'game_closed', reason: null, hasSummary: true });
    expect((await rematch(t.b)).status).toBe(200);
    expect(await c.waitFor((m) => m.type === 'rematch_ready' && m.memberId === t.b.memberId)).toMatchObject({ ready: true });
    expect(closedAt.has(c)).toBe(false);
  });

  it('ISK104_C4_commands_on_closed_socket_are_game_closed_errors_and_write_nothing', async () => {
    const t = await closedTable();
    const c = await enter(t.a);
    const before = entryCount(t.gameId);
    for (const command of [{ type: 'action', text: 'สำรวจตลาด', visibility: 'public' }, { type: 'move', to: 'ตลาด' }, { type: 'whisper', to: 'p-1', text: 'ลับนะ' }]) {
      const from = c.messages.length;
      c.send(command);
      expect(await c.waitFor((m) => m.type === 'error', from)).toMatchObject({ type: 'error', code: 'game_closed' });
    }
    expect(entryCount(t.gameId)).toBe(before);
    expect(closedAt.has(c)).toBe(false);
  });
});
