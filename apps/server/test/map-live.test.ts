import { MapView } from '@isekai/protocol';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { PhaseResolver } from '../src/room/resolver.ts';
import type { RunningServer } from '../src/server.ts';
import { moveCharacter } from '../src/visibility/store.ts';
import { makeTempDir } from './helpers.ts';
import { isReady, openRoom, type RoomClient } from './room-client.ts';
import { CLOCK, startedTable, startTestServer, type Table } from './visibility-fixture.ts';

const FOUNTAIN = 'น้ำพุกลางเมือง';
const INN = 'โรงเตี๊ยมและกิลด์นักเดินทาง';

describe('ISK-159 map follows a real trip', { timeout: 60_000 }, () => {
  let cleanup = () => {};
  let server: RunningServer | undefined;
  const sockets: RoomClient[] = [];

  beforeEach(async () => {
    let dir = '';
    ({ dir, cleanup } = makeTempDir());
    const resolver: PhaseResolver = { resolve: async () => ({}) };
    server = await startTestServer(dir, { phaseResolver: resolver });
  });
  afterEach(async () => {
    await Promise.all(sockets.splice(0).map((s) => s.close()));
    await server?.close();
    server = undefined;
    cleanup();
  });

  const mapOf = async (t: Table, token: string) => {
    const res = await t.call('GET', '/api/game/map', { token });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return MapView.parse(res.body);
  };
  const tier = (v: MapView, id: string) => v.places.find((p) => p.id === id)?.tier;

  it('ISK159_C1_map_after_travel', async () => {
    const t = await startedTable(server!, false);
    // the seed puts everyone at the inn: both start at the fountain, as in the Case
    // and the inn they never visited is forgotten
    for (const seat of [t.a, t.b]) {
      server!.db.prepare('delete from known_place where member_id = ?').run(seat.memberId);
      expect(moveCharacter(server!.orm, seat.memberId, FOUNTAIN, CLOCK)).toBe(true);
    }
    const before = await mapOf(t, t.a.token);
    expect(tier(before, 'fountain')).toBe('clear');
    expect(tier(before, 'inn')).not.toBe('clear');

    const clients: RoomClient[] = [];
    for (const seat of [t.a, t.b, t.c]) {
      const client = await openRoom(server!, { token: seat.token });
      sockets.push(client);
      await client.waitFor(isReady);
      clients.push(client);
    }
    const [a, b, c] = clients as [RoomClient, RoomClient, RoomClient];
    const from = a.messages.length;
    a.send({ type: 'move', to: INN });
    await a.waitFor((m) => m.type === 'move_accepted', from);
    for (const client of [a, b, c]) {
      const at = client.messages.length;
      client.action('รอ', 'public');
      await client.waitFor((m) => m.type === 'action_accepted', at);
    }
    await a.waitFor((m) => m.type === 'room' && m.turn === 2 && m.status === 'collecting');

    const mine = await mapOf(t, t.a.token);
    expect(tier(mine, 'inn')).toBe('clear');
    expect(mine.you).toEqual({ placeId: 'inn' });
    expect(tier(await mapOf(t, t.b.token), 'inn')).not.toBe('clear');
  });
});
