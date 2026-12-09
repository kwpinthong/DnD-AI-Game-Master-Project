import { defaultScenario, Scenario } from '@isekai/protocol';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { character } from '../src/db/schema.ts';
import { ensurePhaseState, savePhaseState } from '../src/room/store.ts';
import type { RunningServer } from '../src/server.ts';
import { MOVE_REFUSAL_MESSAGE } from '../src/travel/rules.ts';
import { travel, travelSheetOf } from '../src/travel/service.ts';
import { knownPlacesOf, moveCharacter } from '../src/visibility/store.ts';
import { makeTempDir } from './helpers.ts';
import { caller, CLOCK, CREATE_CODE, startedTable, startTestServer, type Table } from './visibility-fixture.ts';

/** ISK-161: the Astral Rift stays off the travel sheet until the player has been there; the web reads the default scenario from the API. */

const LIBRARY = 'หอสมุดหลวง';
const RIFT = 'มิติพิศวง (The Astral Rift)';
/** What a real move into the rift stores in a default-scenario game (service.ts storedId). */
const RIFT_ID = 'astral-rift';

describe('ISK-161 hidden secret place', { timeout: 60_000 }, () => {
  let dataDir = '';
  let cleanup = () => {};
  let server: RunningServer | undefined;

  beforeEach(async () => {
    ({ dir: dataDir, cleanup } = makeTempDir());
    server = await startTestServer(dataDir);
  });
  afterEach(async () => {
    await server?.close();
    server = undefined;
    cleanup();
  });

  const gameIdOf = (t: Table) => (server!.db.prepare('select game_id as id from member where id = ?').get(t.a.memberId) as { id: string }).id;
  const put = (memberId: string, locationId: string) => expect(moveCharacter(server!.orm, memberId, locationId, CLOCK)).toBe(true);
  const destinations = (t: Table, memberId: string) => travelSheetOf(server!.orm, server!.assets, gameIdOf(t), memberId, CLOCK)!.zones.flatMap((z) => z.destinations);

  it('ISK-161_C1_sheet_hides_unknown_rift', async () => {
    const t = await startedTable(server!, false);
    put(t.a.memberId, LIBRARY);
    expect(knownPlacesOf(server!.orm, t.a.memberId)).not.toContain(RIFT_ID);
    const sheet = travelSheetOf(server!.orm, server!.assets, gameIdOf(t), t.a.memberId, CLOCK)!;
    expect(sheet.zones.flatMap((z) => z.destinations).map((d) => d.name)).not.toContain(RIFT);
    expect(JSON.stringify(sheet)).not.toContain(RIFT_ID);
    expect(JSON.stringify(sheet)).not.toContain('มิติพิศวง');

    put(t.a.memberId, RIFT_ID);
    put(t.a.memberId, LIBRARY);
    expect(knownPlacesOf(server!.orm, t.a.memberId)).toContain(RIFT_ID);
    // Closed by day with no weather (planMove): shown, but no button, as before ISK-161.
    expect(destinations(t, t.a.memberId).find((d) => d.id === RIFT)).toEqual({ id: RIFT, name: RIFT, tags: ['rift'], note: MOVE_REFUSAL_MESSAGE.rift_closed, action: null });
    // B never went there: still hidden for B.
    put(t.b.memberId, LIBRARY);
    expect(destinations(t, t.b.memberId).map((d) => d.id)).not.toContain(RIFT);
  });

  it('ISK-161_C2_library_entrance_unchanged', async () => {
    const t = await startedTable(server!, false);
    const gameId = gameIdOf(t);
    savePhaseState(server!.orm, gameId, { ...ensurePhaseState(server!.orm, gameId, CLOCK), phase: 'HESPERION' }, CLOCK);
    put(t.a.memberId, LIBRARY);
    server!.orm.update(character).set({ karma: 0 }).where(eq(character.memberId, t.a.memberId)).run();
    // Not on the sheet, yet the library's secret entrance still opens on a clear night.
    expect(destinations(t, t.a.memberId).map((d) => d.id)).not.toContain(RIFT);
    expect(travel(server!.orm, server!.assets, gameId, t.a.memberId, { to: RIFT, weather: 'Clear Night' }, CLOCK)).toMatchObject({ ok: true, kind: 'rift', arrives: 'now' });
    expect(knownPlacesOf(server!.orm, t.a.memberId)).toContain(RIFT_ID);
    put(t.a.memberId, LIBRARY);
    expect(destinations(t, t.a.memberId).find((d) => d.id === RIFT)).toMatchObject({ tags: ['rift'], action: null });
  });

  it('ISK-161_C3_default_scenario_route', async () => {
    const call = caller(server!);
    const got = await call('GET', '/api/scenario/default', { headers: { 'x-create-code': encodeURIComponent(CREATE_CODE) } });
    expect(got.status, JSON.stringify(got.body)).toBe(200);
    const scenario = Scenario.parse(got.body);
    expect(scenario).toEqual(defaultScenario());
    expect(scenario.locations.map((l) => l.id)).toContain(RIFT_ID);

    // The same status POST /api/games answers for the same create code.
    const post = (createCode?: string) =>
      call('POST', '/api/games', { body: { ...(createCode === undefined ? {} : { createCode }), gameName: 'เกม', mode: 'online', humanGm: false, name: 'นก', pin: '1234' } });
    const wrong = await call('GET', '/api/scenario/default', { headers: { 'x-create-code': 'wrong-code' } });
    expect(wrong.status).toBe((await post('wrong-code')).status);
    expect(wrong.status).toBe(403);
    const missing = await call('GET', '/api/scenario/default');
    expect(missing.status).toBe((await post()).status);
    expect(missing.status).toBe(400);
    expect(JSON.stringify(wrong.body) + JSON.stringify(missing.body)).not.toContain(RIFT_ID);
  });
});
