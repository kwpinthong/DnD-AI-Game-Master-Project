import { CharacterResponse, CreateGameResponse, InventoryEntry, InventoryResponse, LootOption, LootResponse, fallbackIcon } from '@isekai/protocol';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadAiConfig } from '../src/ai/config.ts';
import { buildGameAssets, readRawDataSets } from '../src/assets/load.ts';
import { TAB_SCHEMAS } from '../src/assets/model.ts';
import { hashPin } from '../src/auth/pin.ts';
import { gameStatus } from '../src/db/schema.ts';
import { ensurePhaseState, savePhaseState } from '../src/room/store.ts';
import { startServer, type RunningServer } from '../src/server.ts';
import { makeTempDir, withLooks } from './helpers.ts';
import { CLOCK, startedTable, startTestServer } from './visibility-fixture.ts';

/** ISK-118: the shared shapes (icon on skills / items / curses, StatusView, the Status data set). */

const raw = readRawDataSets();
const CREATE_CODE = 'ลับเฉพาะ-2026';
const FEAR = { name: 'หวาดกลัว', kind: 'debuff', description: 'ใจสั่น', sources: ['Venom of Despair'] };

describe('ISK-118 data sets', () => {
  it('ISK-118_C3_old_rows: every seed Ability / Item row (no icon) still builds; a bad icon names its field', () => {
    expect(() => buildGameAssets(raw)).not.toThrow();
    const ability = raw.Ability as Record<string, unknown>[];
    const withIcon = (icon: unknown) => ({ ...raw, Ability: ability.map((r, i) => (i === 0 ? { ...r, icon } : r)) });
    expect(buildGameAssets(withIcon({ kind: 'builtin', name: 'fx-curse' })).abilities[0]!.icon).toEqual({ kind: 'builtin', name: 'fx-curse' });
    expect(() => buildGameAssets(withIcon({ kind: 'builtin', name: 'x' }))).toThrow(/field \[0\]\.icon/);
    const item = (raw.Item as Record<string, unknown>[])[0]!;
    expect(TAB_SCHEMAS.Item.safeParse([{ ...item, icon: { kind: 'builtin', name: 'fx-luck' } }]).success).toBe(true);
    const bad = TAB_SCHEMAS.Item.safeParse([{ ...item, icon: { kind: 'builtin', name: 'x' } }]);
    expect(!bad.success && bad.error.issues.some((i) => i.path.includes('icon'))).toBe(true);
  });

  it('ISK-118_C5_status_set: [] passes; a repeated name fails at the 2nd row; kind neutral fails', () => {
    expect(buildGameAssets(raw).statuses.length).toBeGreaterThan(0); // seeded by ISK-119
    expect(buildGameAssets({ ...raw, Status: [] }).statuses).toEqual([]);
    expect(buildGameAssets({ ...raw, Status: [FEAR] }).statuses).toHaveLength(1);
    const dup = (() => {
      try {
        buildGameAssets({ ...raw, Status: [FEAR, { ...FEAR, description: 'อีกแถว' }] });
      } catch (e) {
        return e as Error & { fields: Record<string, string> };
      }
      return undefined;
    })();
    expect(dup?.fields).toEqual({ '[1].name': expect.any(String) });
    expect(() => buildGameAssets({ ...raw, Status: [{ ...FEAR, kind: 'neutral' }] })).toThrow(/field \[0\]\.kind/);
  });
});

describe('ISK-118 on the server', { timeout: 60_000 }, () => {
  let dataDir = '';
  let cleanup = () => {};
  let server: RunningServer | undefined;

  beforeEach(() => {
    ({ dir: dataDir, cleanup } = makeTempDir());
  });
  afterEach(async () => {
    await server?.close();
    server = undefined;
    cleanup();
  });

  it('ISK-118_C4_venom_view: a player with Venom of Despair sees statuses[0].label, and no value / turns key', async () => {
    server = await startTestServer(dataDir);
    const t = await startedTable(server, true);
    const gameId = (server.db.prepare('select game_id as id from member where id = ?').get(t.a.memberId) as { id: string }).id;
    server.orm.insert(gameStatus).values({ gameId, holderKind: 'player', holderId: t.b.memberId, source: 'Venom of Despair', label: 'หวาดกลัว', value: -3, fromTurn: 1, untilTurn: 4, castBy: t.a.memberId, updatedAt: CLOCK }).run();
    savePhaseState(server.orm, gameId, { ...ensurePhaseState(server.orm, gameId, CLOCK), day: 1, phase: 'EOSORIA', turn: 2 }, CLOCK);
    const res = await t.call('GET', '/api/game/character', { token: t.b.token });
    const view = CharacterResponse.parse(res.body).character!;
    expect(view.statuses[0]).toMatchObject({ label: 'หวาดกลัว', kind: 'debuff', icon: { kind: 'builtin', name: 'fx-fear' } });
    expect(JSON.stringify(res.body)).not.toMatch(/"(value|turns|turnsLeft)"/);
  });

  it('ISK-118_C6_icons: inventory and a loot offer from the server parse and carry the fallback icon', async () => {
    const createCodeHash = await hashPin(CREATE_CODE);
    server = await startServer({ host: '127.0.0.1', port: 0, dbPath: `${dataDir}/isekai.sqlite`, createCodeHash }, { now: () => CLOCK, ai: loadAiConfig({ AI_PROVIDER: 'mock' }), aiLog: () => {} });
    const call = async (method: string, path: string, token?: string, body?: unknown) => {
      const res = await fetch(`${server!.url}${path}`, {
        method,
        headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
      const text = await res.text();
      return { status: res.status, body: text ? (JSON.parse(text) as unknown) : undefined };
    };
    const created = CreateGameResponse.parse((await call('POST', '/api/games', undefined, { createCode: CREATE_CODE, gameName: 'เกมไอคอน', mode: 'online', humanGm: false, name: 'นกฮูก', pin: '1234' })).body);
    const me = withLooks({ name: 'ลิน', appearance: 'หญิงผ้าคลุมเทา', personality: 'ช่างสังเกต พูดน้อย ขี้ระแวง กลัวความมืด' });
    expect((await call('POST', '/api/game/character', created.token, me)).status).toBe(201);
    const offer = LootResponse.parse((await call('POST', '/api/game/character/loot', created.token)).body).loot.offer!;
    const options = [...offer.skills, ...offer.items];
    for (const o of options) {
      expect(LootOption.safeParse(o).success).toBe(true);
      expect(o.icon).toEqual(fallbackIcon({ triggerType: o.triggerType }));
    }
    const pick = { skillIds: [offer.skills[0]!.id], itemIds: [offer.items[0]!.id] };
    expect((await call('POST', '/api/game/character/loot/choose', created.token, pick)).status).toBe(200);
    const inv = InventoryResponse.parse((await call('GET', '/api/game/inventory', created.token)).body).inventory;
    const entries = [...inv.skills, ...inv.items];
    expect(entries.length).toBeGreaterThan(0);
    for (const e of entries) {
      expect(InventoryEntry.safeParse(e).success).toBe(true);
      expect(e.icon).toEqual(fallbackIcon({ triggerType: e.triggerType }));
    }
  });
});
