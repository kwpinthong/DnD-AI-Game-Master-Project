import type { RoomServerMessage } from '@isekai/protocol';
import { SeededRng, phaseStep, turnNumber, type PhaseState, type TurnPoint } from '@isekai/rules';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { PhaseResolver } from '../src/room/resolver.ts';
import { ensurePhaseState, savePhaseState } from '../src/room/store.ts';
import type { RunningServer } from '../src/server.ts';
import { makeTempDir } from './helpers.ts';
import { isReady, openRoom, type RoomClient } from './room-client.ts';
import { CLOCK, startedTable, startTestServer } from './visibility-fixture.ts';

/** ISK-119 C8 over the real room socket: the day changes and the payload carries the ง่วงซึม row. */

const resolver: PhaseResolver = { async resolve() { return {}; } };

function advance(state: PhaseState, to: TurnPoint): PhaseState {
  let s = state;
  for (let guard = 0; guard < 200 && turnNumber(s) < turnNumber(to); guard++) {
    for (const id of s.order) {
      const r = phaseStep(s, { type: 'submit', playerId: id, action: { text: 'เดินเล่น', visibility: 'public', rest: s.phase === 'NOCTHERION' } }, new SeededRng(1));
      if (!r.ok) throw new Error(r.error.code);
      s = r.state;
    }
    const r = phaseStep(s, { type: 'resolved', results: {} }, new SeededRng(1));
    if (!r.ok) throw new Error(r.error.code);
    s = r.state;
  }
  return s;
}

describe('ISK-119 room payload', { timeout: 60_000 }, () => {
  let cleanup = () => {};
  let server: RunningServer | undefined;
  const sockets: RoomClient[] = [];

  beforeEach(() => {
    let dir = '';
    ({ dir, cleanup } = makeTempDir());
    return startTestServer(dir, { phaseResolver: resolver }).then((s) => {
      server = s;
    });
  });
  afterEach(async () => {
    await Promise.all(sockets.splice(0).map((s) => s.close()));
    await server?.close();
    server = undefined;
    cleanup();
  });

  it('ISK-119_C8_payload: not drowsy = drowsyStatus null; after the day changes drowsy=true and drowsyStatus is the ง่วงซึม row', async () => {
    const t = await startedTable(server!, false);
    server!.db.prepare('update "character" set coins = 100').run();
    const gameId = (server!.db.prepare('select game_id as id from member where id = ?').get(t.a.memberId) as { id: string }).id;
    savePhaseState(server!.orm, gameId, advance(ensurePhaseState(server!.orm, gameId, CLOCK), { day: 1, phase: 'NOCTHERION', turn: 1 }), CLOCK);
    const ca = await openRoom(server!, { token: t.a.token });
    const cb = await openRoom(server!, { token: t.b.token });
    const cc = await openRoom(server!, { token: t.c.token });
    sockets.push(ca, cb, cc);
    for (const client of sockets) await client.waitFor(isReady);
    expect(ca.lastRoom()!.you).toMatchObject({ drowsy: false, drowsyStatus: null });

    const send = async (client: RoomClient, rest = false) => {
      const from = client.messages.length;
      client.action(rest ? 'นอน' : 'เฝ้ายาม', 'public', rest);
      await client.waitFor((m) => m.type === 'action_accepted' || m.type === 'action_rejected', from);
    };
    const at = (day: number, phase: string, turn: number) => (m: RoomServerMessage) => m.type === 'room' && m.day === day && m.phase === phase && m.turn === turn && m.status === 'collecting';
    for (const next of [at(1, 'NOCTHERION', 2), at(2, 'EOSORIA', 1)]) {
      await send(ca);
      await send(cb);
      await send(cc, true);
      await ca.waitFor(next);
    }
    await cb.waitFor(at(2, 'EOSORIA', 1));
    expect(ca.lastRoom()!.you.drowsy).toBe(true);
    expect(ca.lastRoom()!.you.drowsyStatus).toMatchObject({ label: 'ง่วงซึม', kind: 'debuff', icon: { kind: 'builtin', name: 'fx-sleep' } });
    expect(ca.lastRoom()!.you.drowsyStatus!.description.length).toBeGreaterThan(0);
  });
});
