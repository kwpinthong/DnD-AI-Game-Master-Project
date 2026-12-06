import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AdminSessionResponse } from '@isekai/protocol';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadAiConfig } from '../src/ai/config.ts';
import { loadConfig } from '../src/config.ts';
import { migrationsFolder } from '../src/db/client.ts';
import { startServer, type RunningServer } from '../src/server.ts';
import { makeTempDir } from './helpers.ts';
import { caller, CLOCK, type Call } from './visibility-fixture.ts';

// ISK-116: the admin token lasts 12 hours, lives in the DB (only its SHA-256) and survives a restart.

const HOUR = 60 * 60 * 1000;
const PASSWORD = 'moonlight-42';

describe('ISK-116 admin session in the DB', { timeout: 60_000 }, () => {
  let dataDir = '';
  let cleanup = () => {};
  let server: RunningServer | undefined;
  let call: Call;
  let clock = CLOCK;
  let lines: string[] = [];
  const log = (line: string) => lines.push(line);

  beforeEach(() => {
    ({ dir: dataDir, cleanup } = makeTempDir());
    clock = CLOCK;
    lines = [];
  });
  afterEach(async () => {
    await server?.close();
    server = undefined;
    cleanup();
  });

  /** Starts (or restarts) the server on the same DB file, like a deploy. */
  async function boot(password = PASSWORD) {
    await server?.close();
    const config = loadConfig({ ADMIN_PASSWORD: password, DB_PATH: `${dataDir}/isekai.sqlite`, PORT: '0', BACKUP_INTERVAL_HOURS: '0' }, log);
    server = await startServer(config, { now: () => clock, ai: loadAiConfig({ AI_PROVIDER: 'mock' }), aiLog: log });
    call = caller(server);
  }
  async function login(password = PASSWORD): Promise<string> {
    const res = await call('POST', '/api/admin/session', { body: { code: password } });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return AdminSessionResponse.parse(res.body).token;
  }
  const gameData = (token: string) => call('GET', '/api/admin/game-data', { token });

  it('ISK-116_C1_lasts_12_hours', async () => {
    await boot();
    const token = await login();
    clock = CLOCK + 12 * HOUR - 60_000;
    expect((await gameData(token)).status).toBe(200);
    clock = CLOCK + 12 * HOUR;
    const expired = await gameData(token);
    expect(expired.status).toBe(403);
    expect(expired.body).toEqual({ code: 'forbidden', message: 'หน้านี้สำหรับเจ้าของ server เท่านั้น' });
  });

  it('ISK-116_C2_survives_restart', async () => {
    await boot();
    const token = await login();
    await boot();
    expect((await gameData(token)).status).toBe(200);
  });

  it('ISK-116_C3_logout_ends_it_for_good', async () => {
    await boot();
    const token = await login();
    expect((await call('POST', '/api/admin/logout', { token })).status).toBe(204);
    expect((await gameData(token)).status).toBe(403);
    await boot();
    expect((await gameData(token)).status).toBe(403);
  });

  it('ISK-116_C4_new_password_drops_old_sessions', async () => {
    await boot('moonlight-42');
    const token = await login('moonlight-42');
    await boot('newmoon-2027');
    expect((await gameData(token)).status).toBe(403);
    const fresh = await login('newmoon-2027');
    expect((await gameData(fresh)).status).toBe(200);
  });

  it('ISK-116_C5_only_the_sha256_is_kept', async () => {
    await boot();
    const token = await login();
    const rows = server!.db.prepare('select * from admin_session').all() as Record<string, unknown>[];
    expect(rows).toHaveLength(1);
    for (const value of Object.values(rows[0]!)) {
      expect(value).not.toBe(token);
      expect(String(value)).not.toContain(token);
    }
    expect(rows[0]!.token_sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(rows[0]!.token_sha256).toBe(createHash('sha256').update(token).digest('hex'));
    expect(lines.join('\n')).not.toContain(token);
  });
});

describe('ISK-116 migration admin_session', () => {
  let dir = '';
  let cleanup = () => {};
  beforeEach(() => {
    ({ dir, cleanup } = makeTempDir());
  });
  afterEach(() => cleanup());

  it('ISK-116_C6_migration_keeps_rows', () => {
    const journal = JSON.parse(readFileSync(join(migrationsFolder, 'meta', '_journal.json'), 'utf8')) as { entries: { tag: string }[] };
    const at = journal.entries.findIndex((e) => e.tag.endsWith('_admin_session'));
    // Found by name: the dispatcher may renumber it at merge.
    expect(at).toBeGreaterThan(0);
    // A DB at the migration before admin_session, with data.
    const partial = join(dir, 'drizzle-partial');
    mkdirSync(join(partial, 'meta'), { recursive: true });
    const before = journal.entries.slice(0, at);
    for (const e of before) copyFileSync(join(migrationsFolder, `${e.tag}.sql`), join(partial, `${e.tag}.sql`));
    writeFileSync(join(partial, 'meta', '_journal.json'), JSON.stringify({ ...journal, entries: before }));
    const sqlite = new Database(join(dir, 'copy.sqlite'));
    try {
      migrate(drizzle(sqlite), { migrationsFolder: partial });
      sqlite.prepare('insert into game (id, invite_code, created_at) values (?, ?, ?)').run('g1', 'ABC123', 1);
      sqlite.prepare('insert into member (id, game_id, name, name_key, pin_hash, created_at) values (?, ?, ?, ?, ?, ?)').run('m1', 'g1', 'Nok', 'nok', 'hash', 2);
      sqlite.prepare('insert into session (token_hash, member_id, created_at, expires_at) values (?, ?, ?, ?)').run('t1', 'm1', 3, 4);
      const tables = () =>
        (sqlite.prepare("select name from sqlite_master where type = 'table' and name not like 'sqlite_%'").all() as { name: string }[]).map((t) => t.name);
      const counts = (names: string[]) =>
        Object.fromEntries(names.map((n) => [n, (sqlite.prepare(`select count(*) as n from "${n}"`).get() as { n: number }).n]));
      const old = tables().filter((n) => n !== '__drizzle_migrations');
      expect(old).not.toContain('admin_session');
      const beforeCounts = counts(old);
      expect(beforeCounts.game).toBe(1);

      migrate(drizzle(sqlite), { migrationsFolder });
      expect(tables()).toContain('admin_session');
      expect(counts(old)).toEqual(beforeCounts);
    } finally {
      sqlite.close();
    }
  });
});
