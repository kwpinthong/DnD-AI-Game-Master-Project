import { PersonalityOptionsResponse, GameDataListResponse, AdminSessionResponse, personalityChoices, type PersonalityOption } from '@isekai/protocol';
import { CONTRACT_FIXTURES } from '@isekai/protocol/contract';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DATA_SETS, DEFAULT_ASSETS_DIR } from '../src/assets/load.ts';
import { loadAiConfig } from '../src/ai/config.ts';
import { hashPin } from '../src/auth/pin.ts';
import { startServer, type RunningServer } from '../src/server.ts';
import { makeTempDir } from './helpers.ts';
import { caller, CLOCK, CREATE_CODE, type Call } from './visibility-fixture.ts';

// ISK-189: GET /api/personality-options + the Personality_Options game data set.
const ADMIN_CODE = 'ทดสอบ-บุคลิก-189';
const seed = () => JSON.parse(readFileSync(join(DEFAULT_ASSETS_DIR, 'personality-options.json'), 'utf8')) as PersonalityOption[];

describe('ISK-189 personality options route + data set', { timeout: 120_000 }, () => {
  let dataDir = '';
  let cleanup = () => {};
  let server: RunningServer | undefined;
  let call: Call;
  beforeEach(() => ({ dir: dataDir, cleanup } = makeTempDir()));
  afterEach(async () => {
    await server?.close();
    server = undefined;
    cleanup();
  });
  async function boot() {
    server = await startServer(
      { host: '127.0.0.1', port: 0, dbPath: join(dataDir, 'isekai.sqlite'), createCodeHash: await hashPin(CREATE_CODE), adminCodeHash: await hashPin(ADMIN_CODE) },
      { now: () => CLOCK, ai: loadAiConfig({ AI_PROVIDER: 'mock' }), aiLog: () => {}, rng: null },
    );
    call = caller(server);
  }
  const adminToken = async () => AdminSessionResponse.parse((await call('POST', '/api/admin/session', { body: { code: ADMIN_CODE } })).body).token;
  const getOptions = async () => {
    const res = await call('GET', '/api/personality-options');
    expect(res.status).toBe(200);
    return PersonalityOptionsResponse.parse(res.body);
  };

  it('ISK-189_C4_get_public', async () => {
    await boot();
    const res = await call('GET', '/api/personality-options');
    expect(res.status).toBe(200);
    const body = PersonalityOptionsResponse.parse(res.body);
    for (const c of ['trait', 'fear', 'goal', 'quirk'] as const) {
      expect(body.categories[c]).toHaveLength(12);
      expect(body.categories[c]).toEqual(seed().filter((r) => r.category === c).map(({ id, text }) => ({ id, text })));
    }
    expect(JSON.stringify(res.body)).not.toContain('hidden');
  });

  it('ISK-189_C5_admin_edit_live', async () => {
    await boot();
    const token = await adminToken();
    const rows = seed();
    const first = rows.find((r) => r.category === 'trait')!;
    const hide = rows.map((r) => (r === first ? { ...r, hidden: true } : r));
    expect((await call('PUT', '/api/admin/game-data/Personality_Options', { token, body: { value: hide } })).status).toBe(200);
    const after = await getOptions();
    expect(after.categories.trait).toHaveLength(11);
    expect(after.categories.trait.some((o) => o.id === first.id)).toBe(false);
    const allHidden = rows.map((r) => (r.category === 'trait' ? { ...r, hidden: true } : r));
    expect((await call('PUT', '/api/admin/game-data/Personality_Options', { token, body: { value: allHidden } })).status).toBe(400);
    expect((await getOptions()).categories.trait).toHaveLength(11);
  });

  it('ISK-189_C6_seed_after_delete', async () => {
    await boot();
    const token = await adminToken();
    const dump = async () => {
      const out: Record<string, unknown> = {};
      for (const n of DATA_SETS) out[n] = (await call('GET', `/api/admin/game-data/${n}`, { token })).body;
      return out;
    };
    const before = await dump();
    const res = server!.db.prepare("delete from game_data_set where name = 'Personality_Options'").run();
    expect(res.changes).toBe(1);
    await server!.close();
    server = undefined;
    await boot();
    const token2 = await adminToken();
    const got = await call('GET', '/api/admin/game-data/Personality_Options', { token: token2 });
    expect((got.body as { value: unknown }).value).toEqual(seed());
    const after: Record<string, unknown> = {};
    for (const n of DATA_SETS) after[n] = (await call('GET', `/api/admin/game-data/${n}`, { token: token2 })).body;
    for (const n of DATA_SETS) if (n !== 'Personality_Options') expect((after[n] as { value: unknown }).value).toEqual((before[n] as { value: unknown }).value);
    const list = GameDataListResponse.parse((await call('GET', '/api/admin/game-data', { token: token2 })).body);
    expect(JSON.stringify(list)).toContain('Personality_Options');
  });

  it('ISK-189_C7_fixture_matches_seed', () => {
    expect(CONTRACT_FIXTURES.PersonalityOptionsResponse[1]!.categories).toEqual(personalityChoices(seed()));
    for (const f of CONTRACT_FIXTURES.PersonalityOptionsResponse) expect(PersonalityOptionsResponse.safeParse(f).success).toBe(true);
  });
});
