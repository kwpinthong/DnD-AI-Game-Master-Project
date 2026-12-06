import { AdminSessionResponse, ApiError, CharacterResponse, GmConsoleResponse, InventoryResponse, type IconRef } from '@isekai/protocol';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadAiConfig } from '../src/ai/config.ts';
import { buildGameAssets, readRawDataSets } from '../src/assets/load.ts';
import { hashPin } from '../src/auth/pin.ts';
import { gameStatus } from '../src/db/schema.ts';
import { ensurePhaseState, savePhaseState } from '../src/room/store.ts';
import { getGameScenario } from '../src/scenario/store.ts';
import { startServer, type RunningServer } from '../src/server.ts';
import { curseOf } from '../src/statuses/curses.ts';
import { makeTempDir } from './helpers.ts';
import { caller, CLOCK, CREATE_CODE, startedTable, type Call, type Table } from './visibility-fixture.ts';

/** ISK-119: the Status data set (status.json) is what a player sees; edits reach a running game at once. */

const ADMIN_CODE = 'ทดสอบ-สถานะ-119';
const FEAR = 'หวาดกลัว';
const raw = readRawDataSets();

describe('ISK-119 seed', () => {
  it('ISK-119_C1_seed: every curse label the seed can make has a Status row, and ง่วงซึม too', () => {
    const assets = buildGameAssets(raw);
    const labels = new Set<string>();
    for (const a of assets.abilities) {
      const c = curseOf(a, a.name);
      if (c) labels.add(c.label);
    }
    for (const i of assets.items) {
      const c = curseOf(i, i.nameEn);
      if (c) labels.add(c.label);
    }
    expect(labels.size).toBeGreaterThan(0);
    const names = assets.statuses.map((s) => s.name);
    for (const label of labels) expect(names, label).toContain(label);
    const drowsy = assets.statuses.find((s) => s.name === 'ง่วงซึม');
    expect(drowsy).toMatchObject({ kind: 'debuff', sources: [], icon: { kind: 'builtin', name: 'fx-sleep' } });
    expect(drowsy!.description).toContain('ง่วงซึมทั้งวัน');
    expect(assets.statuses.find((s) => s.name === FEAR)).toMatchObject({ kind: 'debuff', sources: ['Venom of Despair'], icon: { kind: 'builtin', name: 'fx-fear' } });
  });
});

describe('ISK-119 on the server', { timeout: 60_000 }, () => {
  let dataDir = '';
  let cleanup = () => {};
  let server: RunningServer | undefined;
  let call: Call;
  let lines: string[] = [];

  beforeEach(() => {
    ({ dir: dataDir, cleanup } = makeTempDir());
    lines = [];
  });
  afterEach(async () => {
    await server?.close();
    server = undefined;
    cleanup();
  });

  async function boot(): Promise<{ t: Table; gameId: string; token: string }> {
    server = await startServer(
      { host: '127.0.0.1', port: 0, dbPath: `${dataDir}/isekai.sqlite`, createCodeHash: await hashPin(CREATE_CODE), adminCodeHash: await hashPin(ADMIN_CODE) },
      { now: () => CLOCK, ai: loadAiConfig({ AI_PROVIDER: 'mock' }), aiLog: (line) => lines.push(line), rng: null },
    );
    call = caller(server);
    const session = await call('POST', '/api/admin/session', { body: { code: ADMIN_CODE } });
    const token = AdminSessionResponse.parse(session.body).token;
    const t = await startedTable(server, true);
    const gameId = (server.db.prepare('select game_id as id from member where id = ?').get(t.a.memberId) as { id: string }).id;
    return { t, gameId, token };
  }

  /** B holds the curse of Venom of Despair now (turn index 1..4, the game is on turn 2). */
  function curseB(t: Table, gameId: string, holder: { kind: 'player' | 'npc'; id: string } = { kind: 'player', id: t.b.memberId }) {
    server!.orm.insert(gameStatus).values({ gameId, holderKind: holder.kind, holderId: holder.id, source: 'Venom of Despair', label: FEAR, value: -3, fromTurn: 1, untilTurn: 4, castBy: t.a.memberId, updatedAt: CLOCK }).run();
    savePhaseState(server!.orm, gameId, { ...ensurePhaseState(server!.orm, gameId, CLOCK), day: 1, phase: 'EOSORIA', turn: 2 }, CLOCK);
  }

  const character = async (t: Table, seat: { token: string }) => CharacterResponse.parse((await call('GET', '/api/game/character', { token: seat.token })).body).character!;
  const getSet = async (token: string, name: string) => (await call('GET', `/api/admin/game-data/${name}`, { token })).body as { value: Record<string, unknown>[] };
  const put = (token: string, name: string, value: unknown) => call('PUT', `/api/admin/game-data/${name}`, { token, body: { value } });

  it('ISK-119_C2_player_view: the status of Venom of Despair has the kind, description and icon of its row', async () => {
    const { t, gameId } = await boot();
    curseB(t, gameId);
    const row = server!.assets.statuses.find((s) => s.name === FEAR)!;
    expect(row.description.length).toBeGreaterThan(0);
    expect((await character(t, t.b)).statuses).toEqual([{ label: FEAR, kind: 'debuff', description: row.description, icon: row.icon }]);
  });

  it('ISK-119_C3_edit_live: an icon edit shows in the same game at once, and undo brings the old one back', async () => {
    const { t, gameId, token } = await boot();
    curseB(t, gameId);
    const before = (await getSet(token, 'Status')).value;
    const edited = before.map((r) => (r.name === FEAR ? { ...r, icon: { kind: 'builtin', name: 'fx-rage' } } : r));
    expect((await put(token, 'Status', edited)).status).toBe(200);
    expect((await character(t, t.b)).statuses[0]!.icon).toEqual({ kind: 'builtin', name: 'fx-rage' });
    expect((await call('POST', '/api/admin/game-data/Status/undo', { token })).status).toBe(200);
    expect((await character(t, t.b)).statuses[0]!.icon).toEqual({ kind: 'builtin', name: 'fx-fear' });
  });

  it('ISK-119_C4_unknown_source: a source that is no Ability / Item is refused at its field and nothing is saved', async () => {
    const { token } = await boot();
    const before = (await getSet(token, 'Status')).value;
    const res = await put(token, 'Status', before.map((r, i) => (i === 0 ? { ...r, sources: ['ไม่มีจริง'] } : r)));
    expect(res.status).toBe(400);
    const error = ApiError.parse(res.body);
    expect(error.code).toBe('invalid_input');
    expect(error.code === 'invalid_input' ? Object.keys(error.fields) : []).toContain('[0].sources[0]');
    expect((await getSet(token, 'Status')).value).toEqual(before);
  });

  it('ISK-119_C5_rename_referenced: renaming an Ability a Status points at is refused, naming the Status', async () => {
    const { token } = await boot();
    const before = (await getSet(token, 'Ability')).value;
    const res = await put(token, 'Ability', before.map((r) => (r.name === 'Venom of Despair' ? { ...r, name: 'Venom X' } : r)));
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).toContain(FEAR);
    expect((await getSet(token, 'Ability')).value).toEqual(before);
  });

  it('ISK-119_C6_missing_row: no Status row gives a debuff with the fallback icon, logged once per label', async () => {
    const { t, gameId, token } = await boot();
    curseB(t, gameId);
    const rows = (await getSet(token, 'Status')).value;
    expect((await put(token, 'Status', rows.filter((r) => r.name !== FEAR))).status).toBe(200);
    for (let i = 0; i < 2; i++) expect((await character(t, t.b)).statuses).toEqual([{ label: FEAR, kind: 'debuff', description: '', icon: { kind: 'builtin', name: 'fx-debuff' } }]);
    expect(lines.filter((l) => l === `[status] no Status row for "${FEAR}"`)).toHaveLength(1);
  });

  /** ISK-162: boot, stop, drop Venom from the Ability row in the DB (and tweak Status rows), boot again on the same DB. */
  async function bootWithoutVenom(editStatus: (rows: Record<string, unknown>[]) => Record<string, unknown>[] = (r) => r) {
    await boot();
    await server!.close();
    const db = new Database(`${dataDir}/isekai.sqlite`);
    const json = (name: string) => JSON.parse((db.prepare('select json from game_data_set where name = ?').get(name) as { json: string }).json) as Record<string, unknown>[];
    const set = db.prepare('update game_data_set set json = ? where name = ?');
    set.run(JSON.stringify(json('Ability').filter((r) => r.name !== 'Venom of Despair')), 'Ability');
    set.run(JSON.stringify(editStatus(json('Status'))), 'Status');
    db.close();
    return boot();
  }

  it('ISK-162_C1_boot_survives: a Status source gone from Ability does not stop the server and the DB keeps it', async () => {
    const { token } = await bootWithoutVenom();
    const res = await call('GET', '/api/admin/game-data/Status', { token });
    expect(res.status).toBe(200);
    expect((res.body as { value: { sources: string[] }[] }).value[0]!.sources).toEqual(['Venom of Despair']);
  });

  it('ISK-162_C2_player_view: the curse still shows its Status row and the dropped source is warned', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const { t, gameId } = await bootWithoutVenom();
      curseB(t, gameId);
      const row = server!.assets.statuses.find((s) => s.name === FEAR)!;
      expect((await character(t, t.b)).statuses).toEqual([{ label: FEAR, kind: 'debuff', description: row.description, icon: { kind: 'builtin', name: 'fx-fear' } }]);
      expect(warn.mock.calls.some((c) => String(c[0]).includes('Venom of Despair'))).toBe(true);
    } finally {
      warn.mockRestore();
    }
  });

  it('ISK-162_C3_drop_only_missing: only the missing source is cut from the row', async () => {
    await bootWithoutVenom((rows) => rows.map((r, i) => (i === 0 ? { ...r, sources: ['Venom of Despair', 'Mark of Paranoia'] } : r)));
    expect(server!.assets.statuses[0]!.sources).toEqual(['Mark of Paranoia']);
  });

  it('ISK-162_C4_item_nameEn_kept: an Item source by nameEn is not cut', async () => {
    await bootWithoutVenom((rows) => rows.map((r, i) => (i === 1 ? { ...r, sources: ['Chalice of the First Dawn'] } : r)));
    expect(server!.assets.statuses[1]!.sources).toEqual(['Chalice of the First Dawn']);
  });

  it('ISK-162_C5_row_stays: a row left with no source is still there and the list answers 200', async () => {
    const { token } = await bootWithoutVenom();
    expect(server!.assets.statuses[0]!.name).toBe(FEAR);
    expect(server!.assets.statuses[0]!.sources).toEqual([]);
    expect((await call('GET', '/api/admin/game-data/Status', { token })).status).toBe(200);
  });

  it('ISK-162_C6_degraded_put: a degraded server still accepts a Status save with sources []', async () => {
    const { token } = await bootWithoutVenom();
    const rows = (await getSet(token, 'Status')).value;
    expect((await put(token, 'Status', rows.map((r, i) => (i === 0 ? { ...r, sources: [] } : r)))).status).toBe(200);
    expect((await getSet(token, 'Status')).value[0]!.sources).toEqual([]);
  });

  it('ISK-119_C7_drowsy_http: a drowsy character has one ง่วงซึม status with the sleep icon; a rested one has none', async () => {
    const { t, gameId } = await boot();
    const state = ensurePhaseState(server!.orm, gameId, CLOCK);
    expect((await character(t, t.b)).statuses).toEqual([]);
    savePhaseState(server!.orm, gameId, { ...state, players: { ...state.players, [t.b.memberId]: { ...state.players[t.b.memberId]!, drowsy: { day: state.day, canCompensate: false } } } }, CLOCK);
    const row = server!.assets.statuses.find((s) => s.name === 'ง่วงซึม')!;
    expect((await character(t, t.b)).statuses).toEqual([{ label: 'ง่วงซึม', kind: 'debuff', description: row.description, icon: { kind: 'builtin', name: 'fx-sleep' } }]);
    expect((await character(t, t.c)).statuses).toEqual([]);
  });

  it('ISK-119_C9_gm_and_inventory: the GM sees the Status icon on player and NPC curses; an Ability icon reaches the inventory', async () => {
    const { t, gameId, token } = await boot();
    const npc = getGameScenario(server!.orm, gameId)!.npcs[0]!;
    curseB(t, gameId);
    curseB(t, gameId, { kind: 'npc', id: npc.id });
    const fear: IconRef = { kind: 'builtin', name: 'fx-fear' };
    const view = GmConsoleResponse.parse((await call('GET', '/api/game/gm/console', { token: t.gm!.token })).body);
    const mine = view.characters.find((c) => c.memberId === t.b.memberId)!.curses;
    expect(mine).toEqual([{ label: FEAR, source: 'Venom of Despair', value: -3, turnsLeft: 4, icon: fear }]);
    expect(view.npcs![0]!.curses).toEqual([{ label: FEAR, source: 'Venom of Despair', value: -3, turnsLeft: 4, icon: fear }]);

    const skill = InventoryResponse.parse((await call('GET', '/api/game/inventory', { token: t.a.token })).body).inventory.skills[0]!;
    const abilities = (await getSet(token, 'Ability')).value;
    const heal: IconRef = { kind: 'builtin', name: 'fx-heal' };
    expect((await put(token, 'Ability', abilities.map((r) => (r.name === skill.name ? { ...r, icon: heal } : r)))).status).toBe(200);
    const after = InventoryResponse.parse((await call('GET', '/api/game/inventory', { token: t.a.token })).body).inventory.skills[0]!;
    expect(after.icon).toEqual(heal);
  });
});
