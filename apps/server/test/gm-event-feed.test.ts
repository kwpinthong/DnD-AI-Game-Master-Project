import { GmConsoleResponse, defaultScenario } from '@isekai/protocol';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { entriesFor } from '../src/room/store.ts';
import type { RunningServer } from '../src/server.ts';
import { getGameScenario, updateGameScenario } from '../src/scenario/store.ts';
import { getTimeline } from '../src/timeline/store.ts';
import { moveCharacter } from '../src/visibility/store.ts';
import { approveHeldTurn } from './gm-console-client.ts';
import { makeTempDir } from './helpers.ts';
import { isReady, openRoom, type RoomClient } from './room-client.ts';
import { CLOCK, startedTable, startTestServer, type Table } from './visibility-fixture.ts';

const REASON = 'ให้เรื่องเดินต่อ';
const STORM = 'พายุเข้า';

describe('ISK-165 GM-inserted event feed line (Q-771)', { timeout: 60_000 }, () => {
  let cleanup = () => {};
  let server: RunningServer | undefined;
  const sockets: RoomClient[] = [];

  beforeEach(async () => {
    const made = makeTempDir();
    cleanup = made.cleanup;
    server = await startTestServer(made.dir);
  });

  afterEach(async () => {
    await Promise.all(sockets.splice(0).map((s) => s.close()));
    await server?.close();
    server = undefined;
    cleanup();
  });

  async function enter(seat: { token: string }, afterSeq = 0): Promise<RoomClient> {
    const client = await openRoom(server!, { token: seat.token, afterSeq });
    sockets.push(client);
    await client.waitFor(isReady);
    return client;
  }

  const gameIdOf = (t: Table) => (server!.db.prepare('select game_id from member where id = ?').get(t.a.memberId) as { game_id: string }).game_id;
  const linesOf = (t: Table, memberId: string, text: string) =>
    entriesFor(server!.orm, gameIdOf(t), memberId, 0).filter((e) => e.kind === 'feed' && e.text.includes(text));
  const everyone = (t: Table) => [t.a.memberId, t.b.memberId, t.c.memberId, t.gm!.memberId];
  const addEvent = (t: Table, body: Record<string, unknown>) => t.call('POST', '/api/game/gm/events', { token: t.gm!.token, body: { reason: REASON, ...body } });

  /** Plays `n` turns (everyone acts, the GM approves); capped so a stuck turn fails instead of hanging. */
  async function playTurns(t: Table, n: number) {
    const clients = [await enter(t.a), await enter(t.b), await enter(t.c)];
    for (let i = 0; i < Math.min(n, 4); i++) {
      const at = GmConsoleResponse.parse((await t.call('GET', '/api/game/gm/console', { token: t.gm!.token })).body).at;
      const start = `${at.day}${at.phase}${at.turn}`;
      for (const c of clients) {
        const from = c.messages.length;
        c.action('ทำอะไรสักอย่าง', 'public');
        expect(await c.waitFor((m) => m.type === 'action_accepted' || m.type === 'action_rejected', from)).toEqual({ type: 'action_accepted' });
      }
      // Approve what is held (the turn, then its NPC lines) until the game has moved to the next turn.
      for (let k = 0; k < 8; k++) {
        const v = GmConsoleResponse.parse((await t.call('GET', '/api/game/gm/console', { token: t.gm!.token })).body);
        if (v.pending) await approveHeldTurn(t.call, t.gm!.token);
        else if (`${v.at.day}${v.at.phase}${v.at.turn}` !== start) break;
        else await new Promise((r) => setTimeout(r, 100));
      }
    }
  }

  it('ISK165_C1_line_for_everyone_live', async () => {
    const t = await startedTable(server!, true);
    const a = await enter(t.a);
    const res = await addEvent(t, { day: 1, phase: 'EOSORIA', title: STORM, locationId: null });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    for (const id of everyone(t)) {
      const lines = linesOf(t, id, STORM);
      expect(lines).toHaveLength(1);
      expect(lines[0]).toMatchObject({ kind: 'feed', day: 1, phase: 'EOSORIA', turn: 1 });
    }
    const live = await a.waitFor((m) => m.type === 'entry' && m.entry.text.includes(STORM));
    expect(live).toMatchObject({ type: 'entry', entry: { kind: 'feed' } });
  });

  it('ISK165_C2_later_period_line_at_start', async () => {
    const t = await startedTable(server!, true);
    expect((await addEvent(t, { day: 1, phase: 'SOLARION', title: STORM, locationId: null })).status).toBe(200);
    const count = () => everyone(t).map((id) => linesOf(t, id, STORM).length);
    expect(count()).toEqual([0, 0, 0, 0]);
    await playTurns(t, 1);
    expect(count()).toEqual([0, 0, 0, 0]);
    await playTurns(t, 1);
    expect(count()).toEqual([1, 1, 1, 1]);
    expect(linesOf(t, t.a.memberId, STORM)[0]).toMatchObject({ day: 1, phase: 'SOLARION', turn: 1 });
    await playTurns(t, 1);
    expect(count()).toEqual([1, 1, 1, 1]);
  });

  it('ISK165_C3_only_who_is_at_the_place', async () => {
    const t = await startedTable(server!, true);
    moveCharacter(server!.orm, t.a.memberId, 'market', CLOCK);
    moveCharacter(server!.orm, t.b.memberId, 'inn', CLOCK);
    expect((await addEvent(t, { day: 1, phase: 'EOSORIA', title: STORM, locationId: 'market' })).status).toBe(200);
    expect([t.a, t.b, t.c].map((s) => linesOf(t, s.memberId, STORM).length)).toEqual([1, 0, 0]);
    expect(linesOf(t, t.gm!.memberId, STORM)).toHaveLength(1);

    const fire = 'ไฟป่า';
    expect((await addEvent(t, { day: 1, phase: 'SOLARION', title: fire, locationId: 'market' })).status).toBe(200);
    await playTurns(t, 2);
    expect([t.a, t.b, t.c].map((s) => linesOf(t, s.memberId, fire).length)).toEqual([1, 0, 0]);
    expect(linesOf(t, t.gm!.memberId, fire)).toHaveLength(1);
  });

  it('ISK165_C4_scenario_event_gets_no_line', async () => {
    const t = await startedTable(server!, true);
    const gameId = gameIdOf(t);
    const scenario = getGameScenario(server!.orm, gameId)!;
    const base = defaultScenario().timeline[0]!;
    const event = { ...base, id: 's1-test', day: 1, phase: 'SOLARION' as const, endPhase: null, startTurn: 1, endTurn: 2, title: 'ตลาดนัดพิเศษ', locationIds: null, strategyIds: [] };
    expect(updateGameScenario(server!.orm, gameId, { ...scenario, timeline: [...scenario.timeline, event] }, CLOCK).ok).toBe(true);
    await playTurns(t, 2);
    expect(getTimeline(server!.orm, gameId)!.events.find((e) => e.id === 's1-test')?.status).toBe('active');
    for (const id of everyone(t)) expect(linesOf(t, id, 'ตลาดนัดพิเศษ')).toHaveLength(0);
  });

  it('ISK165_C9_two_events_one_line_each_past_refused', async () => {
    const t = await startedTable(server!, true);
    expect((await addEvent(t, { day: 1, phase: 'EOSORIA', title: STORM, locationId: null })).status).toBe(200);
    expect((await addEvent(t, { day: 1, phase: 'EOSORIA', title: 'ไฟดับ', locationId: null })).status).toBe(200);
    const feedCount = () => entriesFor(server!.orm, gameIdOf(t), t.a.memberId, 0).filter((e) => e.kind === 'feed').length;
    expect(linesOf(t, t.a.memberId, STORM)).toHaveLength(1);
    expect(linesOf(t, t.a.memberId, 'ไฟดับ')).toHaveLength(1);
    const before = feedCount();
    await playTurns(t, 2);
    expect(linesOf(t, t.a.memberId, STORM)).toHaveLength(1);
    // Now at day 1 SOLARION: day 1 EOSORIA is the past.
    expect((await addEvent(t, { day: 1, phase: 'EOSORIA', title: 'ย้อนเวลา', locationId: null })).status).toBe(400);
    expect(linesOf(t, t.a.memberId, 'ย้อนเวลา')).toHaveLength(0);
    expect(before).toBeGreaterThanOrEqual(2);
  });

  it('ISK165_C10_replay_once', async () => {
    const t = await startedTable(server!, true);
    expect((await addEvent(t, { day: 1, phase: 'EOSORIA', title: STORM, locationId: null })).status).toBe(200);
    const again = await enter(t.a, 0);
    expect(again.entries().filter((e) => e.text.includes(STORM))).toHaveLength(1);
  });
});
