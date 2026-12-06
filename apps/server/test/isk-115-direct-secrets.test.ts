import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadAiConfig } from '../src/ai/config.ts';
import { hashPin, verifyPin } from '../src/auth/pin.ts';
import { loadConfig } from '../src/config.ts';
import { CREATE_CODE_LIMIT } from '../src/game/create-code.ts';
import { startServer, type RunningServer } from '../src/server.ts';
import { makeTempDir } from './helpers.ts';
import { caller, CLOCK, type Call } from './visibility-fixture.ts';

// ISK-115: ADMIN_PASSWORD / CREATE_CODE as plain env values (the *_HASH variables still work).

describe('ISK-115 direct secrets from env', { timeout: 60_000 }, () => {
  let dataDir = '';
  let cleanup = () => {};
  let server: RunningServer | undefined;
  let call: Call;
  let logLines: string[] = [];
  const log = (line: string) => logLines.push(line);
  let serverLines: string[] = [];
  const serverLog = (line: string) => serverLines.push(line);

  beforeEach(() => {
    ({ dir: dataDir, cleanup } = makeTempDir());
    logLines = [];
    serverLines = [];
  });
  afterEach(async () => {
    await server?.close();
    server = undefined;
    cleanup();
  });

  async function boot(env: Record<string, string>) {
    const config = loadConfig({ DB_PATH: `${dataDir}/isekai.sqlite`, PORT: '0', BACKUP_INTERVAL_HOURS: '0', ...env }, log);
    server = await startServer(config, { now: () => CLOCK, ai: loadAiConfig({ AI_PROVIDER: 'mock' }), aiLog: serverLog });
    call = caller(server);
  }
  const login = (code: string, headers?: Record<string, string>) =>
    call('POST', '/api/admin/session', { body: { code }, ...(headers ? { headers } : {}) });
  const create = (createCode: string) =>
    call('POST', '/api/games', {
      body: { createCode, gameName: 'เกมทดสอบ', mode: 'online', humanGm: false, name: 'เจ้าของเกม', pin: '1234' },
    });

  it('ISK-115_C1_admin_password_login', async () => {
    await boot({ ADMIN_PASSWORD: 'moonlight-42' });
    const ok = await login('moonlight-42');
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ token: expect.any(String), expiresAt: expect.any(String) });
    const bad = await login('moonlight-43');
    expect(bad.status).toBe(403);
    expect(bad.body).toMatchObject({ code: 'wrong_admin_code' });
  });

  it('ISK-115_C2_create_code_direct', async () => {
    await boot({ CREATE_CODE: 'sunrise-777' });
    expect((await create('sunrise-777')).status).toBe(200);
    const bad = await create('sunrise-778');
    expect(bad.status).toBe(403);
    expect(bad.body).toMatchObject({ code: 'wrong_create_code' });
  });

  it('ISK-115_C3_direct_wins_over_hash_with_one_log_line', async () => {
    await boot({
      ADMIN_PASSWORD: 'moonlight-42',
      ADMIN_CODE_HASH: await hashPin('old-code-99'),
      CREATE_CODE: 'sunrise-777',
      CREATE_CODE_HASH: await hashPin('old-create-99'),
    });
    expect((await login('moonlight-42')).status).toBe(200);
    const old = await login('old-code-99');
    expect(old.status).toBe(403);
    expect(old.body).toMatchObject({ code: 'wrong_admin_code' });
    expect((await create('sunrise-777')).status).toBe(200);
    expect((await create('old-create-99')).status).toBe(403);
    expect(logLines.filter((l) => l.includes('ADMIN_CODE_HASH ignored'))).toHaveLength(1);
    expect(logLines.filter((l) => l.includes('CREATE_CODE_HASH ignored'))).toHaveLength(1);
    expect(logLines).toHaveLength(2);
    for (const line of logLines) {
      expect(line).not.toContain('moonlight-42');
      expect(line).not.toContain('sunrise-777');
    }
  });

  it('ISK-115_C4_length_boundary', () => {
    for (const name of ['ADMIN_PASSWORD', 'CREATE_CODE']) {
      let message = '';
      try {
        loadConfig({ [name]: '1234567' }, log);
      } catch (e) {
        message = (e as Error).message;
      }
      expect(message).toContain(name);
      expect(message).not.toContain('1234567');
      expect(() => loadConfig({ [name]: '12345678' }, log)).not.toThrow();
      expect(() => loadConfig({ [name]: 'รหัสผ่าน' }, log)).not.toThrow();
      expect(() => loadConfig({ [name]: '   abc   ' }, log)).toThrow(name);
      expect(() => loadConfig({ [name]: '   ' }, log)).not.toThrow();
      expect(loadConfig({ [name]: '   ' }, log)).not.toHaveProperty(name === 'ADMIN_PASSWORD' ? 'adminCodeHash' : 'createCodeHash');
    }
  });

  it('ISK-115_C5_hash_only_and_nothing_set', async () => {
    await boot({ ADMIN_CODE_HASH: await hashPin('old-code-99'), CREATE_CODE_HASH: await hashPin('old-create-99') });
    expect((await login('old-code-99')).status).toBe(200);
    expect((await create('old-create-99')).status).toBe(200);
    await server?.close();

    await boot({});
    const admin = await login('whatever-123');
    expect(admin.status).toBe(503);
    expect(admin.body).toMatchObject({ code: 'admin_disabled', message: expect.stringContaining('ADMIN_PASSWORD') });
    const game = await create('whatever-123');
    expect(game.status).toBe(503);
    expect(game.body).toMatchObject({ code: 'create_disabled', message: expect.stringContaining('CREATE_CODE') });
  });

  it('ISK-115_C6_rate_limit_and_no_secret_in_log', async () => {
    await boot({ ADMIN_PASSWORD: 'moonlight-42' });
    for (let i = 0; i < CREATE_CODE_LIMIT.maxFailures; i++) await login(`wrong-pass-${i}`);
    const blocked = await login('moonlight-42');
    expect(blocked.status).toBe(429);
    expect(blocked.body).toMatchObject({ code: 'too_many_attempts' });
    expect(logLines.join('\n')).not.toContain('moonlight-42');
    expect(serverLines.filter((l) => l.includes('[admin] wrong admin code'))).toHaveLength(1);
    expect(serverLines.join('\n')).not.toContain('moonlight-42');
    expect(serverLines.join('\n')).not.toContain('wrong-pass-');
  });

  it('ISK-115_fingerprint_hash_only_is_sha256_of_hash', async () => {
    const hash = await hashPin('old-code-99');
    const config = loadConfig({ ADMIN_CODE_HASH: hash }, log);
    expect(config.adminSecretFingerprint).toMatch(/^[0-9a-f]{64}$/);
    expect(config.adminSecretFingerprint).toBe(createHash('sha256').update(hash).digest('hex'));
    expect(config.adminSecretFingerprint).not.toBe(hash);
  });

  it('ISK-115_C7_config_holds_only_hashes', async () => {
    const config = loadConfig({ ADMIN_PASSWORD: 'moonlight-42', CREATE_CODE: 'sunrise-777', DB_PATH: `${dataDir}/x.sqlite` }, log);
    const json = JSON.stringify(config);
    expect(json).not.toContain('moonlight-42');
    expect(json).not.toContain('sunrise-777');
    expect(config.adminCodeHash).toMatch(/^scrypt\$/);
    expect(config.createCodeHash).toMatch(/^scrypt\$/);
    expect(await verifyPin('moonlight-42', config.adminCodeHash!)).toBe(true);
    expect(await verifyPin('sunrise-777', config.createCodeHash!)).toBe(true);
  });

  it('ISK-115_C8_fingerprint_stable', () => {
    const a = loadConfig({ ADMIN_PASSWORD: 'moonlight-42' }, log);
    const b = loadConfig({ ADMIN_PASSWORD: 'moonlight-42' }, log);
    expect(a.adminSecretFingerprint).toMatch(/^[0-9a-f]{64}$/);
    expect(a.adminSecretFingerprint).toBe(b.adminSecretFingerprint);
    expect(a.adminCodeHash).not.toBe(b.adminCodeHash);
    const c = loadConfig({ ADMIN_PASSWORD: 'newmoon-2027' }, log);
    expect(c.adminSecretFingerprint).not.toBe(a.adminSecretFingerprint);
    expect(a.adminSecretFingerprint).not.toBe('moonlight-42');
  });
});
