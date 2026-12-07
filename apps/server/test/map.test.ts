import { readFileSync } from 'node:fs';
import { MapView } from '@isekai/protocol';
import {
  CONTRACT,
  CONTRACT_DOC_BEGIN,
  CONTRACT_DOC_END,
  CONTRACT_FIXTURES,
  CONTRACT_SCREENS,
  renderContractDocs,
} from '@isekai/protocol/contract';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadGameAssets } from '../src/assets/load.ts';
import { mapViewOf } from '../src/map/view.ts';
import { ensurePhaseState, savePhaseState } from '../src/room/store.ts';
import type { RunningServer } from '../src/server.ts';
import { ASTRAL_PLANE, knownPlacesOf, learnName, moveCharacter } from '../src/visibility/store.ts';
import { otherCharacterView } from '../src/visibility/views.ts';
import { character } from '../src/db/schema.ts';
import { eq } from 'drizzle-orm';
import { makeTempDir } from './helpers.ts';
import { CLOCK, startedTable, startTestServer, type Table } from './visibility-fixture.ts';

const FOUNTAIN = 'น้ำพุกลางเมือง';
const INN = 'โรงเตี๊ยมและกิลด์นักเดินทาง';
const RIFT = 'มิติพิศวง (The Astral Rift)';
const assets = loadGameAssets();

describe('ISK-154 map', { timeout: 60_000 }, () => {
  let cleanup = () => {};
  let server: RunningServer | undefined;

  beforeEach(async () => {
    let dir = '';
    ({ dir, cleanup } = makeTempDir());
    server = await startTestServer(dir);
  });
  afterEach(async () => {
    await server?.close();
    server = undefined;
    cleanup();
  });

  const orm = () => server!.orm;
  const gameIdOf = (t: Table) => (server!.db.prepare('select game_id as id from member where id = ?').get(t.a.memberId) as { id: string }).id;
  const put = (memberId: string, place: string) => expect(moveCharacter(orm(), memberId, place, CLOCK)).toBe(true);
  const viewOf = (t: Table, memberId: string, as?: string) => mapViewOf(orm(), assets, gameIdOf(t), memberId, as, CLOCK);
  const tier = (v: MapView, id: string) => v.places.find((p) => p.id === id);

  it('ISK-154_C1_contract', () => {
    for (const f of CONTRACT_FIXTURES.MapView) expect(() => MapView.parse(f)).not.toThrow();
    expect(CONTRACT_FIXTURES.MapView.length).toBeGreaterThanOrEqual(4);
    const row = CONTRACT.find((i) => i.kind === 'http' && i.method === 'GET' && i.path === '/api/game/map');
    expect(row).toMatchObject({ status: 'ready', response: 'MapView', screens: ['play-map', 'gm-map'] });
    const ids = CONTRACT_SCREENS.map((s) => s.id) as string[];
    expect(ids).toContain('play-map');
    expect(ids).toContain('gm-map');
  });

  it('ISK-154_C2_tiers', async () => {
    const t = await startedTable(server!, false);
    put(t.a.memberId, FOUNTAIN);
    const v = viewOf(t, t.a.memberId);
    MapView.parse(v);
    expect(v.you).toEqual({ placeId: 'fountain' });
    expect(tier(v, 'fountain')).toMatchObject({ tier: 'clear', name: FOUNTAIN, zone: 'โซนใจกลางเมือง' });
    expect(tier(v, 'inn')).toMatchObject({ tier: 'clear', name: INN, zone: 'โซนใจกลางเมือง' });
    for (const id of ['temple', 'community']) expect(tier(v, id), id).toMatchObject({ tier: 'faint', name: expect.any(String), zone: expect.any(String) });
    expect(tier(v, 'temple')!.travel).toMatchObject({ id: 'โบสถ์', action: 'go' });
    expect(tier(v, 'forest')).toEqual({ id: 'forest', tier: 'fog', name: null, zone: null, travel: null });
  });

  it('ISK-154_C3_astral_hidden', async () => {
    const t = await startedTable(server!, false);
    put(t.a.memberId, FOUNTAIN);
    const text = JSON.stringify(viewOf(t, t.a.memberId));
    expect(text).not.toContain('astral-rift');
    expect(text).not.toContain('มิติพิศวง');
    put(t.a.memberId, RIFT);
    put(t.a.memberId, FOUNTAIN);
    expect(knownPlacesOf(orm(), t.a.memberId)).toContain(RIFT);
    expect(tier(viewOf(t, t.a.memberId), 'astral-rift')).toMatchObject({ tier: 'clear', name: RIFT });
  });

  it('ISK-154_C4_people', async () => {
    const t = await startedTable(server!, false);
    put(t.a.memberId, FOUNTAIN);
    put(t.b.memberId, FOUNTAIN);
    put(t.c.memberId, INN);
    const v = viewOf(t, t.a.memberId);
    expect(v.people).toHaveLength(1);
    const b = orm().select().from(character).where(eq(character.memberId, t.b.memberId)).get()!;
    const presence = server!.db.prepare('select ref from character_presence where member_id = ?').get(t.b.memberId) as { ref: string };
    const expected = otherCharacterView(b, { ref: presence.ref } as never, false);
    expect(v.people[0]).toEqual({ ref: expected.ref, name: expected.name, avatarId: expected.avatarId, placeId: 'fountain' });
    expect(v.people[0]!.name).toBeNull();
    learnName(orm(), t.a.memberId, t.b.memberId, 'introduced', CLOCK);
    expect(viewOf(t, t.a.memberId).people[0]!.name).toBe(b.name);
  });

  it('ISK-154_C5_time_of_day', async () => {
    const t = await startedTable(server!, false);
    const gameId = gameIdOf(t);
    for (const [phase, want] of [['EOSORIA', 'day'], ['SOLARION', 'day'], ['HESPERION', 'night'], ['NOCTHERION', 'night']] as const) {
      savePhaseState(orm(), gameId, { ...ensurePhaseState(orm(), gameId, CLOCK), phase }, CLOCK);
      const v = viewOf(t, t.a.memberId);
      expect([v.phase, v.timeOfDay]).toEqual([phase, want]);
    }
  });

  it('ISK-154_C6_unplaced_and_astral', async () => {
    const t = await startedTable(server!, false);
    server!.db.prepare('delete from character_presence where member_id = ?').run(t.b.memberId);
    server!.db.prepare('delete from known_place where member_id = ?').run(t.b.memberId);
    const none = viewOf(t, t.b.memberId);
    expect(none.you).toBeNull();
    expect(none.people).toEqual([]);
    expect(none.places.length).toBeGreaterThan(0);
    expect(none.places.every((p) => p.tier === 'fog')).toBe(true);

    put(t.a.memberId, FOUNTAIN);
    server!.db.prepare('update character_presence set location_id = ? where member_id = ?').run(ASTRAL_PLANE, t.a.memberId);
    const ghost = viewOf(t, t.a.memberId);
    expect(ghost.you).toBeNull();
    expect(ghost.people).toEqual([]);
    expect(tier(ghost, 'fountain')?.tier).toBe('clear');
    expect(ghost.places.filter((p) => p.tier !== 'clear').every((p) => p.tier === 'fog')).toBe(true);
  });

  it('ISK-154_C7_route', async () => {
    const t = await startedTable(server!, true);
    const gm = t.gm!;
    put(t.a.memberId, FOUNTAIN);
    put(t.b.memberId, FOUNTAIN);
    expect((await t.call('GET', '/api/game/map')).status).toBe(401);
    const asB = await t.call('GET', `/api/game/map?as=${t.b.memberId}`, { token: t.a.token });
    expect(asB.status).toBe(403);
    expect(asB.body).toMatchObject({ code: 'forbidden' });

    const own = await t.call('GET', '/api/game/map', { token: t.a.token });
    expect(own.status).toBe(200);
    expect(MapView.parse(own.body)).toMatchObject({ viewer: 'player', viewingAs: null });

    const all = MapView.parse((await t.call('GET', '/api/game/map', { token: gm.token })).body);
    expect(all.viewer).toBe('gm');
    expect(all.places.every((p) => p.tier === 'clear')).toBe(true);
    expect(tier(all, 'astral-rift')).toBeDefined();
    expect(all.people).toHaveLength(3);

    const asA = MapView.parse((await t.call('GET', `/api/game/map?as=${t.a.memberId}`, { token: gm.token })).body);
    const mine = MapView.parse((await t.call('GET', '/api/game/map', { token: t.a.token })).body);
    expect(asA.places).toEqual(mine.places);
    expect(asA.people).toEqual(mine.people);
    expect(asA.viewingAs?.memberId).toBe(t.a.memberId);

    server!.db.prepare('update member set kicked_at = 1 where id = ?').run(t.c.memberId);
    for (const id of ['nobody', t.c.memberId, gm.memberId]) {
      const res = await t.call('GET', `/api/game/map?as=${id}`, { token: gm.token });
      expect(res.status, id).toBe(404);
      expect(res.body).toMatchObject({ code: 'member_not_found' });
    }
  });

  it('ISK-154_C8_docs', () => {
    const doc = readFileSync(new URL('../../../docs/contract.md', import.meta.url), 'utf8');
    const begin = doc.indexOf(CONTRACT_DOC_BEGIN);
    const end = doc.indexOf(CONTRACT_DOC_END);
    expect(doc.slice(begin, end + CONTRACT_DOC_END.length).replace(/\r\n/g, '\n')).toBe(renderContractDocs());
    expect(doc).toContain('/api/game/map');
  });
});
